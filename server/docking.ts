import { randomUUID } from "node:crypto";
import type {
  PluginHookContext,
  PluginServerContext,
} from "@getpaseo/plugin/server";
import { countedJobs, hasWork, type Work } from "../shared/docking";
import { inventory, resolveJobs, serviceKey } from "../shared/services";

type Paseo = PluginHookContext["paseo"];
type Pending = {
  eventId: string;
  paseo: Paseo;
  retry?: ReturnType<typeof setTimeout>;
  delay: number;
  checking?: boolean;
  readFailed?: boolean;
};

// A completed turn is necessary, but a queued follow-up, a shell or a
// provider child can keep its session at sea. Only recheck sessions for
// which we actually received a live completion, never a historical list.
export function watchTurns(
  server: PluginServerContext,
  announce: (
    cue: "docked" | "error",
    agentId: string,
    eventId: string,
  ) => Promise<void>,
) {
  const pending = new Map<string, Pending>();
  const children = new Map<string, Set<string>>();
  const turns = new Map<string, { id: string | null; key: string }>();
  let events: ReturnType<Paseo["observeEvents"]> | undefined;
  let detach: (() => void) | undefined;

  function clear(id: string) {
    clearTimeout(pending.get(id)?.retry);
    pending.delete(id);
  }

  function retry(id: string, turn: Pending) {
    turn.retry = setTimeout(() => void check(id, turn), turn.delay);
    turn.delay = Math.min(turn.delay * 2, 30_000);
  }

  async function check(id: string, turn: Pending) {
    if (pending.get(id) !== turn || children.has(id) || turn.checking) return;
    turn.checking = true;
    try {
      const ref = turn.paseo.agents.ref(id);
      const agent = (await ref.refresh())?.agent;
      if (pending.get(id) !== turn) return;
      const interrupted = (current: NonNullable<typeof agent>) =>
        current.background ||
        current.archivedAt ||
        current.activeTurn ||
        (current as Work).nextTurnPending ||
        current.pendingPermissions?.length ||
        current.attentionReason === "permission" ||
        (current.requiresAttention && current.attentionReason === "error");
      if (!agent || interrupted(agent)) return clear(id);
      // The directory can still be publishing the turn's final state.
      if (agent.status === "running" && turn.delay === 2000)
        return retry(id, turn);
      if (agent.status !== "idle") return clear(id);
      turn.readFailed = false;
      if (hasWork(agent)) {
        // Background jobs and waitingOn can drain without another turn hook.
        const count = countedJobs(agent);
        if (
          !count ||
          ((agent as Work).waitingOn ?? 0) > count ||
          !ref.backgroundWork
        )
          return retry(id, turn);
        const items = await ref.backgroundWork
          .list({ timeout: 5000 })
          .catch(() => null);
        if (pending.get(id) !== turn) return;
        if (!items) return retry(id, turn);
        const list = inventory(items);
        const busy = (current: NonNullable<typeof agent>) =>
          hasWork(
            current,
            current.backgroundWork &&
              resolveJobs(
                current.backgroundWork,
                list,
                current.metadata?.[serviceKey],
              ),
          );
        if (busy(agent)) return retry(id, turn);
        // A new turn, permission or manual exception can race the list.
        const latest = (await ref.refresh())?.agent;
        if (pending.get(id) !== turn) return;
        if (!latest || interrupted(latest) || latest.status !== "idle")
          return clear(id);
        if (latest.updatedAt !== agent.updatedAt || busy(latest))
          return retry(id, turn);
      }
    } catch {
      if (pending.get(id) !== turn) return;
      // Never guess that a known background job stopped during an outage.
      if (turn.readFailed) return clear(id);
      turn.readFailed = true;
      return retry(id, turn);
    } finally {
      turn.checking = false;
    }
    if (pending.get(id) !== turn || children.has(id)) return;
    clear(id);
    await announce("docked", id, turn.eventId);
  }

  function child(parent: string, key: string, running: boolean) {
    const active = children.get(parent);
    if (running) {
      if (active) active.add(key);
      else children.set(parent, new Set([key]));
    } else if (active?.delete(key) && !active.size) {
      children.delete(parent);
      const turn = pending.get(parent);
      if (turn) {
        clearTimeout(turn.retry);
        void check(parent, turn);
      }
    }
  }

  function observe(paseo: Paseo) {
    if (events) return;
    try {
      events = paseo.observeEvents(["agent.provider_subagents.update"]);
      detach = events.subscribe({
        snapshot() {
          // No subagent replay on reconnect. Never let a lost stop event
          // carry a stale child into a later turn.
          for (const [parent, active] of children)
            for (const key of active)
              if (key.startsWith("provider:")) child(parent, key, false);
        },
        update(message) {
          if (message.type !== "agent.provider_subagents.update") return;
          const event = message.payload;
          if (event.kind === "upsert") {
            const { parentAgentId, id, status } = event.subagent;
            child(parentAgentId, "provider:" + id, status === "running");
          } else if (event.kind === "remove")
            child(event.parentAgentId, "provider:" + event.subagentId, false);
        },
      });
    } catch {
      // Older daemons still expose the parent's own work counters.
    }
  }

  const start = server.addHook(
    "agent.turn.before",
    async ({ agent, turnId }, { paseo }) => {
      observe(paseo);
      clear(agent.id);
      turns.set(agent.id, { id: turnId, key: turnId ?? randomUUID() });
      if (agent.parentAgentId)
        child(agent.parentAgentId, "session:" + agent.id, true);
    },
  );
  const end = server.addHook(
    "agent.turn.after",
    async ({ agent, turnId, outcome }, { paseo }) => {
      const { id, parentAgentId } = agent;
      const current = turns.get(id);
      if (turnId && current?.id && current.id !== turnId) return;
      // Remember a generated ID for duplicate callbacks on hosts without
      // turn IDs. A new before hook always starts a new deduplication key.
      if (turnId) turns.delete(id);
      if (parentAgentId) child(parentAgentId, "session:" + id, false);
      clear(id);
      if (agent.background || outcome.kind === "canceled") return;
      const eventId = turnId ?? current?.key ?? "unknown";
      if (outcome.kind === "failed") return announce("error", id, eventId);
      // A delegated session reports its finish to the parent that is waiting
      // for it, which often archives it right away. The parent docks instead.
      if (parentAgentId) return;
      const turn = { eventId, paseo, delay: 2000 };
      pending.set(id, turn);
      await check(id, turn);
    },
  );
  function forget(id: string, parent: string | null) {
    clear(id);
    children.delete(id);
    turns.delete(id);
    if (parent) child(parent, "session:" + id, false);
  }
  const close = server.addHook("agent.close.after", async ({ agent }) =>
    forget(agent.id, agent.parentAgentId),
  );
  const archive = server.addHook("agent.archive.after", async ({ agent }) =>
    forget(agent.id, agent.parentAgentId),
  );

  return () => {
    start();
    end();
    close();
    archive();
    detach?.();
    void events?.release().catch(() => {});
    for (const id of pending.keys()) clear(id);
    children.clear();
    turns.clear();
  };
}
