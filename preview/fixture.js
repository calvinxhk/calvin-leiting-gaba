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
const sampleQuestion = (id) => ({
  id,
  kind: "question",
  name: "request_user_input_async",
});
const minutesAgo = [
  4, 13, 22, 36, 51, 75, 132, 190, 270, 339, 401, 480, 660, 820, 1190, 1520,
  2800, 5300,
];
// A host reports the tokens of a session's latest turn and how full its
// context is. Claude counts cache reads apart from input, Codex inside it.
const loads = [
  0.08, 0.12, 0.17, 0.2, 0.24, 0.27, 0.31, 0.33, 0.38, 0.41, 0.46, 0.52, 0.58,
  0.66, 0.74, 0.86, 0.93,
];
function reading(seed, claude) {
  // A session nobody has prompted since its host restarted has no reading.
  if (seed % 9 === 0) return undefined;
  const max = claude ? 200000 : 272000;
  const used = Math.round(max * loads[seed % loads.length]);
  return claude
    ? {
        inputTokens: 40 + seed * 13,
        cachedInputTokens: Math.round(used * 0.93),
        outputTokens: 800 + seed * 61,
        totalCostUsd: Math.round(40 + seed * 21) / 100,
        contextWindowUsedTokens: used,
        contextWindowMaxTokens: max,
      }
    : {
        inputTokens: used,
        cachedInputTokens: Math.round(used * 0.88),
        outputTokens: 600 + seed * 37,
        contextWindowUsedTokens: used,
        contextWindowMaxTokens: max,
      };
}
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
      // The data platform is a plain folder, so it cannot make worktrees.
      projectKind: i === 5 ? "directory" : "git",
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
          ? [sampleQuestion("initial")]
          : k === 4
            ? [{ id: "approval", kind: "tool" }]
            : [],
        backgroundWork: { count: 0 },
        lastUsage: sleeping
          ? undefined
          : reading((i * 7 + h * 13 + j * 29) % 97, j % 2 === 1),
        parentAgentId: j === 3 ? "parent" : null,
        cwd: directory,
        createdAt: new Date(sampleTime - 10 * 86400000).toISOString(),
        // A turn in progress keeps reporting activity. One has been silent
        // for hours, and a few finished sessions have sat for over a week.
        lastActivityAt: new Date(
          sampleTime -
            60000 *
              (i === 3 && h === 0 && j === 1
                ? 190
                : !sleeping && (k < 4 || question)
                  ? 3 + ((i * 7 + h * 5 + j * 3) % 34)
                  : k === 9 && !sleeping
                    ? 11000 + j * 1500
                    : minutesAgo[(i * 5 + h * 3 + j * 7) % minutesAgo.length]),
        ).toISOString(),
      });
    }
  }
