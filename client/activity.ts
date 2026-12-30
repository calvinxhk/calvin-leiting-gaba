import { requestKind as kindOf } from "../shared/request";
import { noticeDelay, type Cue } from "../shared/attention";
import type { getPaseoClient } from "@getpaseo/plugin/client";
import { delegated, hasWork } from "../shared/docking";
import type { Job } from "../shared/services";
import { watchBackground } from "./background";
import { remoteTurns } from "./docking";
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
  jobs?: Job[] | null;
  childWorking?: boolean;
  status?: Snapshot["status"];
  updatedAt?: string;
  attentionReason?: Snapshot["attentionReason"];
  attentionTimestamp?: Snapshot["attentionTimestamp"];
  requiresAttention?: boolean;
};

// Compare revisions of one session on one host. Never compare a host's
// clock to the device clock, or infer completion from a period of silence.
export function predates(time?: string, other?: string) {
  return (
    !!time && !!other && time !== other && Date.parse(time) < Date.parse(other)
  );
}

type Kind = NonNullable<Activity["request"]>;
type Notify = (agentId: string, eventId: string, cue: Cue) => void;

function fault(row?: Activity) {
  return (
    !row?.request &&
    (row?.status === "error" ||
      (row?.requiresAttention && row.attentionReason === "error"))
  );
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
  return {
    ...(agent.status && {
      status: agent.status,
      updatedAt: agent.updatedAt,
      attentionReason: agent.attentionReason,
      attentionTimestamp: agent.attentionTimestamp,
      requiresAttention: agent.requiresAttention,
    }),
    request,
    hasPrompt: !!agent.lastUserMessageAt,
    working: hasWork(agent),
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
    active(id: string, key: string) {
      return pending.get(id)?.has(key) ?? false;
    },
    fresh(id: string, key: string) {
      return !pending.get(id)?.has(key) && changes.get(id)?.get(key) !== null;
    },
    clear() {
      pending.clear();
      changes.clear();
    },
    resetEvents() {
      // A resolution may have gone missing. Let the next directory update
      // replace any unconfirmed events from the previous connection.
      changes.clear();
    },
    retain(id: string, prior: Activity) {
      // A delayed page can arrive after just one of several questions was
      // answered. Use the remaining IDs with the newer lifecycle state.
      const request = priority(pending.get(id)?.values() ?? []);
      return request === prior.request ? prior : { ...prior, request };
    },
    prune(rows: HostActivity) {
      for (const id of pending.keys()) if (!rows.has(id)) remove(id);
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
  notify: Notify,
  remote?: () => Promise<boolean>,
  delay: typeof noticeDelay = noticeDelay,
) {
  const directory = client.agents;
  let closed = false;
  let release: (() => Promise<void>) | undefined;
  let unsubscribe: (() => void) | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let retryDelay = 2000;
  let rows = new Map<string, Activity>();
  let readings = new Map<string, Usage>();
  let generation = 0;
  let changedDuringPage: Set<string> | undefined;
  const requests = requestBook();
  // Visible sessions this directory has described, and whether each one is
  // delegated. A bare permission event says neither, so never trust it alone.
  const shown = new Map<string, boolean>();
  function remember(agent: Snapshot) {
    if (agent.background || agent.archivedAt) shown.delete(agent.id);
    else shown.set(agent.id, delegated(agent));
  }
  // A raised request can be settled within seconds by a parent agent, a
  // steer, an interrupt or another device. Relay it only if it is still
  // outstanding on a visible session after the same grace as the server.
  const notices = new Map<string, ReturnType<typeof setTimeout>>();
  function requestNotice(id: string, key: string, kind: Kind) {
    const notice = JSON.stringify([id, key]);
    if (closed || notices.has(notice) || !requests.fresh(id, key)) return;
    const started = Date.now();
    const fire = () => {
      notices.delete(notice);
      if (closed || !shown.has(id) || !requests.active(id, key)) return;
      const remaining = shown.get(id) ? started + delay.child - Date.now() : 0;
      if (remaining > 0) {
        notices.set(notice, setTimeout(fire, remaining));
        return;
      }
      notify(id, key, kind === "question" ? "question" : "confirm");
    };
    notices.set(
      notice,
      setTimeout(fire, shown.get(id) ? delay.child : delay.request),
    );
  }
  function forgetNotices() {
    for (const timer of notices.values()) clearTimeout(timer);
    notices.clear();
  }
  const checking = new Map<
    string,
    { workspaceId: string; views: Set<() => boolean>; announce: boolean }
  >();
  // One workspace can contain many sessions. Bound metadata reads per host
  // and recheck the signal before starting any queued work.
  const queue: (() => void)[] = [];
  let slots = 4;

  // A workspace can signal a new turn, a question or completion before
  // the directory catches up. Invalidate reads on an answer or reconnect.
  async function checkActivity(
    id: string,
    workspaceId: string,
    current: () => boolean,
    announce = false,
  ) {
    // On first mount, give the shared directory a chance to supply the answer.
    if (!generation) await connected;
    if (closed || !current() || rows.get(id)?.request) return;
    const existing = checking.get(id);
    if (
      existing?.workspaceId === workspaceId &&
      [...existing.views].some((active) => active())
    ) {
      existing.views.add(current);
      existing.announce ||= announce;
      return;
    }
    const check = { workspaceId, views: new Set([current]), announce };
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
        agent.archivedAt ||
        agent.background
      )
        return;
      const latest = rows.get(id);
      if (predates(agent.updatedAt, latest?.updatedAt)) return;
      if (
        latest &&
        latest !== previous &&
        !predates(latest.updatedAt, agent.updatedAt)
      ) {
        // Without distinct revisions, keep work updates received during
        // the read. A still-unanswered prompt can fill a gap independently.
        if (agent.status === "closed" || !agent.pendingPermissions?.length)
          return;
        remember(agent);
        if (check.announce)
          for (const item of agent.pendingPermissions)
            requestNotice(id, item.id, kindOf(item));
        const { request } = requests.snapshot(agent);
        if (!request) return;
        changedDuringPage?.add(id);
        rows = new Map(rows).set(id, { ...latest, request });
        publishRows();
      } else if (agent.status || agent.pendingPermissions?.length)
        upsert(agent, check.announce && !!agent.pendingPermissions?.length);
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
    if (kind) requestNotice(id, key, kind);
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
  const turns =
    remote &&
    remoteTurns(
      directory,
      remote,
      (id) => rows.get(id),
      (id) => children.has(id),
      (id, event) => notify(id, event, "docked"),
    );
  const background = watchBackground(directory, (id, jobs, working) => {
    const current = rows.get(id);
    if (closed || !current) return;
    rows = new Map(rows).set(id, { ...current, jobs, working });
    turns?.settle(id);
    publishRows();
  });

  function readActivity(agent: Snapshot) {
    const row = requests.snapshot(agent);
    const jobs = background.track(agent);
    return jobs === undefined
      ? row
      : { ...row, jobs, working: hasWork(agent, jobs) };
  }

  function publishRows() {
    let result = rows;
    for (const id of children.keys()) {
      const parent = rows.get(id);
      if (parent?.request) continue;
      if (result === rows) result = new Map(rows);
      // The compact parent can already be visible while its page is in flight.
      result.set(id, {
        request: null,
        hasPrompt: false,
        working: false,
        ...parent,
        childWorking: true,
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
      turns?.settle(parentId);
    }
    // Only the first start and the last stop can change the parent's stage.
    if (!rows.get(parentId)?.request) publishRows();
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
    const next = usageOf(agent.lastUsage, previous, agent.usageScopeKey);
    if (next === previous) return false;
    if (next) into.set(agent.id, next);
    else into.delete(agent.id);
    return true;
  }

  function upsert(agent: Snapshot, live = false) {
    const { id } = agent;
    const previous = rows.get(id);
    if (predates(agent.updatedAt, previous?.updatedAt)) return;
    changedDuringPage?.add(id);
    if (agent.status === "closed" || agent.pendingPermissions?.length)
      checking.delete(id);
    const cleared = agent.status === "closed" && children.delete(id);
    const metered = new Map(readings);
    if (meter(agent, metered)) report((readings = metered));
    remember(agent);
    const visibleChange = live && shown.has(id);
    if (visibleChange && agent.status !== "closed")
      for (const item of agent.pendingPermissions ?? [])
        requestNotice(id, item.id, kindOf(item));
    const next = readActivity(agent);
    if (visibleChange && fault(next) && !fault(previous))
      notify(id, agent.updatedAt || "failed", "error");
    if (
      !cleared &&
      previous &&
      previous.status === next.status &&
      previous.updatedAt === next.updatedAt &&
      previous.attentionReason === next.attentionReason &&
      previous.attentionTimestamp === next.attentionTimestamp &&
      previous.requiresAttention === next.requiresAttention &&
      previous.request === next.request &&
      previous.hasPrompt === next.hasPrompt &&
      previous.jobs === next.jobs &&
      previous.working === next.working
    ) {
      turns?.update(agent, live);
      return;
    }
    rows = new Map(rows).set(id, next);
    turns?.update(agent, live);
    publishRows();
  }

  // A suspended app can miss a turn without losing its connection. Check
  // one recent page on return. Absence from that page proves nothing.
  let refreshing = false;
  async function resume() {
    if (closed || refreshing || !release || !generation) return;
    refreshing = true;
    const before = rows;
    const epoch = generation;
    try {
      const { entries } = await directory.list({
        scope: "active",
        sort: [{ key: "updated_at", direction: "desc" }],
        page: { limit: 200 },
      });
      if (closed || generation !== epoch) return;
      for (const { agent } of entries) {
        const prior = before.get(agent.id);
        if (
          prior &&
          prior === rows.get(agent.id) &&
          predates(prior.updatedAt, agent.updatedAt)
        )
          upsert(agent);
      }
    } catch {
      // Keep the live subscription and its last known state.
    } finally {
      if (!closed && generation === epoch) background.resume();
      refreshing = false;
    }
  }

  // Each snapshot starts a new generation on reconnect. A late page must
  // never reinstate a question the user already answered, or a removed row.
  async function snapshot(first: Page) {
    if (closed) return;
    if (retry !== undefined) clearTimeout(retry);
    retry = undefined;
    retryDelay = 2000;
    const previous = rows;
    const priorParents = [...children.keys()].filter((id) => rows.has(id));
    const restoreBackground = generation ? background.clear() : undefined;
    // Events are already live while the first list() is in flight. Keep a
    // newly announced request even if its agent is beyond the first page.
    if (generation) {
      turns?.clear();
      requests.resetEvents();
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
          // A direct refresh can be ahead of a replayed directory page.
          // Only keep entries actually present in the new generation.
          const prior = previous.get(agent.id);
          if (prior && predates(agent.updatedAt, prior.updatedAt)) {
            const retained = requests.retain(agent.id, prior);
            next.set(
              agent.id,
              restoreBackground?.(agent.id)
                ? { ...retained, jobs: undefined, working: true }
                : retained,
            );
            continue;
          }
          if (agent.status === "closed" || agent.pendingPermissions?.length)
            checking.delete(agent.id);
          if (agent.status === "closed") children.delete(agent.id);
          remember(agent);
          next.set(agent.id, readActivity(agent));
          turns?.update(agent, false);
          moved = meter(agent, metered) || moved;
        }
        rows = next;
        const cursor = page.pageInfo.nextCursor;
        const last = !cursor || cursors.has(cursor);
        if (last) {
          requests.prune(rows);
          for (const id of priorParents) if (!rows.has(id)) children.delete(id);
        }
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

  function disconnect() {
    const close = release;
    release = undefined;
    unsubscribe?.();
    unsubscribe = undefined;
    void close?.().catch(() => {});
  }

  function failed() {
    if (closed) return;
    generation++;
    changedDuringPage = undefined;
    requests.clear();
    shown.clear();
    forgetNotices();
    turns?.clear();
    background.clear();
    checking.clear();
    children.clear();
    rows = new Map();
    const metered = readings.size > 0;
    readings = new Map();
    publish(rows);
    if (metered) report(readings);
    // An established subscription normally replays on its own. When the
    // initial handshake failed there is nothing for the SDK to replay.
    if (retry !== undefined || typeof directory.list !== "function") return;
    retry = setTimeout(() => {
      retry = undefined;
      disconnect();
      void connect().catch(failed);
    }, retryDelay);
    retryDelay = Math.min(retryDelay * 2, 30_000);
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
    const close = async () => subscription.release();
    if (closed) return close();
    release = close;
    unsubscribe = subscription.subscribe({
      snapshot: (first) => {
        if (release === close) void snapshot(first);
      },
      update(message) {
        if (release !== close || message.type !== "agent_update") return;
        const update = message.payload;
        if (update.kind === "upsert") return upsert(update.agent, true);
        const id = update.agentId;
        changedDuringPage?.add(id);
        checking.delete(id);
        requests.remove(id);
        background.remove(id);
        turns?.remove(id);
        shown.delete(id);
        const cleared = children.delete(id);
        if (readings.has(id)) {
          readings = new Map(readings);
          readings.delete(id);
          report(readings);
        }
        if (!cleared && !rows.has(id)) return;
        rows = new Map(rows);
        rows.delete(id);
        publishRows();
      },
      error() {
        if (release === close) failed();
      },
    });
  }
  const connected = connect().catch(failed);
  function stop() {
    closed = true;
    forgetNotices();
    turns?.clear();
    background.clear();
    if (retry !== undefined) clearTimeout(retry);
    detachEvents?.();
    void events?.release().catch(() => {});
    disconnect();
  }
  return { stop, checkActivity, resume, retryBackground: background.retry };
}

// Header, sidebar and radar are separate React trees. Share the subscriptions
// per online host and release them with the last consumer.
export function createActivityStore(
  clientForHost: ClientForHost,
  notice?: (hostId: string, ...args: Parameters<Notify>) => void,
  remote?: (hostId: string) => Promise<boolean>,
  delay: typeof noticeDelay = noticeDelay,
) {
  let state = new Map<string, HostActivity>();
  let usage: ReadonlyMap<string, HostUsage> = new Map();
  const live = new Map<
    string,
    { listeners: Set<() => void> } & ReturnType<typeof observe>
  >();
  return {
    read: () => state,
    readUsage: () => usage,
    resume() {
      for (const watch of live.values()) void watch.resume();
    },
    retryBackground(hostId: string, id: string) {
      live.get(hostId)?.retryBackground(id);
    },
    checkActivity(
      hostId: string,
      id: string,
      workspaceId: string,
      current: () => boolean,
      announce = false,
    ) {
      return live
        .get(hostId)
        ?.checkActivity(id, workspaceId, current, announce);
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
            (...args) => notice?.(hostId, ...args),
            remote && (() => remote(hostId)),
            delay,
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
