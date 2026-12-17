import type {
  PluginClientContext,
  PluginSubscriptionHandle,
} from "@getpaseo/plugin/client";
import { remoteAlert, voiceEvents, type Cue } from "../shared/attention";
import { clips } from "./voice-media";

let installation: Promise<string> | undefined;
let current: PluginClientContext | undefined;

export function relayAttention(
  hostId: string,
  agentId: string,
  eventId: string,
  cue: Cue,
) {
  const client = current;
  if (!client) return;
  // Sidebar views have no host prop. Resolve the installation once from the
  // SDK so signals from its own live hooks never also go through the relay.
  installation ??= Promise.resolve()
    .then(() => client.paseo.hosts.list())
    .then(({ self }) => self.serverId);
  void installation
    .then((id) => {
      if (current === client && hostId !== id)
        return client.rpc(remoteAlert, { hostId, agentId, eventId, cue });
    })
    .catch(() => {
      if (current === client) installation = undefined;
    });
}

export async function playCue(cue: Cue) {
  if (!current) throw Error("语音不可用");
  await current.playAudio({ mimeType: "audio/mpeg", base64: clips[cue] });
}

export function installAlerts(client: PluginClientContext) {
  current = client;
  let stopped = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let stop: PluginSubscriptionHandle | undefined;
  let delay = 2000;
  let generation = 0;
  // Paseo handles connection swaps. Reopen only when the subscription
  // itself closes, e.g. if the server entry was still starting on reload.
  function listen() {
    if (stopped) return;
    const run = ++generation;
    retry = undefined;
    stop?.();
    const reconnect = () => {
      if (stopped || run !== generation || retry !== undefined) return;
      retry = setTimeout(listen, delay);
      delay = Math.min(delay * 2, 30_000);
    };
    try {
      stop = client.subscribe(
        voiceEvents,
        {},
        ({ cue }) => {
          // Playback may be blocked until the first gesture in a browser.
          if (!stopped && run === generation) void playCue(cue).catch(() => {});
        },
        { onClosed: reconnect },
      );
      void stop.ready.then(() => {
        if (run === generation) delay = 2000;
      }, reconnect);
    } catch {
      reconnect();
    }
  }
  listen();
  const detach = client.onNotificationOpen(
    ({ event, navigation, openScreen }) => {
      const { agentId, hostId } = event.data ?? {};
      if (typeof agentId === "string")
        navigation.openAgent({
          agentId,
          ...(typeof hostId === "string" && { serverId: hostId }),
        });
      else openScreen({ screenId: "space" });
    },
  );
  return () => {
    stopped = true;
    clearTimeout(retry);
    stop?.();
    detach();
    if (current === client) {
      current = undefined;
      installation = undefined;
    }
  };
}