const fleetScenario = new URLSearchParams(globalThis.location?.search).get(
  "fleet",
);
// ?fleet=small mirrors a light day: four machines, a handful of sessions and
// sibling repositories that share a leading word.
// ?fleet=zones has two machines whose workspaces carry names of their own,
// and more projects at rest than in use.
const codex = ["Codex", "gpt-6.3-astra"];
const claude = ["Claude", "claude-opus-5-5"];
const zones = [
  ["nova-companion", "laptop", "多音字校对", ...claude, "finished", 6, "1.1.0"],
  ["nova-port", "laptop", "侧栏区域设计", ...claude, "running", 1, "视图优化"],
  ["个人笔记", "laptop", "重置音色", ...codex, "finished", 740, "起号"],
  ["nova-course", "laptop", null, , , , , "main"],
  ["nova-course-studio", "laptop", null, , , , , "课程样例"],
  ["nova-user", "laptop", null, , , , , "登录测试"],
  ["周报", "laptop", null, , , , , "main"],
  [
    "nova-companion",
    "mini",
    "应用商店回归检查",
    ...codex,
    "question",
    12,
    "1.0.9",
  ],
  ["nova-companion", "mini", "崩溃日志归类", ...codex, "running", 2, "1.0.9"],
  ["nova-companion", "mini", "新引导页", ...claude, "finished", 55, "2.0"],
];
if (fleetScenario === "small" || fleetScenario === "zones") {
  hosts = ["工作笔记本", "构建机", "Mac mini", "测试机"].map((label, i) => ({
    serverId: ["laptop", "linux", "mini", "test"][i],
    label,
    status: "online",
  }));
  if (fleetScenario === "zones")
    hosts = [
      { serverId: "laptop", label: "工作 MacBook Pro", status: "online" },
      { serverId: "mini", label: "工作室 Mac mini", status: "online" },
    ];
  const plan =
    fleetScenario === "zones"
      ? zones
      : [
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
    (
      [project, hostId, title, provider, model, state, minutes, name],
      index,
    ) => {
      const directory = "/Projects/" + project;
      const workspace = ref(
        "workspace",
        hostId,
        "small-" + project + (name ? "-" + name : ""),
      );
      if (!ws.some((item) => item.ref.key === workspace.key))
        ws.push({
          ref: workspace,
          project: ref("project", hostId, "small-" + project),
          title: name ?? null,
          projectDisplayName: project,
          name: project,
          directory,
          projectRootPath: directory,
          labels: [],
          branch: "main",
          pinnedAt: null,
          indicatorLabel: "样例",
          kind: "local_checkout",
          projectKind: "git",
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
        pendingPermissions:
          state === "question" ? [sampleQuestion("initial")] : [],
        backgroundWork: { count: 0 },
        lastUsage: reading(index * 23 + 5, provider === "Claude"),
        parentAgentId: null,
        cwd: directory,
        createdAt: new Date(sampleTime - (40 - index) * 60000).toISOString(),
        lastActivityAt: new Date(sampleTime - minutes * 60000).toISOString(),
      });
    },
  );
} else if (fleetScenario === "single") {
  hosts = hosts.slice(0, 1);
  ws = ws.filter((item) => item.ref.hostId === hosts[0].serverId);
  agents = agents.filter((item) => item.ref.hostId === hosts[0].serverId);
}
const listeners = new Set(),
  subscribe = (f) => {
    listeners.add(f);
    return () => listeners.delete(f);
  },
  emit = () => listeners.forEach((f) => f());

// With ?fleet=small&children=1 the first parent already had a child when the
// plugin connected. The second shares a workspace and gets live events only.
const children = new URLSearchParams(globalThis.location?.search).get(
  "children",
);
const eventObservers = new Set();
const docking = new URLSearchParams(globalThis.location?.search).has("docking");
const directories = new Set();
const timelines = new Set();
let voyage = 1;

// ?fleet=small&services=1. A finished preview, and another host's unknown
// job with the same provider ID. Only simulated jobs can be marked here.
const services = new URLSearchParams(globalThis.location?.search).get(
  "services",
);
const jobListeners = new Set();
const sampleJobs = new Map();
const shell = (id, command, description = null) => ({
  id,
  command,
  description,
  kind: "shell",
  startedAt: new Date(sampleTime - 3600000).toISOString(),
});
const previewServer = shell(
  "shell-1",
  'cd "/Projects/Sample Site" && python3 scripts/preview_gallery.py demo --port 8080 --no-open',
  "Start the preview server",
);
let readFails = services === "retry";
let saveFails = services === "retry";
if (services) {
  for (const [index, title, job] of [
    [3, "演示站点预览", previewServer],
    [0, "自定义后台作业", shell("shell-1", "node tools/local.js")],
  ]) {
    const a = agents[index];
    Object.assign(a, {
      title,
      status: "idle",
      attentionReason: index ? "finished" : null,
      requiresAttention: !!index,
      backgroundWork: { count: 1 },
      waitingOn: 1,
    });
    sampleJobs.set(a.ref.key, [job]);
    ws.find((w) => w.ref.key === a.workspace.key).status = "running";
  }
}

function progressServices() {
  const a = agents[3];
  const jobs = step === 3 ? [] : [previewServer];
  if (step === 1) jobs.push(shell("shell-2", "npm run build"));
  sampleJobs.set(a.ref.key, jobs);
  ws = ws.map((w) =>
    w.ref.key === a.workspace.key
      ? { ...w, status: jobs.length ? "running" : "done" }
      : w,
  );
  updateDock(3, {
    backgroundWork: { count: jobs.length },
    waitingOn: jobs.length,
  });
  for (const listener of jobListeners)
    if (listener.key === a.ref.key) listener.next(jobs);
}

