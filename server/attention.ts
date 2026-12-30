import { requestKind } from "../shared/request";
import { createHash } from "node:crypto";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { watchTurns } from "./docking";
import {
  alertSettings,
  noticeDelay,
  phrases,
  remoteAlert,
  voiceEvents,
  type Cue,
  type LiveAlert,
} from "../shared/attention";

// The installation's own daemon watches live hooks even if every UI is closed.
// Connected clients can also forward new requests from their other hosts.
export function watchAttention(
  server: PluginServerContext,
  delay: typeof noticeDelay = noticeDelay,
) {
  const settings = server.registerSettings(alertSettings);
  const speakers = new Set<(event: LiveAlert) => Promise<void>>();
  server.handle(voiceEvents, (_, { push, signal }) => {
    speakers.add(push);
    signal.addEventListener("abort", () => speakers.delete(push), {
      once: true,
    });
  });

  // Several devices can see the very same permission. Mark it synchronously,
  // before delivery, so even a focused (suppressed) notification speaks once.
  const recent = new Map<string, number>();
  let stopped = false;
  async function announce(
    cue: Cue,
    agentId: string,
    eventId: string,
    hostId?: string,
    active?: () => boolean,
  ) {
    const key = createHash("sha256")
      .update(JSON.stringify([hostId, agentId, cue, eventId]))
      .digest("hex");
    const now = Date.now();
    for (const [id, until] of recent) if (until <= now) recent.delete(id);
    if (recent.has(key)) return;
    recent.set(key, now + 60_000);

    const prefs = await settings.read().catch(() => null);
    if (stopped || (active && !active())) return;
    const values = prefs?.status === "ready" ? prefs.values : undefined;
    const docked = cue === "docked";
    const speak = (docked ? values?.dockVoice : values?.voice) ?? false;
    const notify = (docked ? values?.dockNotify : values?.notify) ?? true;
    if (!notify && !speak) return;
    // An agent target is local to the sending daemon. For another host, the
    // tap handler routes with both IDs and a cold start can fall back to the tower.
    const status = notify
      ? await server.notifications
          .send({
            title: docked ? "星港 · 已靠港" : "星港 · 待应答",
            body: phrases[cue],
            key,
            open: hostId
              ? { type: "screen", screenId: "space" }
              : { type: "agent", agentId },
            data: hostId ? { agentId, hostId } : { agentId },
          })
          .then(
            (result) => result.status,
            () => "failed",
          )
      : "muted";
    if (
      stopped ||
      (active && !active()) ||
      status === "deduplicated" ||
      status === "rate_limited" ||
      !speakers.size
    )
      return;
    // The OS may suppress a focused session or have no eligible recipient.
    // Keep a visual cue in the app even when the speaker has been muted.
    const hint =
      notify && (docked || status === "failed" || status === "suppressed");
    if (speak || hint)
      await Promise.allSettled(
        [...speakers].map((push) => push({ cue, hostId, speak, hint })),
      );
  }

  server.handle(remoteAlert, async ({ hostId, agentId, eventId, cue }) => {
    await announce(cue, agentId, eventId, hostId);
    return {};
  });
  // Paseo waits for permission.before before it shows the question. Delay
  // the cue only, and keep it cancellable while the snapshot is in flight.
  const held = new Map<string, ReturnType<typeof setTimeout>>();
  const permission = server.addHook(
    "agent.permission.before",
    async ({ agent, request }, context) => {
      if (agent.background || stopped) return;
      const agentId = agent.id;
      const requestId = request.id;
      const key = JSON.stringify([agentId, requestId]);
      if (held.has(key)) return;
      const cue = requestKind(request) === "question" ? "question" : "confirm";
      // Before 0.23 only the hook supplied the plugin's own client.
      const paseo = server.paseo ?? context.paseo;
      const active = () => held.get(key) === timer;
      async function check() {
        try {
          const current = (await paseo.agents.ref(agentId).refresh())?.agent;
          if (
            !current ||
            current.background ||
            current.archivedAt ||
            current.status === "closed" ||
            !current.pendingPermissions?.some(({ id }) => id === requestId)
          )
            return;
        } catch {
          // A transient read failure shouldn't silence an unanswered request.
        }
        if (active())
          await announce(cue, agentId, requestId, undefined, active);
      }
      const timer = setTimeout(
        () => {
          void check()
            .catch(() => console.error("星港待应答提醒发送失败"))
            .finally(() => {
              if (active()) held.delete(key);
            });
        },
        agent.parentAgentId ? delay.child : delay.request,
      );
      held.set(key, timer);
    },
  );
  const resolved = server.addHook(
    "agent.permission.after",
    async ({ agent, requestId }) => {
      const key = JSON.stringify([agent.id, requestId]);
      clearTimeout(held.get(key));
      held.delete(key);
    },
  );
  const turns = watchTurns(server, announce);
  return () => {
    stopped = true;
    for (const timer of held.values()) clearTimeout(timer);
    held.clear();
    permission();
    resolved();
    turns();
    speakers.clear();
    recent.clear();
  };
}
