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
  async function announce(
    cue: Cue,
    agentId: string,
    eventId: string,
    hostId?: string,
  ) {
    const key = createHash("sha256")
      .update(JSON.stringify([hostId, agentId, cue, eventId]))
      .digest("hex");
    const now = Date.now();
    for (const [id, until] of recent) if (until <= now) recent.delete(id);
    if (recent.has(key)) return;
    recent.set(key, now + 60_000);

    const prefs = await settings.read().catch(() => null);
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
  // A request is only proof that one was raised. A parent agent, a steer, an
  // interrupt or another device can settle it within seconds. Speak only if
  // it is still outstanding after a grace period. A delegated session's
  // request first goes to its waiting parent, which Paseo gives 20 seconds.
  const held = new Map<string, () => void>();
  let stopped = false;
  const permission = server.addHook(
    "agent.permission.before",
    async ({ agent, request }, { paseo }) => {
      if (agent.background || stopped) return;
      const key = JSON.stringify([agent.id, request.id]);
      if (held.has(key)) return;
      const settled = await new Promise<boolean>((done) => {
        const timer = setTimeout(
          () => done(false),
          agent.parentAgentId ? delay.child : delay.request,
        );
        held.set(key, () => {
          clearTimeout(timer);
          done(true);
        });
      });
      held.delete(key);
      if (settled || stopped) return;
      try {
        const current = (await paseo.agents.ref(agent.id).refresh())?.agent;
        if (
          stopped ||
          !current ||
          current.background ||
          current.archivedAt ||
          current.status === "closed" ||
          !current.pendingPermissions?.some(({ id }) => id === request.id)
        )
          return;
      } catch {
        // Missing an outstanding question is worse than one late repeat.
        if (stopped) return;
      }
      const cue = requestKind(request) === "question" ? "question" : "confirm";
      await announce(cue, agent.id, request.id);
    },
  );
  const resolved = server.addHook(
    "agent.permission.after",
    async ({ agent, requestId }) => {
      held.get(JSON.stringify([agent.id, requestId]))?.();
    },
  );
  const turns = watchTurns(server, announce);
  return () => {
    stopped = true;
    for (const cancel of held.values()) cancel();
    held.clear();
    permission();
    resolved();
    turns();
    speakers.clear();
    recent.clear();
  };
}
