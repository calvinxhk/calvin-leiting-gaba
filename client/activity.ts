import type { getPaseoClient } from "@getpaseo/plugin/client";
import { usageOf, type Usage } from "./usage";

type ClientForHost = typeof getPaseoClient;
type Client = ReturnType<ClientForHost>;
type Directory = Client["agents"];
type Page = Awaited<ReturnType<Directory["list"]>>;
type Snapshot = Page["entries"][number]["agent"];

export type Activity = {
  request: "question" | "tool" | "confirm" | null;
  hasPrompt: boolean;
  working: boolean;
};

// The plugin's abbreviated agent snapshot omits pending requests and the
// last user message timestamp. Keep only these flags from the host directory.
// Never read request content or fetch the timeline to guess whether it asks a question.
export function activityOf(agent: Snapshot): Activity {
  const pending = agent.pendingPermissions ?? [];
  // New hosts also count the agents a turn is waiting for. These are machine
  // dependencies, not requests for the user's input.
  const current = agent as Snapshot & {
    waitingOn?: number;
    nextTurnPending?: boolean;
    backgroundWork?: { runningCount?: number };
  };
  const jobs =
    current.backgroundWork?.runningCount ?? current.backgroundWork?.count ?? 0;
  return {
    request: pending.some(({ kind }) => kind === "question")
      ? "question"
      : pending.some(({ kind }) => kind === "tool")
        ? "tool"
        : pending.length
          ? "confirm"
          : null,
    hasPrompt: !!agent.lastUserMessageAt,
    working:
      !!agent.activeTurn ||
      !!current.nextTurnPending ||
      (current.waitingOn ?? 0) > 0 ||
      jobs > 0,
  };
}

type HostActivity = ReadonlyMap<string, Activity>;
export type HostUsage = ReadonlyMap<string, Usage>;

