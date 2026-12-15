import { useMemo, useSyncExternalStore } from "react";
import { createCollectionQuery } from "../node_modules/@getpaseo/plugin/dist/client/query.js";
let hosts = [
  "Mac mini",
  "构建机",
  "设计工作站",
  "归档机",
  "Mac mini",
  "测试机",
].map((label, i) => ({
  serverId: ["mini", "linux", "studio", "archive", "srv_office", "test"][i],
  label,
  status: i === 3 ? "offline" : i === 5 ? "connecting" : "online",
}));
const products = ["Nebula", "Atlas", "Aurora", "星桥", "设计系统", "数据平台"];
const titles = [
  "课程目录与检索",
  "移动端适配",
  "界面走查与侧边栏交互验收，整理不同屏幕宽度下的布局问题",
  "批量导入",
  "导出进度",
  "数据同步",
  "交互细节",
  "反馈整理",
  "发布前检查",
  "任务回放",
  "体验优化",
  "指标分析",
];
export const ref = (kind, hostId, id) => ({
  kind,
  hostId,
  id,
  key: JSON.stringify([kind, hostId, id]),
});
// Keep the offline sample useful on any date. Only the most recent
// activity of a session is available to the real plugin.
const sampleTime = Date.now();
const minutesAgo = [
  4, 13, 22, 36, 51, 75, 132, 190, 270, 339, 401, 480, 660, 820, 1190, 1520,
  2800, 5300,
];
let ws = [];
let agents = [];
for (let i = 0; i < 6; i++)
  for (let h = 0; h < 4; h++) {
    if (h === 2 && i % 2) continue;
    // Atlas has two distinct workspaces sharing a checkout on the same host.
    const shared = i === 1 && h < 2;
    const hostId = shared ? hosts[0].serverId : hosts[h].serverId,
      projectDisplayName = products[i],
      name = ["应用", "服务", "设计", "备份"][h] + " · " + projectDisplayName,
      directory = shared
        ? "/Projects/Atlas"
        : "/Projects/" + projectDisplayName + "/" + h;
    const suffix = shared ? i + "-" + h : String(i);
    const workspace = ref("workspace", hostId, "folder" + suffix);
    ws.push({
      ref: workspace,
      project: ref("project", hostId, "project" + i),
      title: shared
        ? h
          ? "检查文档站点的发布流程"
          : "整理产品需求与设计稿"
        : null,
      projectDisplayName,
      name,
      directory,
      projectRootPath: directory,
      labels: [i % 2 ? "体验" : "研发"],
      branch: h && !shared ? "develop" : "main",
      pinnedAt: i ? null : "2026-10-12",
      indicatorLabel: "样例",
      kind: h && !shared ? "worktree" : "local_checkout",
    });
    for (let j = 0; j < 1 + ((i * 2 + h + 3) % 5); j++) {
      const k = (i * 3 + h * 2 + j) % 10;
      // A question remains open after a read clears the attention flag.
      const question = i === 4 && h === 1 && j === 0;
      const sleeping = k === 9 && h === 1;
      agents.push({
        ref: ref("agent", hostId, "session" + suffix + "-" + j),
        workspace,
        title: titles[(i + h * 4 + j) % titles.length],
        provider: j % 2 ? "Claude" : "Codex",
        model: j % 2 ? "Sonnet" : "GPT",
        status: sleeping
          ? "closed"
          : k < 4 || question
            ? "running"
            : k === 8
              ? "error"
              : "idle",
        attentionReason: question
          ? null
          : k === 4
            ? "permission"
            : k > 5 && k < 8
              ? "finished"
              : null,
        requiresAttention: !question && (k === 4 || k === 6 || k === 7),
        lastUserMessageAt:
          k === 9 && !sleeping
            ? null
            : new Date(sampleTime - 86400000).toISOString(),
        pendingPermissions: question
          ? [{ kind: "question" }]
          : k === 4
            ? [{ kind: "tool" }]
            : [],
        backgroundWork: { count: 0 },
        parentAgentId: j === 3 ? "parent" : null,
        cwd: directory,
        createdAt: new Date(sampleTime - 10 * 86400000).toISOString(),
        lastActivityAt: new Date(
          sampleTime -
            60000 * minutesAgo[(i * 5 + h * 3 + j * 7) % minutesAgo.length],
        ).toISOString(),
      });
    }
  }
