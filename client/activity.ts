import type { getPaseoClient } from "@getpaseo/plugin/client";
import { usageOf, type Usage } from "./usage";

type ClientForHost = typeof getPaseoClient;
type Directory = ReturnType<ClientForHost>["agents"];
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
    current.waitingOn ??
    current.backgroundWork?.runningCount ??
    current.backgroundWork?.count ??
    0;
  return {
    request: pending.some(({ kind }) => kind === "question")
      ? "question"
      : pending.some(({ kind }) => kind === "tool")
        ? "tool"
        : pending.length
          ? "confirm"
          : null,
    hasPrompt: !!agent.lastUserMessageAt,
    working: !!agent.activeTurn || !!current.nextTurnPending || jobs > 0,
  };
}

type HostActivity = ReadonlyMap<string, Activity>;
export type HostUsage = ReadonlyMap<string, Usage>;

// Token and context readings ride the same directory as the request flags.
// They are published apart, because a streaming reply moves its reading far
// more often than any session changes state.
function observe(
  directory: Directory,
  publish: (rows: HostActivity) => void,
  report: (readings: HostUsage) => void,
) {
  let closed = false;
  let release: (() => Promise<void>) | undefined;
  let unsubscribe: (() => void) | undefined;
  let rows = new Map<string, Activity>();
  let readings = new Map<string, Usage>();
  let generation = 0;
  let changedDuringPage: Set<string> | undefined;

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
          next.set(agent.id, activityOf(agent));
          moved = meter(agent, metered) || moved;
        }
        rows = next;
        publish(rows);
        const cursor = page.pageInfo.nextCursor;
        const last = !cursor || cursors.has(cursor);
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
          previous?.request === next?.request &&
          previous?.hasPrompt === next?.hasPrompt &&
          previous?.working === next?.working
        )
          return;
        rows = new Map(rows);
        if (next) rows.set(id, next);
        else rows.delete(id);
        publish(rows);
      },
      error: clear,
    });
  }
  void connect().catch(clear);
  return () => {
    closed = true;
    unsubscribe?.();
    void release?.().catch(() => {});
  };
}

// Header, sidebar and radar are separate React trees. Share one subscription
// per online host and release it with its last consumer.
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
            clientForHost(hostId).agents,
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