// Token and context readings ride the same directory as the request flags.
// They are published apart, because a streaming reply moves its reading far
// more often than any session changes state.
function observe(
  client: Client,
  publish: (rows: HostActivity) => void,
  report: (readings: HostUsage) => void,
) {
  const directory = client.agents;
  let closed = false;
  let release: (() => Promise<void>) | undefined;
  let unsubscribe: (() => void) | undefined;
  let rows = new Map<string, Activity>();
  let readings = new Map<string, Usage>();
  let generation = 0;
  let changedDuringPage: Set<string> | undefined;

  // A provider can keep working after the parent goes idle with waitingOn=0.
  // Track only live IDs, independently of directory upserts and usage changes.
  const children = new Map<string, Set<string>>();
  function publishRows() {
    let result = rows;
    for (const id of children.keys()) {
      const parent = rows.get(id);
      if (parent?.working) continue;
      if (result === rows) result = new Map(rows);
      // The compact parent can already be visible while its page is in flight.
      result.set(id, {
        request: null,
        hasPrompt: false,
        ...parent,
        working: true,
      });
    }
    publish(result);
  }

  function resetChildren() {
    if (closed || !children.size) return;
    children.clear();
    publishRows();
  }

  function updateChild(parentId: string, id: string, active: boolean) {
    const running = children.get(parentId);
    if (active) {
      if (running) {
        running.add(id);
        return;
      }
      children.set(parentId, new Set([id]));
    } else {
      if (!running?.delete(id) || running.size) return;
      children.delete(parentId);
    }
    // Only the first start and the last stop can change the parent's stage.
    if (!rows.get(parentId)?.working) publishRows();
  }

  let events: ReturnType<Client["observeEvents"]> | undefined;
  let detachEvents: (() => void) | undefined;
  try {
    events = client.observeEvents(["agent.provider_subagents.update"]);
    detachEvents = events.subscribe({
      // The event stream starts fresh on reconnect.
      snapshot: resetChildren,
      error: resetChildren,
      update(message) {
        if (closed || message.type !== "agent.provider_subagents.update")
          return;
        const update = message.payload;
        if (update.kind === "upsert") {
          const { parentAgentId, id, status } = update.subagent;
          updateChild(parentAgentId, id, status === "running");
        } else if (update.kind === "remove")
          updateChild(update.parentAgentId, update.subagentId, false);
      },
    });
  } catch {
    // A host without provider events can still serve the agent directory.
  }

  function meter(agent: Snapshot, into: Map<string, Usage>) {
    const previous = into.get(agent.id);
    const next = usageOf(agent.lastUsage, previous);
    if (next === previous) return false;
    if (next) into.set(agent.id, next);
    else into.delete(agent.id);
    return true;
  }

  // Each snapshot starts a new generation on reconnect. A late page must
  // never reinstate a question the user already answered, or a removed row.
  async function snapshot(first: Page) {
    const epoch = ++generation;
    const changes = new Set<string>();
    changedDuringPage = changes;
    const priorParents = [...children.keys()].filter((id) => rows.has(id));
    rows = new Map();
    // Readings survive a reconnect: a session mid-reply reports only its
    // context, and the tokens of its last turn would otherwise be lost.
    const listed = new Set<string>();
    let page = first;
    const cursors = new Set<string>();
    try {
      while (!closed && generation === epoch) {
        const next = new Map(rows);
        const metered = new Map(readings);
        let moved = false;
        for (const { agent } of page.entries) {
          listed.add(agent.id);
          if (changes.has(agent.id)) continue;
          if (agent.status === "closed") children.delete(agent.id);
          next.set(agent.id, activityOf(agent));
          moved = meter(agent, metered) || moved;
        }
        rows = next;
        const cursor = page.pageInfo.nextCursor;
        const last = !cursor || cursors.has(cursor);
        if (last)
          for (const id of priorParents) if (!rows.has(id)) children.delete(id);
        publishRows();
        // Sessions gone from a complete listing take their readings along.
        if (last)
          for (const id of metered.keys())
            if (!listed.has(id) && !changes.has(id))
              moved = metered.delete(id) || moved;
        if (moved) report((readings = metered));
        if (!cursor || cursors.has(cursor)) break;
        cursors.add(cursor);
        page = await directory.list({
          scope: "active",
          page: { limit: 200, cursor },
        });
      }
    } catch {
      // Keep already loaded pages if a host disconnects during pagination.
    } finally {
      if (generation === epoch) changedDuringPage = undefined;
    }
  }

  function clear() {
    generation++;
    changedDuringPage = undefined;
    children.clear();
    rows = new Map();
    const metered = readings.size > 0;
    readings = new Map();
    if (closed) return;
    publish(rows);
    if (metered) report(readings);
  }

  async function connect() {
    const { subscription } = await directory.list({
      scope: "active",
      page: { limit: 200 },
      subscribe: {},
    });
    // Older clients may only return a one-off page. A request on that page
    // would stay pending forever without a live subscription.
    if (!subscription) return;
    release = async () => subscription.release();
    if (closed) return release();
    unsubscribe = subscription.subscribe({
      snapshot: (first) => void snapshot(first),
      update(message) {
        if (closed || message.type !== "agent_update") return;
        const update = message.payload;
        const id = update.kind === "remove" ? update.agentId : update.agent.id;
        changedDuringPage?.add(id);
        const cleared =
          (update.kind === "remove" || update.agent.status === "closed") &&
          children.delete(id);
        const metered = new Map(readings);
        if (
          update.kind === "remove"
            ? metered.delete(id)
            : meter(update.agent, metered)
        )
          report((readings = metered));
        const next =
          update.kind === "remove" ? undefined : activityOf(update.agent);
        const previous = rows.get(id);
        if (
          !cleared &&
          previous?.request === next?.request &&
          previous?.hasPrompt === next?.hasPrompt &&
          previous?.working === next?.working
        )
          return;
        rows = new Map(rows);
        if (next) rows.set(id, next);
        else rows.delete(id);
        publishRows();
      },
      error: clear,
    });
  }
  void connect().catch(clear);
  return () => {
    closed = true;
    detachEvents?.();
    void events?.release().catch(() => {});
    unsubscribe?.();
    void release?.().catch(() => {});
  };
}

// Header, sidebar and radar are separate React trees. Share the subscriptions
// per online host and release them with the last consumer.
export function createActivityStore(clientForHost: ClientForHost) {
  let state = new Map<string, HostActivity>();
  let usage: ReadonlyMap<string, HostUsage> = new Map();
  const live = new Map<
    string,
    { listeners: Set<() => void>; stop: () => void }
  >();
  return {
    read: () => state,
    readUsage: () => usage,
    subscribe(hosts: string[], listener: () => void) {
      for (const hostId of hosts) {
        const watch = live.get(hostId);
        if (watch) {
          watch.listeners.add(listener);
          continue;
        }
        const listeners = new Set([listener]);
        let stop: () => void;
        try {
          stop = observe(
            clientForHost(hostId),
            (rows) => {
              state = new Map(state).set(hostId, rows);
              listeners.forEach((notify) => notify());
            },
            (readings) => {
              usage = new Map(usage).set(hostId, readings);
              listeners.forEach((notify) => notify());
            },
          );
        } catch {
          // A host can disconnect between the plugin hook and the API lookup.
          continue;
        }
        live.set(hostId, { listeners, stop });
      }
      return () => {
        for (const hostId of hosts) {
          const watch = live.get(hostId);
          if (
            !watch ||
            !watch.listeners.delete(listener) ||
            watch.listeners.size
          )
            continue;
          live.delete(hostId);
          watch.stop();
          state = new Map(state);
          state.delete(hostId);
          if (usage.has(hostId)) {
            const next = new Map(usage);
            next.delete(hostId);
            usage = next;
          }
        }
      };
    },
  };
}
