import { requestKind } from "../shared/request";
import { createHash } from "node:crypto";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { watchTurns } from "./docking";
import {
  alertSettings,
  phrases,
  remoteAlert,
  voiceEvents,
  type Cue,
  type LiveAlert,
} from "../shared/attention";

// The installation's own daemon watches live hooks even if every UI is closed.
// Connected clients can also forward new requests from their other hosts.
export function watchAttention(server: PluginServerContext) {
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
        [...speakers].map((push) => push({ cue, speak, hint })),
      );
  }

  server.handle(remoteAlert, async ({ hostId, agentId, eventId, cue }) => {
    await announce(cue, agentId, eventId, hostId);
    return {};
  });
  const permission = server.addHook(
    "agent.permission.before",
    async ({ agent, request }) => {
      if (agent.background) return;
      const cue = requestKind(request) === "question" ? "question" : "confirm";
      await announce(cue, agent.id, request.id);
    },
  );
  const turns = watchTurns(server, announce);
  return () => {
    permission();
    turns();
    speakers.clear();
    recent.clear();
  };
}
