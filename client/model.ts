import type {
  PluginWorkspaceSnapshot,
  PluginAgentSnapshot,
} from "@getpaseo/plugin";
import type { PluginHostSummary } from "@getpaseo/plugin/client";
import { z } from "zod";

export const states = {
  permission: "待授权",
  error: "异常",
  running: "执行中",
  finished: "本轮结束",
  idle: "空闲",
  closed: "已关闭",
};
export type State = keyof typeof states;
export const fields = {
  product: ["主机数", "工作区数", "会话数", "待处理", "执行中"],
  host: ["工作区数", "会话数", "待处理", "执行中", "主机 ID"],
  folder: [
    "路径",
    "分支",
    "标签",
    "置顶",
    "状态",
    "会话数",
    "最近提问",
    "原项目",
  ],
  agent: [
    "状态",
    "提供方",
    "模型",
    "活动时间",
    "会话 ID",
    "模式",
    "子会话",
    "后台作业",
    "目录",
  ],
};
export const levels = {
  product: "产品",
  host: "主机",
  folder: "工作区",
  agent: "会话",
};
export type Level = keyof typeof levels;
export const sorts = [
  "名称",
  "名称倒序",
  "最近活动",
  "待处理优先",
  "会话数",
  "自定义",
] as const;
const names = z.array(z.string());
const order = z.enum(sorts);
const filterSchema = z.object({
  q: z.string(),
  hosts: names,
  states: z.array(z.enum(Object.keys(states) as [State, ...State[]])),
  tag: z.string(),
  provider: z.string(),
  roots: z.boolean(),
  pinned: z.boolean(),
  background: z.boolean(),
});
export type Filter = z.infer<typeof filterSchema>;
export const blank: Filter = {
  q: "",
  hosts: [],
  states: [],
  tag: "",
  provider: "",
  roots: false,
  pinned: false,
  background: false,
};
export const schema = z.object({
  collections: z.record(z.string(), z.string()).default({}),
  mapping: z.record(z.string(), z.string()).default({}),
  sort: z
    .object({ product: order, host: order, folder: order, agent: order })
    .default({
      product: "名称",
      host: "名称",
      folder: "最近活动",
      agent: "待处理优先",
    }),
  manual: z.record(z.string(), names).default({}),
  rowFields: z.record(z.string(), names).default({}),
  fields: z
    .object({ product: names, host: names, folder: names, agent: names })
    .default({
      product: ["会话数", "待处理"],
      host: ["工作区数"],
      folder: ["分支", "标签", "会话数"],
      agent: ["状态", "提供方", "活动时间"],
    }),
  presets: z
    .array(z.object({ name: z.string(), filter: filterSchema }))
    .default([]),
  fold: z.record(z.string(), z.boolean()).default({}),
});
export type Config = z.infer<typeof schema>;
export type W = Pick<
  PluginWorkspaceSnapshot,
  | "ref"
  | "projectDisplayName"
  | "projectRootPath"
  | "directory"
  | "title"
  | "name"
  | "labels"
  | "branch"
  | "pinnedAt"
  | "lastPromptAt"
  | "indicatorLabel"
  | "background"
>;
export type A = Pick<
  PluginAgentSnapshot,
  | "ref"
  | "workspace"
  | "status"
  | "title"
  | "provider"
  | "model"
  | "attentionReason"
  | "requiresAttention"
  | "lastActivityAt"
  | "parentAgentId"
  | "background"
  | "currentModeId"
  | "backgroundWork"
  | "cwd"
>;
export type Host = PluginHostSummary;
export function classify(a: A): State {
  if (a.attentionReason === "permission" && a.requiresAttention)
    return "permission";
  if (
    a.status === "error" ||
    (a.attentionReason === "error" && a.requiresAttention)
  )
    return "error";
  if (a.status === "running" || a.status === "initializing") return "running";
  if (a.status === "closed") return "closed";
  return a.attentionReason === "finished" ? "finished" : "idle";
}
export function product(w: W, c: Config) {
  return (
    c.mapping[w.ref.key] ||
    w.projectDisplayName.trim() ||
    w.name ||
    "未命名产品"
  );
}
export const title = (a: A) => a.title?.trim() || a.ref.id;
export const folderTitle = (w: W) => w.title?.trim() || w.name || w.directory;
export type NodeRow = {
  key: string;
  name: string;
  level: Level;
  children: NodeRow[];
  counts: Record<State, number>;
  total: number;
  time: number;
  need: number;
  folders?: W[];
  w?: W;
  a?: A;
  h?: Host;
};
function row(key: string, name: string, level: Level): NodeRow {
  return {
    key,
    name,
    level,
    children: [],
    counts: {
      running: 0,
      error: 0,
      idle: 0,
      permission: 0,
      closed: 0,
      finished: 0,
    },
    total: 0,
    time: 0,
    need: 0,
  };
}
export const includes = (value: string, q: string) =>
  value.toLowerCase().includes(q.trim().toLowerCase());
