import type { Profile } from "./model.ts";

// WebView transfers a private MessagePort to this local, top-level document.
// There is no global JS interface and no browser fallback that writes secrets.
export const android = location.origin === "https://appassets.androidplatform.net";
type Handler = (value: unknown) => void;
const waits = new Map<number, Handler>();
let serial = 0;
let port: MessagePort | undefined;
let connected: () => void;
const ready = new Promise<void>((resolve) => {
  connected = resolve;
});
if (android)
  window.addEventListener("message", (e) => {
    if (e.data !== "orbit-native-1" || !e.ports[0] || port || window !== window.top) return;
    port = e.ports[0];
    port.onmessage = (message) => {
      const result = JSON.parse(message.data);
      if (result.event === "back" || result.event === "resume") {
        window.dispatchEvent(new Event("orbit:" + result.event));
        return;
      }
      waits.get(result.id)?.(result.value);
    };
    connected();
  });

async function ask(method: string, data?: unknown) {
  if (!android) return;
  await Promise.race([ready, new Promise<void>((resolve) => setTimeout(resolve, 4000))]);
  if (!port) throw new Error("本机服务不可用");
  const id = ++serial;
  return new Promise<unknown>((resolve, reject) => {
    const timeout = setTimeout(
      () => {
        waits.delete(id);
        reject(new Error("本机请求超时"));
      },
      method === "notifyPermission" ? 60000 : 5000,
    );
    waits.set(id, (result) => {
      clearTimeout(timeout);
      waits.delete(id);
      if (result === null) reject(new Error("本机操作未完成"));
      else resolve(result);
    });
    port!.postMessage(JSON.stringify({ id, method, data }));
  });
}
export async function loadProfiles(): Promise<Profile[]> {
  if (!android) return [];
  const saved = await ask("load");
  if (typeof saved !== "string") throw new Error("无法读取配对");
  const profiles = JSON.parse(saved);
  if (
    !Array.isArray(profiles) ||
    !profiles.every(
      (p) =>
        p &&
        typeof p.id === "string" &&
        typeof p.target === "string" &&
        typeof p.title === "string" &&
        p.remember &&
        typeof p.serverId === "string",
    )
  )
    throw new Error("本机配对资料不完整");
  return profiles;
}
export function saveProfiles(profiles: Profile[]) {
  return ask("save", JSON.stringify(profiles.filter((p) => p.remember && p.serverId)));
}

export async function requestAlerts() {
  if (android) return (await ask("notifyPermission")) === true;
  if (!("Notification" in window)) return false;
  return (await Notification.requestPermission()) === "granted";
}
export function notify(kind: "attention" | "done") {
  if (android) void ask("notify", kind).catch(() => {});
  else if ("Notification" in window && Notification.permission === "granted") {
    try {
      new Notification("星港 ORBIT", {
        body: kind === "attention" ? "有会话需要你应答。" : "有会话已靠港。",
        tag: "orbit-" + kind,
      });
    } catch {}
  }
}
export function minimize() {
  void ask("minimize").catch(() => {});
}