// ?fleet=small&docking=1 starts with a historical unread finish. One
// laptop turn ends normally. A build machine then waits on a child.
function updateDock(index, fields) {
  const current = agents[index];
  const updatedAt = new Date(Date.now()).toISOString();
  const agent = { ...current, updatedAt, ...fields };
  agents = agents.map((item) => (item === current ? agent : item));
  for (const { hostId, observer } of directories)
    if (hostId === agent.ref.hostId)
      observer.update({
        type: "agent_update",
        payload: { kind: "upsert", agent: { ...agent, id: agent.ref.id } },
      });
  emit();
}

// The workspace a session belongs to, as Paseo knows it when the session's
// tab is on screen.
export function workspaceOf(target) {
  return agents.find((agent) => agent.ref.key === target.key)?.workspace;
}

export function readDock(target) {
  if (!docking && !services) return;
  const index = agents.findIndex((agent) => agent.ref.key === target.key);
  if (agents[index]?.attentionReason === "finished")
    updateDock(index, { requiresAttention: false, attentionReason: null });
}

function progressDocking() {
  const child = (status) => {
    const ref = agents[4].ref;
    for (const { hostId, observer } of eventObservers)
      if (hostId === ref.hostId)
        observer.update({
          type: "agent.provider_subagents.update",
          payload: {
            kind: "upsert",
            subagent: { parentAgentId: ref.id, id: "build", status },
          },
        });
  };
  if (step === 0) {
    voyage++;
    for (const i of [2, 4])
      updateDock(i, {
        status: "running",
        requiresAttention: false,
        attentionReason: null,
      });
    return;
  }
  if (step === 3) return child("completed");
  const index = step === 1 ? 2 : 4;
  const ref = agents[index].ref;
  if (step === 2) child("running");
  const end = () => {
    for (const { hostId, id, next } of timelines)
      if (ref.id === id && ref.hostId === hostId)
        next({
          agentId: id,
          event: { type: "turn_completed", turnId: "turn-" + voyage },
        });
  };
  if (step === 1) end();
  updateDock(index, {
    status: "idle",
    requiresAttention: true,
    attentionReason: "finished",
    lastActivityAt: new Date().toISOString(),
  });
  if (step === 2) end();
}
if (children) {
  ws[0].status = ws[1].status = "running";
  agents[0].waitingOn = agents[1].waitingOn = 0;
}

function progressChildren() {
  const parent = agents[1].ref;
  function send(id, status) {
    for (const { hostId, observer } of eventObservers)
      if (hostId === parent.hostId)
        observer.update({
          type: "agent.provider_subagents.update",
          payload: {
            kind: "upsert",
            subagent: { id, status, parentAgentId: parent.id },
          },
        });
  }
  if (step === 1) {
    send("a", "running");
    send("b", "running");
  } else if (step === 2) send("a", "completed");
  else if (step === 3) send("b", "completed");
  else {
    ws = ws.map((w, i) => (i ? w : { ...w, status: "done" }));
    emit();
  }
}

// With ?fleet=small&questions=events only the permission feed changes.
// With questions=gap the workspace updates but the directory still lags.
const questions = new URLSearchParams(globalThis.location?.search).get(
  "questions",
);
function progressQuestions() {
  const target = agents[2];
  if (questions === "gap") {
    ws = ws.map((workspace) =>
      workspace.ref.key === target.workspace.key
        ? { ...workspace, status: step === 1 ? "needs_input" : "running" }
        : workspace,
    );
    emit();
    return;
  }
  const agentId = target.ref.id;
  const send = (type, payload) => {
    for (const { hostId, events, observer } of eventObservers)
      if (hostId === target.ref.hostId && events.includes(type))
        observer.update({ type, payload: { agentId, ...payload } });
  };
  if (step === 1 || step === 2)
    send("agent_permission_request", {
      request: sampleQuestion("ask-" + step),
    });
  if (step === 2 || step === 3)
    send("agent_permission_resolved", { requestId: "ask-" + (step - 1) });
}