// ?fleet=small mirrors a light day: four machines, a handful of sessions and
// sibling repositories that share a leading word.
if (new URLSearchParams(globalThis.location?.search).get("fleet") === "small") {
  hosts = ["工作笔记本", "构建机", "Mac mini", "测试机"].map((label, i) => ({
    serverId: ["laptop", "linux", "mini", "test"][i],
    label,
    status: "online",
  }));
  const plan = [
    [
      "nova-course-studio",
      "laptop",
      "课程素材整理",
      "Codex",
      "gpt-6.3-astra",
      "finished",
      24,
    ],
    [
      "nova-companion",
      "laptop",
      "侧栏视觉优化",
      "Claude",
      "claude-opus-5-5",
      "finished",
      4,
    ],
    [
      "nova-companion",
      "laptop",
      "看一下 PR 进度并评审",
      "Codex",
      "gpt-6.3-astra",
      "running",
      1,
    ],
    [
      "nova-companion",
      "mini",
      "调研新版本能力，看看哪些能用上",
      "Claude",
      "claude-opus-5-5",
      "running",
      1,
    ],
    [
      "nova-companion-windows",
      "linux",
      "对齐 Windows 端设置页",
      "Codex",
      "gpt-6.3-astra",
      "running",
      2,
    ],
    [
      "个人笔记",
      "laptop",
      "帮我写一段一分钟的自我介绍视频脚本，先给结构",
      "Codex",
      "gpt-6.3-astra",
      "question",
      5,
    ],
    ["周报", "laptop", null],
  ];
  ws = [];
  agents = [];
  plan.forEach(
    ([project, hostId, title, provider, model, state, minutes], index) => {
      const directory = "/Projects/" + project;
      const workspace = ref("workspace", hostId, "small-" + project);
      if (!ws.some((item) => item.ref.key === workspace.key))
        ws.push({
          ref: workspace,
          project: ref("project", hostId, "small-" + project),
          title: null,
          projectDisplayName: project,
          name: project,
          directory,
          projectRootPath: directory,
          labels: [],
          branch: "main",
          pinnedAt: null,
          indicatorLabel: "样例",
          kind: "local_checkout",
        });
      if (!title) return;
      agents.push({
        ref: ref("agent", hostId, "small-" + index),
        workspace,
        title,
        provider,
        model,
        status: state === "finished" ? "idle" : "running",
        attentionReason: state === "finished" ? "finished" : null,
        requiresAttention: state === "finished" && index === 0,
        lastUserMessageAt: new Date(sampleTime - 3600000).toISOString(),
        pendingPermissions: state === "question" ? [{ kind: "question" }] : [],
        backgroundWork: { count: 0 },
        parentAgentId: null,
        cwd: directory,
        createdAt: new Date(sampleTime - (40 - index) * 60000).toISOString(),
        lastActivityAt: new Date(sampleTime - minutes * 60000).toISOString(),
      });
    },
  );
}
const listeners = new Set(),
  subscribe = (f) => {
    listeners.add(f);
    return () => listeners.delete(f);
  },
  emit = () => listeners.forEach((f) => f());
export function flip() {
  hosts = hosts.map((h, i) =>
    i !== 1
      ? h
      : { ...h, status: h.status === "online" ? "offline" : "online" },
  );
  emit();
}
// The first two steps change only the live directory. The compact plugin
// snapshot stays running and read until the third step ends the turn.
let step = 0;
export function change() {
  step = (step + 1) % 4;
  agents = agents.map((agent, index) =>
    index
      ? agent
      : {
          ...agent,
          status: step === 3 ? "idle" : "running",
          pendingPermissions: step === 1 ? [{ kind: "question" }] : [],
          requiresAttention: false,
          attentionReason: null,
        },
  );
  emit();
}
export function useHosts() {
  return useSyncExternalStore(subscribe, () => hosts);
}
function useQuery(source, q) {
  const project = useMemo(() => createCollectionQuery(), []);
  return project(useSyncExternalStore(subscribe, source), q);
}
export const useWorkspaces = (q) => useQuery(() => ws, q),
  useAgents = (q) => useQuery(() => agents, q);
