import { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { type Connection, type Profile, type State, toChat, toRows, PAGE_SIZE } from "./model.ts";
import { parseTarget } from "./target.ts";

const noop = () => {};
const quiet = { debug: noop, info: noop, warn: noop, error: noop };
const listArgs = {
  filter: { includeArchived: false, includeInternal: false, excludeSubagents: true },
  includeBackground: false,
};
const limit = 48;

// The public client facade identifies itself as a CLI and has no relay security-floor
// option. Isolate the mobile SDK entry here and pin both SDK and protocol together.
export function live(profile: Profile): Connection {
  const target = parseTarget(profile.target);
  const offer = target.offer;
  const android = location.hostname === "appassets.androidplatform.net";
  const offline = offer
    ? "连接中断。请检查主机、中继或网络，正在重试。"
    : "无法直连。请检查网络及主机允许的来源，或改用配对码。正在重试。";
  const client = new DaemonClient({
    url: target.url,
    clientId: "orbit-" + profile.id,
    clientType: android ? "mobile" : "browser",
    clientInfo: { name: "星港 ORBIT", platform: android ? "android" : "web", appKind: "orbit-pocket" },
    password: profile.password || target.password,
    e2ee: offer
      ? { enabled: true, daemonPublicKeyB64: offer.daemonPublicKeyB64, minimumMode: "protected" }
      : undefined,
    logger: quiet,
    connectTimeoutMs: 15000,
    reconnect: { enabled: true, baseDelayMs: 1600, maxDelayMs: 30000 },
  });
  let disposed = false;
  let trusted = profile.serverId ?? offer?.serverId;
  let observe: (() => void) | undefined;
  let unsub: (() => void) | undefined;
  let directoryChanged: () => void = noop;

  async function readDirectory(cursor?: string) {
    // Do not read the same initial directory again after the subscription snapshot.
    // Wait until the SDK has finished its connection transition before subscribing.
    await Promise.resolve();
    requireConnected();
    const query = { ...listArgs, page: { limit, cursor }, timeout: 12000 };
    if (cursor || observe) return client.fetchAgents(query);

    const collection = client.observeAgents(query);
    let initialized = false;
    const release = () => {
      off();
      void collection.release().catch(noop);
      if (observe === release) observe = undefined;
    };
    const off = collection.subscribe({
      snapshot: noop,
      update: directoryChanged,
      error: () => {
        if (!initialized || disposed) return;
        release();
        directoryChanged();
      },
    });
    observe = release;
    try {
      const first = await collection.ready;
      initialized = true;
      return first;
    } catch (error) {
      release();
      throw error;
    }
  }
  function close() {
    if (disposed) return;
    disposed = true;
    unsub?.();
    observe?.();
    void client.close().catch(noop);
  }
  function requireConnected() {
    if (
      disposed ||
      !client.isConnected ||
      !trusted ||
      client.getLastServerInfoMessage()?.serverId !== trusted
    )
      throw new Error("未连接到原主机");
  }
  return {
    async start(state, changed) {
      directoryChanged = changed;
      const reject = (error: string) => {
        state({ state: "denied", error });
        queueMicrotask(close);
      };
      unsub = client.subscribeConnectionStatus((s) => {
        if (disposed) return;
        if (s.status === "connected") {
          const info = client.getLastServerInfoMessage();
          if (
            !info?.serverId ||
            (trusted && info.serverId !== trusted) ||
            (offer && info.serverId !== offer.serverId)
          ) {
            reject("主机身份已变化。请在电脑上核对后重新配对。");
            return;
          }
          trusted = info.serverId;
          const data: State = {
            state: "online",
            serverId: trusted,
            hostname: info.hostname ?? undefined,
            version: info.version ?? undefined,
          };
          state(data);
        } else if (s.status === "disconnected") {
          if (client.authFailureReason || client.helloRejection)
            reject(
              client.authFailureReason
                ? "请核对主机密码后重新连接。"
                : "主机拒绝了连接，请核对权限或重新配对。",
            );
          else if (offer && s.reason?.startsWith("Endpoint security handshake failed"))
            reject("中继未能建立受保护的连接。请更新电脑上的 Paseo，重新生成配对码。");
          else state({ state: "offline", error: offline });
        } else if (s.status === "connecting") state({ state: "connecting" });
      });
      try {
        await client.connect();
      } catch {
        if (disposed) return;
        if (client.authFailureReason || client.helloRejection) reject("请核对主机密码和设备权限。");
        else state({ state: "offline", error: offline });
      }
    },
    close,
    resume() {
      if (!disposed) client.ensureConnected({ verify: true });
    },
    async list(cursor) {
      requireConnected();
      const r = await readDirectory(cursor);
      const items = r.entries
        .map((a) => a.agent)
        .filter((a) => !a.archivedAt && !a.internal && !a.background)
        .map(toChat);
      return { items, next: r.pageInfo.hasMore ? (r.pageInfo.nextCursor ?? undefined) : undefined };
    },
    async options() {
      requireConnected();
      const [w, p] = await Promise.all([
        client.fetchWorkspaces({ page: { limit: 100 }, filter: { includeBackground: false } }),
        client.listAvailableProviders(),
      ]);
      const workspaces = w.entries
        .filter((a) => !a.internal && !a.background && !a.archivingAt)
        .flatMap((a) => {
          const cwd =
            a.workspaceDirectory || (a.workspaceKind === "directory" ? a.projectRootPath : null);
          if (!cwd) return [];
          const project = a.projectCustomName || a.projectDisplayName;
          const label = a.title || a.name || a.branch || a.id;
          return [
            { id: a.id, cwd, name: project && project !== label ? project + " / " + label : label },
          ];
        });
      return { workspaces, providers: p.providers.filter((a) => a.available).map((a) => a.provider) };
    },
    async usage() {
      requireConnected();
      const { providers } = await client.listProviderUsage();
      return providers
        .filter((p) => p.status === "available")
        .flatMap((p) =>
          p.windows.flatMap((w) => {
            const pc = w.remainingPct ?? (w.usedPct == null ? null : 100 - w.usedPct);
            if (pc == null || !Number.isFinite(pc)) return [];
            return [
              {
                id: p.providerId + "/" + w.id,
                label: p.displayName + " · " + w.label,
                percent: Math.round(Math.max(0, Math.min(100, pc))),
                reset: w.resetsAt ?? undefined,
              },
            ];
          }),
        );
    },
    async create({ id: workspaceId, cwd }, provider, text, id) {
      requireConnected();
      const a = await client.createAgent({
        workspaceId,
        cwd,
        provider,
        initialPrompt: text,
        idempotencyKey: id,
        clientMessageId: id,
      });
      return toChat(a);
    },
    async page(agent, dir, cursor) {
      requireConnected();
      const p = await client.fetchAgentTimeline(agent, {
        wholeTurns: false,
        direction: dir,
        cursor,
        projection: "projected",
        limit: PAGE_SIZE,
        timeout: 16000,
      });
      if (p.error || p.agentId !== agent) throw new Error("无法读取消息");
      if (dir !== "tail" && (p.reset || p.gap || p.staleCursor)) {
        const newest = await this.page(agent, "tail");
        return { ...newest, reset: true };
      }
      return {
        rows: toRows(p.entries),
        before: p.hasOlder ? (p.startCursor ?? undefined) : undefined,
        after: p.hasNewer ? (p.endCursor ?? undefined) : undefined,
      };
    },
    watch(agent, changed) {
      requireConnected();
      const sub = client.subscribeAgentTimeline(agent, changed);
      void sub.ready.then(changed, noop);
      return () => {
        void sub.release().catch(noop);
      };
    },
    async send(agent, text, messageId) {
      requireConnected();
      const r = await client.sendMessage(agent, text, { messageId, activeTurnBehavior: "queue" });
      return r.deliveryStatus === "queued" ? "queued" : "sent";
    },
    async respond(agent, id, response) {
      requireConnected();
      // Only answer the exact outstanding request, never a later one in the same chat.
      const current = await client.fetchAgent(agent);
      if (!current?.agent.pendingPermissions.some((p) => p.id === id)) throw new Error("请求已失效");
      requireConnected();
      const { resolution } = await client.respondToPermissionAndWait(agent, id, response, 15000);
      if (
        resolution.behavior !== response.behavior ||
        resolution.selectedActionId !== response.selectedActionId
      )
        throw new Error("应答已变化");
    },
    async stop(agent) {
      requireConnected();
      await client.cancelAgent(agent);
    },
  };
}
