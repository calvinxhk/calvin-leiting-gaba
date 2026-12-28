/** Test-only loopback host. No real homes, agents, projects, model processes or relays. */
import { once } from "node:events";
import { WebSocketServer } from "ws";
import { generateKeyPair, exportPublicKey, openDaemonSecureChannel } from "@getpaseo/relay/e2ee";
import { buildConnectionOffer, encodeConnectionOffer } from "@getpaseo/protocol/connection-offer-wire";
import {
  AgentSnapshotPayloadSchema,
  WorkspaceDescriptorPayloadSchema,
  WSOutboundMessageSchema,
} from "@getpaseo/protocol/messages";
import QRCode from "qrcode";
import { serializeRelayConnectionUri } from "@getpaseo/protocol/daemon-endpoints";

const iso = () => new Date().toISOString();
const project = "/examples/orbit";
const pageInfo = { hasMore: false, prevCursor: null, nextCursor: null };
const workspace = WorkspaceDescriptorPayloadSchema.parse({
  id: "orbit",
  projectId: "samples",
  name: "星港沙盒",
  projectDisplayName: "本地示例",
  projectKind: "directory",
  workspaceKind: "directory",
  projectRootPath: project,
  workspaceDirectory: project,
  status: "done",
  activityAt: iso(),
  gitRuntime: null,
  githubRuntime: null,
});
function snapshot(id, title, stage = "idle") {
  return AgentSnapshotPayloadSchema.parse({
    id,
    title,
    provider: "codex",
    model: "Sample",
    cwd: project,
    workspaceId: workspace.id,
    createdAt: iso(),
    updatedAt: iso(),
    lastUserMessageAt: null,
    status: stage,
    persistence: null,
    currentModeId: null,
    availableModes: [],
    pendingPermissions: [],
    capabilities: {
      supportsStreaming: true,
      supportsSessionPersistence: false,
      supportsDynamicModes: false,
      supportsMcpServers: false,
      supportsReasoningStream: false,
      supportsToolInvocations: true,
    },
  });
}