let values,
  revision = 0;
export function useSettings(def) {
  if (!values)
    values = def.schema.parse(
      JSON.parse(localStorage.getItem("calvin-demo") || "{}"),
    );
  useSyncExternalStore(subscribe, () => revision);
  return {
    status: "ready",
    values,
    revision,
    save: async (next, r) => {
      if (r !== revision) throw Error("conflict");
      values = def.schema.parse(next);
      revision++;
      localStorage.setItem("calvin-demo", JSON.stringify(values));
      emit();
      return true;
    },
  };
}

// Keep demo mutations in memory and match the host as well as the session ID.
export function getPaseoClient(hostId) {
  const snapshot = async () => ({
    entries: [
      {
        provider: "codex",
        label: "Codex",
        status: "ready",
        models: [
          {
            id: "standard",
            label: "标准模型",
            isDefault: true,
            thinkingOptions: [
              { id: "low", label: "低" },
              { id: "high", label: "高" },
            ],
          },
          { id: "fast", label: "快速模型" },
        ],
      },
      {
        provider: "claude",
        label: "Claude",
        status: hostId === "linux" ? "unavailable" : "ready",
        models: [{ id: "standard", label: "标准模型" }],
      },
    ],
  });
  return {
    providers: { snapshot, waitForReady: snapshot },
    workspaces: {
      ref(id) {
        const workspace = ws.find(
          (item) => item.ref.hostId === hostId && item.ref.id === id,
        );
        return {
          refresh: async () => ({ workspaceDirectory: workspace?.directory }),
          async archive() {
            if (
              !workspace ||
              !hosts.some(
                (host) => host.serverId === hostId && host.status === "online",
              )
            )
              return { archivedAt: null, error: "目标主机或工作区不可用" };
            ws = ws.filter((item) => item.ref.key !== workspace.ref.key);
            agents = agents.filter(
              (agent) => agent.workspace.key !== workspace.ref.key,
            );
            emit();
            return { archivedAt: new Date().toISOString(), error: null };
          },
          async setTitle(title) {
            if (
              !workspace ||
              !hosts.some(
                (host) => host.serverId === hostId && host.status === "online",
              )
            )
              throw Error("目标主机或工作区不可用");
            ws = ws.map((item) =>
              item.ref.key === workspace.ref.key ? { ...item, title } : item,
            );
            emit();
            return { title };
          },
          agents: {
            async create({ title, prompt, config }) {
              if (
                !workspace ||
                !hosts.some(
                  (host) =>
                    host.serverId === hostId && host.status === "online",
                )
              )
                throw Error("目标主机或工作区不可用");
              const refId = "demo-" + Date.now();
              const [provider, model] = config.provider.split("/");
              const createdAt = new Date().toISOString();
              agents = [
                ...agents,
                {
                  ref: ref("agent", hostId, refId),
                  workspace: workspace.ref,
                  title: title || prompt || "新会话",
                  provider,
                  model,
                  status: prompt ? "running" : "idle",
                  attentionReason: null,
                  requiresAttention: false,
                  lastUserMessageAt: prompt ? createdAt : null,
                  backgroundWork: { count: 0 },
                  cwd: workspace.directory,
                  createdAt,
                  lastActivityAt: createdAt,
                },
              ];
              emit();
              return { id: refId };
            },
          },
        };
      },
    },
    agents: {
      async list() {
        const snapshot = () => ({
          entries: agents
            .filter((agent) => agent.ref.hostId === hostId)
            .map((agent) => ({ agent: { ...agent, id: agent.ref.id } })),
          pageInfo: { nextCursor: null },
        });
        return {
          ...snapshot(),
          subscription: {
            subscribe(observer) {
              const sync = () => observer.snapshot(snapshot());
              sync();
              return subscribe(sync);
            },
            async release() {},
          },
        };
      },
      ref(id) {
        return {
          async archive() {
            if (
              !hosts.some(
                (host) => host.serverId === hostId && host.status === "online",
              )
            )
              throw Error("主机已离线");
            agents = agents.filter(
              (agent) => agent.ref.hostId !== hostId || agent.ref.id !== id,
            );
            emit();
            return { archivedAt: new Date().toISOString() };
          },
        };
      },
    },
  };
}