function summarize(r: NodeRow, c: Config) {
  const arr = r.children;
  if (!arr.length) return;
  for (const child of arr) {
    summarize(child, c);
    for (const k of Object.keys(states) as State[])
      r.counts[k] += child.counts[k];
    r.total += child.total;
    r.time = Math.max(r.time, child.time);
    r.need += child.need;
  }
  const sort = c.sort[arr[0].level];
  const rank = new Map(c.manual[r.key]?.map((key, i) => [key, i]));
  arr.sort(
    (a, b) =>
      (sort === "名称倒序"
        ? b.name.localeCompare(a.name, "zh-CN", { numeric: true })
        : sort === "待处理优先"
          ? b.need - a.need ||
            b.counts.running - a.counts.running ||
            b.time - a.time
          : sort === "最近活动"
            ? b.time - a.time
            : sort === "会话数"
              ? b.total - a.total
              : sort === "自定义"
                ? (rank.get(a.key) ?? Infinity) - (rank.get(b.key) ?? Infinity)
                : 0) ||
      a.name.localeCompare(b.name, "zh-CN", { numeric: true }) ||
      a.key.localeCompare(b.key),
  );
}
export function build(
  hosts: readonly Host[],
  ws: W[],
  agents: A[],
  c: Config,
  f: Filter,
) {
  const online = new Map(
    hosts
      .filter(
        (h) =>
          h.status === "online" &&
          (!f.hosts.length || f.hosts.includes(h.serverId)),
      )
      .map((h) => [h.serverId, h]),
  );
  const root = row("root", "全部产品", "product");
  const nodes = new Map<string, NodeRow>();
  function add(parent: NodeRow, key: string, name: string, l: Level) {
    let n = nodes.get(key);
    if (!n) {
      n = row(key, name, l);
      nodes.set(key, n);
      parent.children.push(n);
    }
    return n;
  }
  const grouped = new Map<string, A[]>(),
    seen = new Set<string>();
  for (const a of agents) {
    if (
      !online.has(a.ref.hostId) ||
      a.ref.hostId !== a.workspace.hostId ||
      seen.has(a.ref.key) ||
      (!f.background && a.background) ||
      (f.roots && a.parentAgentId) ||
      (f.states.length && !f.states.includes(classify(a))) ||
      !includes(a.provider, f.provider)
    )
      continue;
    seen.add(a.ref.key);
    let list = grouped.get(a.workspace.key);
    if (!list) {
      list = [];
      grouped.set(a.workspace.key, list);
    }
    list.push(a);
  }
  const known = new Set(ws.map((w) => w.ref.key));
  // If a host supplies an agent before the workspace, keep the task visible.
  const pending: W[] = [];
  for (const [key, list] of grouped)
    if (!known.has(key)) {
      const a = list[0];
      pending.push({
        ref: a.workspace,
        name: "待同步工作区",
        projectDisplayName: "未关联产品",
        projectRootPath: "",
        title: null,
        branch: null,
        directory: a.cwd,
        labels: [],
        background: false,
        pinnedAt: null,
        lastPromptAt: null,
        indicatorLabel: null,
      });
    }
  for (const w of [...ws, ...pending]) {
    const h = online.get(w.ref.hostId);
    if (
      !h ||
      (!f.background && w.background) ||
      (f.pinned && !w.pinnedAt) ||
      (f.tag.trim() && !w.labels.some((s) => includes(s, f.tag)))
    )
      continue;
    const p = product(w, c),
      collection = c.collections[w.ref.key],
      match = includes(
        [
          p,
          collection,
          h.label,
          h.serverId,
          folderTitle(w),
          w.projectDisplayName,
          w.directory,
          w.branch,
          ...w.labels,
        ].join(" "),
        f.q,
      );
    const list = (grouped.get(w.ref.key) || []).filter(
      (a) =>
        match ||
        includes(
          [title(a), a.ref.id, a.provider, a.model, a.cwd].join(" "),
          f.q,
        ),
    );
    if (
      !list.length &&
      (!match || f.states.length || f.provider.trim() || f.roots)
    )
      continue;
    const pr = add(root, JSON.stringify([p]), p, "product");
    const host = add(pr, JSON.stringify([p, h.serverId]), h.label, "host");
    host.h = h;
    const folder = add(
      host,
      collection
        ? JSON.stringify(["collection", p, h.serverId, collection])
        : "w:" + w.ref.key,
      collection || folderTitle(w),
      "folder",
    );
    if (!folder.folders) folder.folders = [];
    folder.folders.push(w);
    folder.w ??= w;
    folder.time = Math.max(folder.time, Date.parse(w.lastPromptAt || "") || 0);
    for (const a of list) {
      const item = add(folder, "a:" + a.ref.key, title(a), "agent");
      item.a = a;
      item.folders = [w];
      const st = classify(a);
      item.counts[st] = 1;
      item.total = 1;
      item.time = Date.parse(a.lastActivityAt) || 0;
      item.need = +(st === "permission" || st === "error");
    }
  }
  summarize(root, c);
  return root;
}
export function move(c: Config, parent: NodeRow, n: NodeRow, delta: number) {
  const keys = parent.children.map((r) => r.key),
    i = keys.indexOf(n.key);
  if (i < 0 || !keys[i + delta]) return c;
  const previous = c.manual[parent.key] || [];
  const visible = new Set(keys);
  const existing = new Set(previous);
  const all = [...previous, ...keys.filter((k) => !existing.has(k))];
  const order = all.filter((k) => visible.has(k));
  const current = c.sort[n.level] === "自定义" ? order : keys;
  const index = current.indexOf(n.key);
  current.splice(index + delta, 0, ...current.splice(index, 1));
  let j = 0;
  return {
    ...c,
    sort: { ...c.sort, [n.level]: "自定义" as const },
    manual: {
      ...c.manual,
      [parent.key]: all.map((k) => (visible.has(k) ? current[j++] : k)),
    },
  };
}
export function tasks(n: NodeRow): NodeRow[] {
  return n.a ? [n] : n.children.flatMap(tasks);
}
