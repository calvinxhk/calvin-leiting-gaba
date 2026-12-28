import { parseHostTarget } from "@getpaseo/protocol/host-target";
import { isRelayClientWebSocketUrl } from "@getpaseo/protocol/daemon-endpoints";

// A remote host is powerful. Never accept raw relay sockets without their signed-in
// endpoint identity, or pass credentials over plain LAN sockets.
export function parseTarget(input: string) {
  const value = input.trim();
  if (!value || value.length > 8192 || /[\r\n\0]/.test(value)) throw new Error("请粘贴完整的配对链接");
  let target: ReturnType<typeof parseHostTarget>;
  try {
    target = parseHostTarget(value);
  } catch {
    throw new Error("无法识别链接，请从 Paseo 的「配对设备」重新复制");
  }
  if (target.kind !== "socket" || target.socketPath) throw new Error("请使用配对链接或 wss:// 地址");
  const u = new URL(target.url);
  if (!["ws:", "wss:"].includes(u.protocol)) throw new Error("连接地址不受支持");
  if (u.protocol !== "wss:" && !["127.0.0.1", "localhost"].includes(u.hostname))
    throw new Error("远程连接需要 TLS。请用 Paseo 配对链接或 wss:// 地址");
  if (!target.offer && isRelayClientWebSocketUrl(target.url))
    throw new Error("请使用含主机公钥的完整配对链接");
  if (target.offer) {
    let valid = false;
    try {
      valid = atob(target.offer.daemonPublicKeyB64).length === 32;
    } catch {}
    if (!valid) throw new Error("配对链接的主机公钥无效");
  }
  return target;
}
