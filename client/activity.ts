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

type Request = Snapshot["pendingPermissions"][number];
type Kind = NonNullable<Activity["request"]>;

function kindOf({ kind, name }: Request): Kind {
  if (
    kind === "question" ||
    name === "request_user_input_async" ||
    name === "request_user_input" ||
    name === "AskUserQuestion"
  )
    return "question";
  return kind === "tool" ? "tool" : "confirm";
}

function priority(kinds: Iterable<Kind>) {
  let result: Activity["request"] = null;
  for (const kind of kinds) {
    if (kind === "question") return kind;
    if (!result || kind === "tool") result = kind;
  }
  return result;
}

// Only retain request IDs and kinds. A question can be outstanding throughout
// a running turn, even when reading the chat has cleared its attention flag.
export function activityOf(
  agent: Snapshot,
  request = priority((agent.pendingPermissions ?? []).map(kindOf)),
): Activity {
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
    request,
    hasPrompt: !!agent.lastUserMessageAt,
    working:
      !!agent.activeTurn ||
      !!current.nextTurnPending ||
      (current.waitingOn ?? 0) > 0 ||
      jobs > 0,
  };
}

// The directory and the live permission feed arrive independently. Keep a
// change until a directory update agrees with it. A late page can then fill
// in other requests without undoing a newly asked or answered question.
function requestBook() {
  const pending = new Map<string, Map<string, Kind>>();
  const changes = new Map<string, Map<string, Kind | null>>();

  function remove(id: string) {
    pending.delete(id);
    changes.delete(id);
  }

  return {
    remove,
    clear() {
      pending.clear();
      changes.clear();
    },
    resetEvents() {
      // A resolution may have gone missing. Let the next directory update
      // replace any unconfirmed events from the previous connection.
      changes.clear();
    },
    snapshot(agent: Snapshot) {
      const { id } = agent;
      if (agent.status === "closed") {
        remove(id);
        return activityOf(agent, null);
      }
      const delta = changes.get(id);
      if (!agent.pendingPermissions?.length && !delta) {
        pending.delete(id);
        return activityOf(agent, null);
      }
      const active = new Map<string, Kind>();
      for (const request of agent.pendingPermissions ?? [])
        active.set(request.id, kindOf(request));
      if (delta) {
        for (const [key, kind] of delta) {
          if ((active.get(key) ?? null) === kind) delta.delete(key);
          else if (kind) active.set(key, kind);
          else active.delete(key);
        }
        if (!delta.size) changes.delete(id);
      }
      if (active.size) pending.set(id, active);
      else pending.delete(id);
      return activityOf(agent, priority(active.values()));
    },
    event(id: string, key: string, kind: Kind | null) {
      const active = pending.get(id) ?? new Map<string, Kind>();
      // Hosts often publish a directory update before the matching event.
      // A duplicate must not turn a confirmed request back into a change.
      const delta = changes.get(id) ?? new Map<string, Kind | null>();
      if (kind && (active.get(key) === kind || delta.get(key) === null))
        return priority(active.values());
      delta.set(key, kind);
      changes.set(id, delta);
      if (kind) active.set(key, kind);
      else active.delete(key);
      if (active.size) pending.set(id, active);
      else pending.delete(id);
      return priority(active.values());
    },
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
  const requests = requestBook();
  const checking = new Map<
    string,
    { workspaceId: string; views: Set<() => boolean> }
  >();
  // One workspace can contain many sessions. Bound metadata reads per host
  // and recheck the signal before starting any queued work.
  const queue: (() => void)[] = [];
  let slots = 4;

  // A workspace can signal needs_input while the directory is still showing
  // a running agent. Refresh only that agent's metadata. Invalidate the read
  // on a newer request, answer, removal or reconnect.
  async function checkRequest(
    id: string,
    workspaceId: string,
    current: () => boolean,
  ) {
    // On first mount, give the shared directory a chance to supply the answer.
    if (!generation) await connected;
    if (closed || !current() || rows.get(id)?.request) return;
    const existing = checking.get(id);
    if (existing?.workspaceId === workspaceId) {
      existing.views.add(current);
      return;
    }
    const check = { workspaceId, views: new Set([current]) };
    checking.set(id, check);
    const relevant = () =>
      !closed &&
      checking.get(id) === check &&
      [...check.views].some((active) => active());
    if (slots) slots--;
    else await new Promise<void>((start) => queue.push(start));
    try {
      if (!relevant()) return;
      const previous = rows.get(id);
      const result = await directory.ref(id).refresh();
      const agent = result?.agent;
      if (
        !relevant() ||
        agent?.id !== id ||
        agent.workspaceId !== workspaceId ||
        agent.status === "closed" ||
        !agent.pendingPermissions?.length
      )
        return;
      const next = requests.snapshot(agent);
      if (!next.request) return;
      changedDuringPage?.add(id);
      // A newer work/usage update may have arrived while the request was
      // in flight. In that case, only fill in the missing request.
      const latest = rows.get(id);
      rows = new Map(rows).set(
        id,
        latest && latest !== previous
          ? { ...latest, request: next.request }
          : next,
      );
      publishRows();
    } catch {
      // The workspace signal alone is not enough to mark a session.
    } finally {
      if (checking.get(id) === check) checking.delete(id);
      const start = queue.shift();
      if (start) start();
      else slots++;
    }
  }

  function permission(id: string, key: string, kind: Kind | null) {
    checking.delete(id);
    const request = requests.event(id, key, kind);
    const previous = rows.get(id);
    if ((previous?.request ?? null) === request) return;
    rows = new Map(rows).set(id, {
      working: false,
      hasPrompt: false,
      ...previous,
      request,
    });
    publishRows();
  }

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

  function resetEvents() {
    if (closed) return;
    requests.resetEvents();
    if (!children.size) return;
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
    events = client.observeEvents([
      "agent.provider_subagents.update",
      "agent_permission_request",
      "agent_permission_resolved",
    ]);
    detachEvents = events.subscribe({
      // The event stream starts fresh on reconnect.
      snapshot: resetEvents,
      error: resetEvents,
      update(message) {
        if (closed) return;
        if (message.type === "agent_permission_request") {
          const { agentId, request } = message.payload;
          return permission(agentId, request.id, kindOf(request));
        }
        if (message.type === "agent_permission_resolved") {
          const { agentId, requestId } = message.payload;
          return permission(agentId, requestId, null);
        }
        if (message.type !== "agent.provider_subagents.update") return;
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
    if (closed) return;
    const priorParents = [...children.keys()].filter((id) => rows.has(id));
    // Events are already live while the first list() is in flight. Keep a
    // newly announced request even if its agent is beyond the first page.
    if (generation) {
      requests.clear();
      checking.clear();
      rows = new Map();
    }
    const epoch = ++generation;
    const changes = new Set<string>();
    changedDuringPage = changes;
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
          if (agent.status === "closed" || agent.pendingPermissions?.length)
            checking.delete(agent.id);
          if (agent.status === "closed") children.delete(agent.id);
          next.set(agent.id, requests.snapshot(agent));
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
    requests.clear();
    checking.clear();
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
        if (
          update.kind === "remove" ||
          update.agent.status === "closed" ||
          update.agent.pendingPermissions?.length
        )
          checking.delete(id);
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
        if (update.kind === "remove") requests.remove(id);
        const next =
          update.kind === "remove"
            ? undefined
            : requests.snapshot(update.agent);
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
  const connected = connect().catch(clear);
  function stop() {
    closed = true;
    detachEvents?.();
    void events?.release().catch(() => {});
    unsubscribe?.();
    void release?.().catch(() => {});
  }
  return { stop, checkRequest };
}

// Header, sidebar and radar are separate React trees. Share the subscriptions
// per online host and release them with the last consumer.
export function createActivityStore(clientForHost: ClientForHost) {
  let state = new Map<string, HostActivity>();
  let usage: ReadonlyMap<string, HostUsage> = new Map();
  const live = new Map<
    string,
    { listeners: Set<() => void> } & ReturnType<typeof observe>
  >();
  return {
    read: () => state,
    readUsage: () => usage,
    checkRequest(
      hostId: string,
      id: string,
      workspaceId: string,
      current: () => boolean,
    ) {
      return live.get(hostId)?.checkRequest(id, workspaceId, current);
    },
    subscribe(hosts: string[], listener: () => void) {
      for (const hostId of hosts) {
        const watch = live.get(hostId);
        if (watch) {
          watch.listeners.add(listener);
          continue;
        }
        const listeners = new Set([listener]);
        try {
          const observation = observe(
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
          live.set(hostId, { listeners, ...observation });
        } catch {
          // A host can disconnect between the plugin hook and the API lookup.
          continue;
        }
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
