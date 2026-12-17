import { requestKind } from "../shared/request";
import { createHash } from "node:crypto";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  alertSettings,
  phrases,
  remoteAlert,
  voiceEvents,
  type Cue,
} from "../shared/attention";

// The installation's own daemon watches live hooks even if every UI is closed.
// Connected clients can also forward new requests from their other hosts.
export function watchAttention(server: PluginServerContext) {
  const settings = server.registerSettings(alertSettings);
  const speakers = new Set<(event: { cue: Cue }) => Promise<void>>();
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

    // An agent target is local to the sending daemon. For another host, the
    // tap handler routes with both IDs and a cold start can fall back to the tower.
    const status = await server.notifications
      .send({
        title: "星港 · 待应答",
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
      );
    if (
      status === "deduplicated" ||
      status === "rate_limited" ||
      !speakers.size
    )
      return;
    const prefs = await settings.read();
    if (prefs.status === "ready" && prefs.values.voice)
      await Promise.allSettled([...speakers].map((push) => push({ cue })));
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
  const failure = server.addHook(
    "agent.turn.after",
    async ({ agent, turnId, outcome }) => {
      if (!agent.background && outcome.kind === "failed")
        await announce("error", agent.id, turnId ?? "failed");
    },
  );
  return () => {
    permission();
    failure();
    speakers.clear();
    recent.clear();
  };
}
