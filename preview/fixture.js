import { useMemo, useSyncExternalStore } from "react";
import { createCollectionQuery } from "../node_modules/@getpaseo/plugin/dist/client/query.js";
let hosts = ["Mac mini", "构建机", "设计工作站", "归档机"].map((label, i) => ({
  serverId: ["mini", "linux", "studio", "archive"][i],
  label,
  status: i === 3 ? "offline" : "online",
}));
const products = [
  "Nebula",
  "Atlas",
  "Aurora",
  "星桥",
  "设计系统",
  "数据平台",
];
const titles = [
  "课程目录与检索",
  "移动端适配",
  "界面走查",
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
const ref = (kind, hostId, id) => ({
  kind,
  hostId,
  id,
  key: JSON.stringify([kind, hostId, id]),
});
const ws = [];
let agents = [];
for (let i = 0; i < 6; i++)
  for (let h = 0; h < 4; h++) {
    if (h === 2 && i % 2) continue;
    const hostId = hosts[h].serverId,
      projectDisplayName = products[i],
      name = ["应用", "服务", "设计", "备份"][h] + " · " + projectDisplayName,
      directory = "/Projects/" + projectDisplayName + "/" + h;
    const workspace = ref("workspace", hostId, "folder" + i);
    ws.push({
      ref: workspace,
      projectDisplayName,
      name,
      directory,
      projectRootPath: directory,
      labels: [i % 2 ? "体验" : "研发"],
      branch: h ? "develop" : "main",
      pinnedAt: i ? null : "2026-10-12",
      indicatorLabel: "样例",
    });
    for (let j = 0; j < 1 + ((i * 2 + h + 3) % 5); j++) {
      const k = (i * 3 + h * 2 + j) % 10;
      agents.push({
        ref: ref("agent", hostId, "session" + i + "-" + j),
        workspace,
        title: titles[(i + h * 4 + j) % titles.length],
        provider: j % 2 ? "Claude" : "Codex",
        model: j % 2 ? "Sonnet" : "GPT",
        status: k < 4 ? "running" : k === 8 ? "error" : "idle",
        attentionReason:
          k === 4 ? "permission" : k > 4 && k < 8 ? "finished" : null,
        requiresAttention: k >= 4 && k <= 7,
        backgroundWork: { count: 0 },
        parentAgentId: j === 3 ? "parent" : null,
        cwd: directory,
        lastActivityAt: "2026-12-14T0" + j + ":30:00Z",
      });
    }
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
export function change() {
  agents = agents.map((a, i) =>
    i
      ? a
      : {
          ...a,
          status: a.status === "running" ? "idle" : "running",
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
