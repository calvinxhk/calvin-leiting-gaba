import type {
  PluginClientContext,
  PluginSubscriptionHandle,
} from "@getpaseo/plugin/client";
import {
  phrases,
  remoteAlert,
  voiceEvents,
  type Cue,
} from "../shared/attention";
import { clips } from "./voice-media";

let installation: Promise<string> | undefined;
let current: PluginClientContext | undefined;

// The sidebar, tower and composer can all be mounted at once. Any one can
// show a host toast, but a single event should never create three of them.
const displays = new Set<(message: string) => void>();
export function displayAlerts(show: (message: string) => void) {
  displays.add(show);
  return () => {
    displays.delete(show);
  };
}
function hint(message: string) {
  displays.values().next().value?.(message);
}

export async function remoteHost(hostId: string) {
  const client = current;
  if (!client) return false;
  // Sidebar views have no host prop. Resolve the installation once from the
  // SDK so signals from its own live hooks never also go through the relay.
  installation ??= Promise.resolve()
    .then(() => client.paseo.hosts.list())
    .then(({ self }) => self.serverId);
  try {
    const id = await installation;
    return current === client && hostId !== id;
  } catch {
    if (current === client) installation = undefined;
    return false;
  }
}

export function relayAttention(
  hostId: string,
  agentId: string,
  eventId: string,
  cue: Cue,
) {
  const client = current;
  if (!client) return;
  void remoteHost(hostId)
    .then((remote) => {
      if (remote && current === client)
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
        ({ cue, speak = true, hint: visible }) => {
          if (stopped || run !== generation) return;
          if (visible) hint(phrases[cue]);
          // Playback may be blocked until the first gesture in a browser.
          if (speak)
            void playCue(cue).catch(() => {
              if (!stopped && run === generation)
                hint(phrases[cue] + "语音未播放，可在视图设置里试听。");
            });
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