// The compact list remembers a sleeping session. The first two directory
// snapshots lag one step behind the per-session response. On the third
// step only the directory sees the new turn, without an activeTurn field.
const turns = new URLSearchParams(globalThis.location?.search).get("turns");
if (turns) {
  agents[2].status = "closed";
  agents[2].updatedAt = agents[2].lastActivityAt;
  ws[1].status = "done";
}
function turnSnapshot(agent, direct = false) {
  if (!turns || agent !== agents[2]) return agent;
  if (turns === "resume" && !direct) return agent;
  const phase = direct || step === 3 ? step : step - 1;
  if (phase < 1) return agent;
  const updatedAt = new Date(
    Date.parse(agent.updatedAt) + phase * 1000,
  ).toISOString();
  return {
    ...agent,
    updatedAt,
    status: phase === 2 ? "idle" : "running",
    activeTurn:
      phase === 1 ? { turnId: "demo", startedAt: updatedAt } : undefined,
  };
}
function progressTurns() {
  // The app missed both notifications while it was in the background.
  if (turns === "resume") return;
  if (step === 0)
    agents = agents.map((agent, i) =>
      i === 2
        ? {
            ...agent,
            updatedAt: new Date(
              Date.parse(agent.updatedAt) + 4000,
            ).toISOString(),
          }
        : agent,
    );
  ws = ws.map((w, i) =>
    i === 1
      ? {
          ...w,
          status: step === 3 ? undefined : step === 1 ? "running" : "done",
        }
      : w,
  );
  emit();
}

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
  if (services) return progressServices();
  if (docking) return progressDocking();
  if (children) return progressChildren();
  if (questions) return progressQuestions();
  if (turns) return progressTurns();
  agents = agents.map((agent, index) =>
    index
      ? agent
      : {
          ...agent,
          status: step === 3 ? "idle" : "running",
          pendingPermissions: step === 1 ? [sampleQuestion("progress")] : [],
          requiresAttention: false,
          attentionReason: null,
          lastUsage: agent.lastUsage && {
            ...agent.lastUsage,
            contextWindowUsedTokens: Math.min(
              agent.lastUsage.contextWindowMaxTokens,
              agent.lastUsage.contextWindowUsedTokens +
                agent.lastUsage.contextWindowMaxTokens * 0.07,
            ),
          },
        },
  );
  emit();
}
// The page loads from a file, so it cannot route by path. Paseo's link
// policy stands in, and the demo shows where the link leads.
export async function openExternalUrl(url) {
  window.dispatchEvent(new CustomEvent("demo-link", { detail: url }));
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
// A plugin reads one session of its own host by ID.
export function useAgent(id, select = (agent) => agent) {
  const all = useSyncExternalStore(subscribe, () => agents);
  const agent = all.find((item) => item.ref.id === id);
  return agent ? select(agent) : null;
}
// Device settings have independent revisions, just as in the plugin host.
const documents = new Map();
export function useSettings(def) {
  const key =
    def.id === "product-layout" ? "calvin-demo" : "calvin-demo-" + def.id;
  const read = () =>
    def.schema.parse(JSON.parse(localStorage.getItem(key) || "{}"));
  if (!documents.has(key)) documents.set(key, { values: read(), revision: 0 });
  const doc = documents.get(key);
  useSyncExternalStore(subscribe, () => doc.revision);
  return {
    status: "ready",
    values: doc.values,
    revision: doc.revision,
    reload: async () => {
      doc.values = read();
      doc.revision++;
      emit();
    },
    save: async (next, r) => {
      if (r !== doc.revision) return false;
      const values = def.schema.parse(next);
      localStorage.setItem(key, JSON.stringify(values));
      doc.values = values;
      doc.revision++;
      emit();
      return true;
    },
  };
}

// What each sample host reports about its providers' quotas. Two hosts share
// one Claude plan and one Codex plan, a third is close to its limit, and one
// sign-in has expired.
const hour = 3600000;
const at = (offset) => new Date(sampleTime + offset).toISOString();
const quotaWindow = (id, label, usedPct, resets, durationSeconds, more) => ({
  id,
  label,
  shortLabel: label,
  summary: !more?.detail,
  usedPct,
  remainingPct: 100 - usedPct,
  resetsAt: at(resets),
  durationSeconds,
  runsOutAt: more?.runsOut ? at(more.runsOut) : null,
  tone: usedPct >= 90 ? "danger" : usedPct >= 70 ? "warning" : "ok",
});
const plans = {
  team: {
    providerId: "claude",
    displayName: "Claude",
    status: "available",
    planLabel: "Team 5x",
    windows: [
      quotaWindow("five_hour", "Session", 79, 1.2 * hour, 18000),
      quotaWindow("weekly", "Weekly", 21, 76 * hour, 604800),
      quotaWindow("weekly_model", "Weekly · Fable", 34, 76 * hour, 604800, {
        detail: true,
      }),
    ],
  },
  max: {
    providerId: "claude",
    displayName: "Claude",
    status: "available",
    planLabel: "Max 20x",
    windows: [
      quotaWindow("five_hour", "Session", 96, 2.6 * hour, 18000, {
        runsOut: 0.15 * hour,
      }),
      quotaWindow("weekly", "Weekly", 72, 31 * hour, 604800),
    ],
    balances: [
      {
        id: "extra",
        label: "额外用量",
        used: 18.4,
        limit: 50,
        unit: "usd",
        tone: "ok",
      },
    ],
  },
  codex: {
    providerId: "codex",
    displayName: "Codex",
    status: "available",
    planLabel: "Pro",
    balances: [
      {
        id: "credits",
        label: "Credits",
        remaining: 38640,
        unit: "credits",
        tone: "ok",
      },
    ],
    windows: [
      quotaWindow("five_hour", "Session", 34, 1.9 * hour, 18000),
      quotaWindow("weekly", "Weekly", 58, 52 * hour, 604800),
    ],
  },
  expired: {
    providerId: "codex",
    displayName: "Codex",
    status: "error",
    planLabel: null,
    windows: [],
    error: "登录已过期",
  },
  absent: {
    providerId: "claude",
    displayName: "Claude",
    status: "unavailable",
    planLabel: null,
    windows: [],
  },
};
const quotas = {
  mini: [plans.team, plans.codex],
  linux: [plans.absent, plans.codex],
  studio: [plans.max],
  srv_office: [plans.team, plans.expired],
  laptop: [plans.team, plans.codex],
};
const quotaCase = new URLSearchParams(globalThis.location?.search).get("quota");
const metered = quotaCase !== "0";
const renameCase = new URLSearchParams(globalThis.location?.search).get(
  "rename",
);
let retryMini = renameCase === "retry";
const stale = {
  ...plans.codex,
  planLabel: "旧周期",
  balances: [],
  windows: [quotaWindow("stale", "Session", 1, -hour, 18000)],
};
const empty = {
  ...plans.team,
  planLabel: "已用尽套餐",
  windows: [quotaWindow("full", "Weekly", 100, hour, 604800)],
};
const mix = {
  ...plans.codex,
  planLabel: "10",
  balances: [],
  windows: [
    quotaWindow("10", "10", 90, 0.5 * hour, undefined),
    quotaWindow("week", "Weekly", 20, 25 * hour, 604800),
  ],
};
const credit = {
  ...plans.codex,
  planLabel: "按次付费",
  windows: [],
  balances: [
    {
      id: "calls",
      label: "可用次数",
      remaining: 30,
      limit: 80,
      unit: "requests",
      resetsAt: at(4 * hour),
    },
  ],
};
function samplePlans(id) {
  if (quotaCase === "hosts") {
    if (id === "mini")
      return [
        {
          ...plans.codex,
          displayName: "Codex (pilot@example.org)",
          planLabel: "pro",
        },
        plans.team,
      ];
    if (id === "linux")
      return [
        {
          ...plans.codex,
          displayName: "Codex (preview.studio@example.org)",
          planLabel: "self_serve_business_preview_lite",
          balances: [],
          windows: [quotaWindow("weekly", "Weekly", 6, 165 * hour, 604800)],
        },
        {
          ...plans.max,
          windows: [quotaWindow("five_hour", "Session", 3, 25 * 60000, 18000)],
        },
      ];
    if (id === "studio")
      return [
        {
          ...plans.team,
          displayName: "Claude (product.design.review@example.org)",
          planLabel: "custom_team_subscription_for_preview",
        },
      ];
    return id === "srv_office" ? [plans.expired] : [];
  }
  if (quotaCase === "mixed")
    return id === "mini"
      ? [plans.expired, stale, empty, mix, credit, plans.team, plans.codex]
      : [];
  if (quotaCase === "weekly" || quotaCase === "extra")
    return id === "mini"
      ? [
          {
            ...plans.codex,
            windows: [
              quotaWindow(
                "weekly",
                "Weekly",
                quotaCase === "weekly" ? 90 : 100,
                52 * hour,
                604800,
              ),
            ],
          },
        ]
      : [];
  // Most Codex plans never buy credits: the pool reads 0 beside a full week.
  if (quotaCase === "unbought")
    return id === "mini"
      ? [
          {
            ...plans.codex,
            balances: [{ ...plans.codex.balances[0], remaining: 0 }],
            windows: [quotaWindow("weekly", "Weekly", 0, 167 * hour, 604800)],
          },
        ]
      : [];
  if (quotaCase === "expired")
    return id === "mini" ? [plans.expired, stale, empty] : [];
  if (quotaCase === "balance")
    return id === "mini" ? [plans.expired, credit] : [];
  return quotas[id] ?? [];
}

// Two Codex seats have the same plan and weekly reset. The work seat is
// also signed in on the mini. Other sessions have no matching login.
function sampleSeats(hostId, { agentId, forceRefresh } = {}) {
  const seat = (id, label, used) => ({
    id: "codex:" + id + ".demo",
    sourceId: "codex",
    sourceLabel: "Codex",
    account: { label },
    fetchedAt: new Date().toISOString(),
    report: {
      status: "available",
      planLabel: "Business",
      windows: [quotaWindow("weekly", "Weekly", used, 52 * hour, 604800)],
    },
  });
  const work = seat("work", "工作账号", forceRefresh ? 91 : 90);
  const personal = seat("personal", "个人账号", 10);
  if (hostId === "mini" && !agentId) return [work];
  if (hostId !== "laptop") return [];
  if (!agentId) return [work, personal];
  if (agentId === "small-2") return [work];
  if (agentId === "small-0") return [personal];
  return [];
}

// Keep demo mutations in memory and match the host as well as the session ID.
export function getPaseoClient(hostId) {
  const snapshot = async () => ({
    entries: [
      {
        provider: "codex",
        label: "Codex",
        status: "ready",
        defaultModeId: "auto-review",
        modes: [
          { id: "auto", label: "Default Permissions" },
          { id: "auto-review", label: "Auto-review" },
          {
            id: "full-access",
            label: "Full Access",
            colorTier: "dangerous",
            isUnattended: true,
          },
        ],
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
        modes: [
          { id: "default", label: "Always Ask" },
          { id: "bypassPermissions", label: "Bypass", isUnattended: true },
        ],
        models: [{ id: "standard", label: "标准模型" }],
      },
    ],
  });
  return {
    observeEvents(events) {
      return {
        subscribe(observer) {
          const listener = { hostId, events, observer };
          eventObservers.add(listener);
          observer.snapshot({});
          return () => eventObservers.delete(listener);
        },
        async release() {},
      };
    },
    terminals: {
      async list() {
        if (children === "unknown") throw Error("offline");
        return { entries: children === "terminal" ? [{}] : [] };
      },
    },
    projects: {
      async rename(id, customName) {
        if (renameCase === "denied") throw Error("没有项目改名权限");
        if (retryMini && hostId === "mini") {
          retryMini = false;
          throw Error("主机临时断开");
        }
        if (
          !ws.some(
            (item) => item.project?.hostId === hostId && item.project.id === id,
          )
        )
          throw Error("项目不存在");
        ws = ws.map((item) =>
          item.project?.hostId === hostId && item.project.id === id
            ? { ...item, projectDisplayName: customName }
            : item,
        );
        emit();
        return { customName };
      },
    },
    usage:
      quotaCase === "seats"
        ? {
            async list(options) {
              return { reports: sampleSeats(hostId, options) };
            },
          }
        : undefined,
    providers: {
      snapshot,
      waitForReady: snapshot,
      async listUsage() {
        if (!metered) throw Error("unsupported");
        return {
          fetchedAt: new Date().toISOString(),
          providers: samplePlans(hostId).map((plan) => ({
            ...plan,
            fetchedAt: new Date().toISOString(),
          })),
        };
      },
    },
    workspaces: {
      // The host's active workspaces, kept live like Paseo's directory
      // subscription: a fresh snapshot after every change.
      async list() {
        const page = () => ({
          entries: ws
            .filter((item) => item.ref.hostId === hostId)
            .map((item) => ({ id: item.ref.id, archivedAt: null })),
          pageInfo: { nextCursor: null },
        });
        return {
          ...page(),
          subscription: {
            subscribe(observer) {
              return subscribe(() => observer.snapshot(page()));
            },
            async release() {},
          },
        };
      },
      // Adds the workspace to the in-memory list, the way a host reports one
      // it has just made. A repeated request key returns the same workspace.
      async create({ idempotencyKey, title, source }) {
        if (
          !hosts.some(
            (host) => host.serverId === hostId && host.status === "online",
          )
        )
          throw Error("目标主机不可用");
        const id = "made-" + idempotencyKey;
        if (ws.some((item) => item.ref.hostId === hostId && item.ref.id === id))
          return { id };
        if (source.kind === "managed_directory") {
          // One host in the fixture still runs an older Paseo.
          if (hostId === "linux")
            throw Error("Update the host to use projectless workspaces.");
          ws = [
            ...ws,
            {
              ...ws[0],
              ref: ref("workspace", hostId, id),
              project: null,
              projectDisplayName: null,
              projectRootPath: null,
              projectKind: null,
              title,
              name: title,
              labels: [],
              directory: "/Users/demo/.paseo/workspaces/" + id,
              branch: null,
              pinnedAt: null,
              kind: "directory",
            },
          ];
          emit();
          return { id };
        }
        const sibling = ws.find(
          (item) =>
            item.project?.hostId === hostId &&
            item.project?.id === source.projectId,
        );
        if (!sibling) throw Error("项目不存在");
        if (source.kind === "worktree" && sibling.projectKind !== "git")
          throw Error("该项目不能创建工作树");
        const worktree = source.kind === "worktree";
        // A host takes a moment to report the new workspace.
        setTimeout(() => {
          ws = [
            ...ws,
            {
              ...sibling,
              ref: ref("workspace", hostId, id),
              title,
              name: title,
              directory: worktree
                ? sibling.projectRootPath +
                  "/.paseo/worktrees/" +
                  source.branchName.replace(/\//g, "-")
                : source.path,
              branch: worktree ? source.branchName : sibling.branch,
              pinnedAt: null,
              kind: worktree ? "worktree" : "local_checkout",
            },
          ];
          emit();
        }, 300);
        return { id };
      },
      ref(id) {
        const workspace = ws.find(
          (item) => item.ref.hostId === hostId && item.ref.id === id,
        );
        return {
          refresh: async () => ({
            workspaceDirectory: workspace?.directory,
            projectDisplayName: ws.find(
              (item) => item.ref.hostId === hostId && item.ref.id === id,
            )?.projectDisplayName,
          }),
          async archive() {
            if (
              !workspace ||
              !hosts.some(
                (host) => host.serverId === hostId && host.status === "online",
              )
            )
              return { archivedAt: null, error: "目标主机或工作区不可用" };
            if (workspace.project === null)
              return {
                archivedAt: null,
                error: null,
                warnings: [
                  {
                    code: "agents.running",
                    params: { count: 1 },
                    message: "1 agent is running.",
                  },
                  {
                    code: "directory.not_empty",
                    params: { entries: 3 },
                    message: "Non-empty directory.",
                  },
                ],
              };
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
                  currentModeId: config.modeId,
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
      async list(options) {
        const snapshot = () => ({
          entries: agents
            .filter((agent) => agent.ref.hostId === hostId)
            .map((agent) => ({
              agent: {
                ...turnSnapshot(agent, !options?.subscribe),
                id: agent.ref.id,
              },
            })),
          pageInfo: { nextCursor: null },
        });
        return {
          ...snapshot(),
          subscription: {
            subscribe(observer) {
              const sync = () => observer.snapshot(snapshot());
              sync();
              if (docking || services) {
                const entry = { hostId, observer };
                directories.add(entry);
                return () => directories.delete(entry);
              }
              return subscribe(sync);
            },
            async release() {},
          },
        };
      },
      ref(id) {
        const key = ref("agent", hostId, id).key;
        return {
          async update({ title }) {
            if (renameCase === "denied") throw Error("没有会话改名权限");
            if (!agents.some((item) => item.ref.key === key))
              throw Error("会话不存在");
            agents = agents.map((item) =>
              item.ref.key === key ? { ...item, title } : item,
            );
            emit();
          },
          backgroundWork: {
            async list() {
              return sampleJobs.get(key) ?? [];
            },
            subscribe(next, { onError }) {
              const listener = { key, next };
              jobListeners.add(listener);
              if (readFails && hostId === "laptop") {
                readFails = false;
                onError(Error("sample read failed"));
              } else next(sampleJobs.get(key) ?? []);
              return () => jobListeners.delete(listener);
            },
          },
          async setMetadata(patch) {
            if (saveFails) {
              saveFails = false;
              throw Error("sample write failed");
            }
            const index = agents.findIndex((a) => a.ref.key === key);
            const metadata = { ...agents[index].metadata, ...patch };
            for (const field in metadata)
              if (metadata[field] === null) delete metadata[field];
            updateDock(index, { metadata });
          },
          timeline: {
            subscribe(next) {
              const entry = { hostId, id, next };
              timelines.add(entry);
              return Object.assign(() => timelines.delete(entry), {
                ready: Promise.resolve(),
              });
            },
          },
          async refresh() {
            const agent = agents.find(
              (item) => item.ref.hostId === hostId && item.ref.id === id,
            );
            if (!agent) return null;
            return {
              agent: {
                ...turnSnapshot(agent, true),
                id,
                workspaceId: agent.workspace.id,
                pendingPermissions:
                  questions === "gap" && step === 1 && agent === agents[2]
                    ? [sampleQuestion("missing")]
                    : agent.pendingPermissions,
              },
            };
          },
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

// Fictional totals only. Never query a GitHub account from the offline UI.
let attempts = 0;
const flightSample = (days, mode) => {
  const [commits, opened, merged, issues] =
    mode === "zero"
      ? [0, 0, 0, 0]
      : mode === "large"
        ? [123456, 16293, 14750, 5962]
        : { 7: [38, 12, 9, 6], 30: [146, 48, 42, 27], 90: [395, 117, 108, 79] }[
            days
          ];
  return { commits, opened, merged, issues };
};
let timingAttempts = 0;
const sampleTimings = async ({ days }) => {
  const mode = new URLSearchParams(location.search).get("outcomes");
  if (mode === "slowtime")
    await new Promise((done) => setTimeout(done, days === "7" ? 700 : 50));
  if (mode === "notime" && !timingAttempts++) return null;
  const { merged } = flightSample(days, mode);
  const underHour = Math.round(merged * 0.58),
    longer = Math.round(merged * 0.12);
  return {
    medianSeconds: { 7: 2340, 30: 2760, 90: 3240 }[days],
    underHour,
    longer,
    oneTo24Hours: merged - underHour - longer,
  };
};
const sampleOutcomes = async ({ days }) => {
  const mode = new URLSearchParams(location.search).get("outcomes");
  if (mode === "retry" && !attempts++) return { status: "failed" };
  if (["missing", "failed", "login"].includes(mode)) return { status: mode };
  if (mode === "slow")
    await new Promise((done) => setTimeout(done, days === "7" ? 500 : 50));
  const { commits, opened, merged, issues } = flightSample(days, mode);
  const shape = {
    7: [1, 0, 2, 1, 2, 0, 3],
    30: [5, 10, 8, 3, 7, 9],
    90: [5, 9, 23, 11, 4, 10, 18, 13, 15],
  }[days];
  const sum = shape.reduce((a, b) => a + b, 0);
  const trend = shape.map((n) => Math.floor((n * merged) / sum));
  trend[trend.length - 1] += merged - trend.reduce((a, b) => a + b, 0);
  const accepted = Math.max(0, merged - 1);
  const open = merged ? { 7: 3, 30: 4, 90: 5 }[days] : 0;
  const activity = (total, fraction) => {
    const visible = Math.round(total * fraction);
    return {
      total,
      breakdown:
        mode === "unsplit"
          ? null
          : { public: visible, private: total - visible },
    };
  };
  return {
    status: "ready",
    login: "orbit-pilot",
    asOf: Date.parse("2026-04-20T10:00:00Z"),
    commits: mode === "partial" ? null : activity(commits, 0.32),
    opened: activity(opened, 0.25),
    merged: activity(merged, 0.25),
    issues: activity(issues, 0),
    flow: {
      previous:
        mode === "noflow" ? null : merged ? { 7: 6, 30: 47, 90: 87 }[days] : 0,
      trend: mode === "noflow" ? null : trend,
      cohort:
        mode === "noflow"
          ? null
          : { merged: accepted, open, closed: opened - accepted - open },
      waiting:
        mode === "noflow"
          ? null
          : mode === "large"
            ? { recent: 102, week: 400, older: 532 }
            : merged
              ? { recent: 3, week: 2, older: 2 }
              : { recent: 0, week: 0, older: 0 },
    },
  };
};
export function useRpc(contract) {
  if (contract.name === "github.timings") return sampleTimings;
  if (contract.name !== "github.outcomes") throw Error("unknown preview RPC");
  return sampleOutcomes;
}