export async function testHost({
  port = 0,
  secured = true,
  mismatch = false,
  deny = false,
  v3 = false,
  holdCreation,
} = {}) {
  const main = snapshot("alpha", "本地连接检查");
  const review = snapshot("review", "模拟应答");
  review.pendingPermissions = [
    {
      id: "one",
      provider: "codex",
      kind: "tool",
      title: "查看当前目录",
      name: "shell",
      input: { command: "pwd" },
    },
  ];
  const agents = [main, review, snapshot("run", "模拟任务", "running")];
  const serverId = "orbit-offline-fixture";
  const daemonKeyPair = generateKeyPair();
  const server = new WebSocketServer({ host: "127.0.0.1", port });
  await once(server, "listening");
  const endpoint = "127.0.0.1:" + server.address().port;
  const offer = buildConnectionOffer({
    serverId,
    daemonPublicKeyB64: exportPublicKey(daemonKeyPair.publicKey),
    endpoint,
    useTls: false,
    minimumSecurityMode: "protected",
    routeId: v3 ? "rt-" + "a".repeat(52) : undefined,
  });
  const connect =
    "https://app.paseo.sh/#connect=" +
    encodeURIComponent(serializeRelayConnectionUri({ offer, password: "sample-pin" }));
  const link = v3
    ? connect
    : secured
      ? "https://app.paseo.sh/#offer=" + encodeConnectionOffer(offer)
      : "ws://" + endpoint;
  const events = [],
    modes = [],
    errors = [],
    sent = [];
  const rows = new Map(
    agents.map((a) => [
      a.id,
      [{ type: "assistant_message", text: "**安全连接已建立**\n\n这里是测试主机，只包含离线样例。" }],
    ]),
  );
  const sessions = new Set();
  function respond(data, send) {
    const message = JSON.parse(data);
    function write(raw) {
      WSOutboundMessageSchema.parse(raw);
      return send(JSON.stringify(raw));
    }
    const sendSession = (type, payload) => write({ type: "session", message: { type, payload } });
    if (message.type === "ping") return write({ type: "pong", timestamp: message.timestamp });
    if (message.type === "hello") {
      events.push({ type: "hello", clientType: message.clientType });
      if (deny || (v3 && message.auth?.password !== "sample-pin")) {
        write({ type: "hello.rejected", reason: "incorrect_password" });
        setTimeout(() => server.clients.forEach((ws) => ws.close(1008, "incorrect_password")), 50);
        return;
      }
      return sendSession("status", {
        status: "server_info",
        serverId: mismatch ? "wrong-host" : serverId,
        hostname: "Orbit Lab",
        version: "0.22.4",
        features: {
          nonAgentMessageQueue: true,
          workspaceMultiplicity: true,
          selectiveAgentTimeline: true,
          ownedSubscriptions: true,
          creationLifecycle: true,
          wholeTurnTimeline: true,
        },
      });
    }
    if (message.type !== "session") throw new Error("Unexpected envelope " + message.type);
    const m = message.message;
    events.push(m);
    const { requestId, agentId } = m;
    const a = agents.find((item) => item.id === agentId);
    const reply = (type, payload) => sendSession(type, { ...payload, requestId });
    switch (m.type) {
      case "subscription.release.request":
        return reply("subscription.release.response", { subscriptionId: m.subscriptionId });
      case "fetch_agents_request":
        return reply("fetch_agents_response", {
          entries: agents.map((agent) => ({ agent, project: null })),
          pageInfo,
          subscriptionId: m.subscribe?.subscriptionId ?? (m.subscribe ? "test-directory" : null),
        });
      case "fetch_agent_request":
        return reply("fetch_agent_response", { agent: a ?? null, error: null });
      case "agent.timeline.set_subscription.request":
        return reply("agent.timeline.set_subscription.response", {
          agentIds: m.agentIds,
          subscriptionId: "test-timeline",
        });
      case "fetch_agent_timeline_request": {
        const entries = rows.get(agentId).map((item, i) => ({
          provider: "codex",
          item,
          timestamp: a.updatedAt,
          seqStart: i + 1,
          seqEnd: i + 1,
          collapsed: [],
          sourceSeqRanges: [{ startSeq: i + 1, endSeq: i + 1 }],
        }));
        return reply("fetch_agent_timeline_response", {
          agentId,
          agent: a,
          direction: m.direction,
          projection: m.projection,
          epoch: "sample",
          reset: false,
          staleCursor: false,
          gap: false,
          window: { minSeq: 1, maxSeq: entries.length, nextSeq: entries.length + 1 },
          startCursor: { seq: 1, epoch: "sample" },
          endCursor: { seq: entries.length, epoch: "sample" },
          hasOlder: false,
          hasNewer: false,
          error: null,
          entries,
        });
      }
      case "send_agent_message_request":
        if (!sent.includes(m.messageId)) {
          sent.push(m.messageId);
          rows
            .get(agentId)
            .push(
              { type: "user_message", text: m.text },
              { type: "assistant_message", text: "回执已送达" },
            );
        }
        return reply("send_agent_message_response", {
          agentId,
          accepted: true,
          error: null,
          ...(a.status === "running" ? { deliveryStatus: "queued" } : {}),
        });
      case "agent_permission_response":
        a.pendingPermissions = [];
        rows.get(agentId).push({ type: "notification", message: "模拟操作已处理", level: "info" });
        return reply("agent_permission_resolved", { agentId, resolution: m.response });
      case "cancel_agent_request":
        a.status = "idle";
        return reply("cancel_agent_response", { agentId, agent: a, error: null });
      case "fetch_workspaces_request":
        return reply("fetch_workspaces_response", { entries: [workspace], pageInfo });
      case "list_available_providers_request":
        return reply("list_available_providers_response", {
          providers: [{ provider: "codex", available: true }],
          fetchedAt: iso(),
        });
      case "provider.usage.list.request":
        return reply("provider.usage.list.response", {
          fetchedAt: iso(),
          providers: [
            {
              providerId: "codex",
              displayName: "Codex",
              status: "available",
              planLabel: null,
              windows: [{ id: "week", label: "本周", usedPct: 19 }],
            },
          ],
        });
      case "agent.create.request":
      case "create_agent_request": {
        const chat = snapshot("new-" + agents.length, "模拟新会话");
        agents.unshift(chat);
        rows.set(chat.id, [{ type: "user_message", text: m.initialPrompt }]);
        if (m.type === "agent.create.request") {
          const confirm = () => reply("agent.create.response", { agent: chat, error: null });
          return holdCreation ? holdCreation.then(confirm) : confirm();
        }
        return reply("status", { status: "agent_created", agentId: chat.id, agent: chat });
      }
    }
  }

  server.on("connection", (socket) => {
    const transport = {
      send(data) {
        if (socket.readyState === 1) socket.send(data);
      },
      close(code, reason) {
        socket.close(code, reason);
      },
      onmessage: null,
      onclose: null,
      onerror: null,
    };
    let channel;
    const send = (s) => {
      if (!secured) return transport.send(s);
      void channel.then((c) => c.send(s)).catch(() => {});
    };
    const receive = (data) => {
      try {
        respond(data, send);
      } catch (e) {
        errors.push(e);
      }
    };
    sessions.add(send);
    socket.on("message", (data, binary) => {
      if (secured)
        transport.onmessage?.({
          data: binary ? Uint8Array.from(data).buffer : data.toString(),
          isBinary: binary,
        });
      else receive(data.toString());
    });
    socket.on("error", (err) => transport.onerror?.(err));
    socket.on("close", (code, reason) => {
      sessions.delete(send);
      transport.onclose?.(code, reason.toString());
    });
    if (secured) {
      channel = openDaemonSecureChannel(transport, {
        daemonKeyPair,
        minimumMode: "protected",
        events: { onmessage: receive },
      });
      channel.then(
        (c) => modes.push(c.securityMode()),
        (e) => errors.push(e),
      );
    }
  });
  function disconnect() {
    for (const socket of server.clients) socket.terminate();
  }
  return {
    link,
    endpoint,
    events,
    modes,
    errors,
    sent,
    agents,
    rows,
    qr: () => QRCode.toBuffer(link, { margin: 4, scale: 8 }),
    disconnect,
    append(id, item) {
      rows.get(id).push(item);
      for (const send of sessions)
        send(
          JSON.stringify({
            type: "session",
            message: {
              type: "agent.timeline.replacement",
              payload: {
                agentId: id,
                epoch: "sample",
                subscriptionId: "test-timeline",
              },
            },
          }),
        );
    },
    update(agent) {
      for (const send of sessions)
        send(
          JSON.stringify({
            type: "session",
            message: {
              type: "agent_update",
              payload: {
                kind: "upsert",
                agent,
                project: null,
                subscriptionId: "test-directory",
              },
            },
          }),
        );
    },
    async close() {
      disconnect();
      await new Promise((ok) => server.close(ok));
    },
  };
}
