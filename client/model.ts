import type {
  PluginWorkspaceSnapshot,
  PluginAgentSnapshot,
} from "@getpaseo/plugin";
import type { PluginHostSummary } from "@getpaseo/plugin/client";
import { z } from "zod";
import { predates, type Activity } from "./activity";
import { serviceLabel } from "../shared/services";
import {
  machineIconNames,
  toneNames,
  type MachineIcon,
  type ZoneTone,
} from "./zones";

export const states = {
  input: "待回答",
  permission: "待授权",
  error: "异常",
  running: "执行中",
  finished: "本轮结束",
  idle: "空闲",
  closed: "已休眠",
};
export type State = keyof typeof states;
export const fields = {
  product: ["主机数", "工作区数", "会话数", "待处理", "执行中"],
  host: ["工作区数", "会话数", "待处理", "执行中", "主机 ID"],
  folder: [
    "分支",
    "标签",
    "置顶",
    "状态",
    "会话数",
    "最近提问",
    "原项目",
    "工作区 ID",
  ],
  agent: [
    "状态",
    "提供方",
    "模型",
    "活动时间",
    "工作区",
    "分支",
    "始终显示主机",
    "创建时间",
    "会话 ID",
    "模式",
    "子会话",
    "后台作业",
    "目录",
  ],
};
export const levels = {
  product: "项目",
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
// Sessions keep a fixed order: newest first, or wherever they were dragged.
// Status and activity never move them, so a row stays where the eye left it.
export const sessionSorts = ["创建时间", "名称", "名称倒序", "自定义"] as const;
export const appearances = {
  auto: "跟随 Paseo",
  light: "浅色",
  dark: "深色",
};
export type Appearance = keyof typeof appearances;
const names = z.array(z.string());
const order = z.enum(sorts);
const layout = z.object({
  appearance: z
    .enum(Object.keys(appearances) as [Appearance, ...Appearance[]])
    .catch("auto"),
  // Paseo identities are stable across connection and label changes.
  // No host chosen means every host is in view.
  hostScopes: z.array(z.string()).catch([]),
  hostProfiles: z
    .record(
      z.string(),
      z.object({
        alias: z.string().default(""),
        note: z.string().default(""),
        pinned: z.boolean().default(false),
        // Left out until the user picks one, so both follow the defaults.
        color: z
          .enum(toneNames as [ZoneTone, ...ZoneTone[]])
          .optional()
          .catch(undefined),
        glyph: z
          .enum(machineIconNames as [MachineIcon, ...MachineIcon[]])
          .optional()
          .catch(undefined),
      }),
    )
    .default({}),
  workspaceView: z.enum(["auto", "flat"]).default("auto"),
  // The sidebar's outer level: hosts with the projects they carry, or
  // projects with their hosts inside. A single host needs no zone.
  groupBy: z.enum(["project", "host"]).catch("host"),
  // These preferences follow the visible project group, across hosts.
  projectVisibility: z.record(z.string(), z.boolean()).default({}),
  hideEmptyProjects: z.boolean().default(false),
  projectCreators: z.record(z.string(), z.string()).default({}),
  collections: z.record(z.string(), z.string()).default({}),
  mapping: z.record(z.string(), z.string()).default({}),
  sort: z
    .object({
      product: order,
      host: order,
      folder: order,
      // Earlier versions defaulted to the activity-driven order.
      agent: z.enum(sessionSorts).catch("创建时间"),
    })
    .default({
      product: "名称",
      host: "名称",
      folder: "名称",
      agent: "创建时间",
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
  fold: z.record(z.string(), z.boolean()).default({}),
});
// Earlier versions kept a single host, or none for all of them. Read it as a
// one-host list and drop it, so every saved scope has the same shape.
function savedScopes(values: Record<string, unknown>) {
  const list = Array.isArray(values.hostScopes)
    ? values.hostScopes
    : typeof values.hostScope === "string"
      ? [values.hostScope]
      : [];
  return [
    ...new Set(
      list.filter((id): id is string => typeof id === "string" && !!id),
    ),
  ];
}
export const schema = z.preprocess(
  (values) =>
    values && typeof values === "object" && !Array.isArray(values)
      ? {
          ...(values as Record<string, unknown>),
          hostScopes: savedScopes(values as Record<string, unknown>),
        }
      : values,
  layout,
);
export type Config = z.infer<typeof layout>;
export type W = Pick<
  PluginWorkspaceSnapshot,
  | "ref"
  | "directory"
  | "title"
  | "name"
  | "labels"
  | "branch"
  | "pinnedAt"
  | "lastPromptAt"
  | "indicatorLabel"
  | "background"
> & {
  // Null, with its name and path, for a workspace that has no project.
  // Undefined while the host has yet to report the workspace.
  project?: PluginWorkspaceSnapshot["project"] | null;
  projectDisplayName: string | null;
  projectRootPath: string | null;
  kind?: PluginWorkspaceSnapshot["kind"];
  projectKind?: PluginWorkspaceSnapshot["projectKind"];
  status?: PluginWorkspaceSnapshot["status"];
  indicator?: PluginWorkspaceSnapshot["indicator"];
  pending?: boolean;
};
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
  | "createdAt"
  | "updatedAt"
  | "lastActivityAt"
  | "parentAgentId"
  | "background"
  | "currentModeId"
  | "backgroundWork"
  | "cwd"
> & {
  parentAgent?: PluginAgentSnapshot["parentAgent"];
  activity?: Activity;
  childWorking?: boolean;
};
export type Host = PluginHostSummary;
export function hostLabel(hosts: readonly Host[], id: string) {
  const host = hosts.find((item) => item.serverId === id);
  if (!host) return id;
  const others = hosts.filter(
    (item) => item.label === host.label && item.serverId !== id,
  );
  if (!others.length) return host.label;
  let length = 6;
  while (
    length < id.length &&
    others.some((item) => item.serverId.slice(-length) === id.slice(-length))
  )
    length++;
  return host.label + " · " + id.slice(-length);
}

// The compact list and the live directory travel independently. A newer
// turn can already be running while the list still shows a sleeping agent.
function currentState(agent: A) {
  const live = agent.activity;
  return live?.status && !predates(live.updatedAt, agent.updatedAt)
    ? live
    : agent;
}

// A known service can explain a running workspace on older hosts. Never
// apply a previous idle turn's inventory to a newer compact snapshot.
export function backgroundJobs(agent: A) {
  return currentState(agent) === agent.activity
    ? agent.activity?.jobs
    : undefined;
}

export function serviceStatus(agent: A) {
  return serviceLabel(backgroundJobs(agent));
}

// The session's own turn is in progress. Shells it left behind and running
// subagents also count as work, but not as a turn that ought to be moving.
export function turnActive(agent: A) {
  const { status } = currentState(agent);
  return (
    (status === "running" || status === "initializing") &&
    !agent.childWorking &&
    !agent.activity?.childWorking
  );
}

// Reading a notification clears attentionReason, but neither answers an
// outstanding question nor undoes an already finished turn.
export function classify(agent: A): State {
  const { activity } = agent;
  const current = currentState(agent);
  const { status, attentionReason, requiresAttention } = current;
  // Paseo clears live prompts and work when it releases a runtime. An
  // outstanding error can survive the release in the persisted record.
  if (status === "closed")
    return attentionReason === "error" && requiresAttention
      ? "error"
      : "closed";
  if (activity?.request === "question") return "input";
  if (activity?.request || attentionReason === "permission")
    return "permission";
  if (status === "error" || (attentionReason === "error" && requiresAttention))
    return "error";
  if (
    status === "running" ||
    status === "initializing" ||
    agent.childWorking ||
    activity?.childWorking ||
    (activity && (!activity.status || current === activity)
      ? activity.working
      : agent.backgroundWork?.count > 0)
  )
    return "running";
  return attentionReason === "finished" ||
    (status === "idle" && activity?.hasPrompt)
    ? "finished"
    : "idle";
}

// A finished turn can remain unread after its runtime goes to sleep. Use
// Paseo's read state, so opening it on another device clears the same flag.
export function unreadDock(agent: A) {
  const current = currentState(agent);
  if (!current.requiresAttention || current.attentionReason !== "finished")
    return false;
  const state = classify(agent);
  return state === "finished" || state === "closed";
}

export function unreadDocks(root: NodeRow) {
  let latest: NodeRow | undefined;
  let newest = -1;
  let count = 0;
  for (const node of tasks(root)) {
    if (!node.a || !unreadDock(node.a)) continue;
    count++;
    const current = currentState(node.a);
    const stamp =
      current === node.a.activity ? current.attentionTimestamp : null;
    const time = Date.parse(stamp || "") || node.time;
    if (time > newest) {
      newest = time;
      latest = node;
    }
  }
  return { count, latest };
}

type WorkspaceSignal = "needs_input" | "running" | "done";
// A workspace can also be running a terminal. Use discrepancies to check
// individual sessions, never to assign its state to an arbitrary sibling.
export function activityGaps(
  ws: W[],
  agents: A[],
): [string, string, string, WorkspaceSignal][] {
  const signals = new Map<string, WorkspaceSignal>();
  for (const w of ws) {
    if (w.background) continue;
    if (w.status === "needs_input" || w.indicator === "needs_input")
      signals.set(w.ref.key, "needs_input");
    else if (w.status === "running" || w.indicator === "running")
      signals.set(w.ref.key, "running");
    else if (w.status === "done") signals.set(w.ref.key, "done");
  }
  const candidates: A[] = [];
  for (const a of agents) {
    const key = a.workspace.key;
    const signal = signals.get(key);
    if (!signal || a.background || a.workspace.hostId !== a.ref.hostId)
      continue;
    const { status } = currentState(a);
    if (signal === "done") {
      // Losing the final notification must not leave a recovered turn busy.
      if (status === "running" || status === "initializing") candidates.push(a);
    } else if (signal === "needs_input") {
      if (status === "closed") continue;
      if (a.activity?.request) signals.delete(key);
      else candidates.push(a);
    } else if (classify(a) === "running" || a.activity?.request) {
      signals.delete(key);
    } else {
      // A sleeping session may have resumed since the last compact snapshot.
      candidates.push(a);
    }
  }
  // A different signal for the same IDs warrants a fresh read.
  return candidates
    .filter((a) => signals.has(a.workspace.key))
    .map((a) => [
      a.ref.hostId,
      a.ref.id,
      a.workspace.id,
      signals.get(a.workspace.key)!,
    ]);
}

// A provider child started before we subscribed has no replayed start event.
// Only an unambiguous workspace can stand in for that missing parent link.
export function loneIdleParents(ws: W[], agents: A[]) {
  const running = new Map(
    ws
      .filter((w) => !w.background && w.status === "running")
      .map((w) => [w.ref.key, w]),
  );
  const parents = new Map<string, W>();
  if (!running.size) return parents;
  const candidates = new Map<string, A | null>();
  for (const a of agents) {
    const key = a.workspace.key;
    if (
      !running.has(key) ||
      a.background ||
      currentState(a).status === "closed" ||
      a.ref.hostId !== a.workspace.hostId
    )
      continue;
    candidates.set(key, candidates.has(key) ? null : a);
  }
  for (const [key, workspace] of running) {
    const a = candidates.get(key);
    if (
      a &&
      currentState(a).status === "idle" &&
      classify(a) === "finished" &&
      !backgroundJobs(a)?.some((job) => job.service)
    )
      parents.set(a.ref.key, workspace);
  }
  return parents;
}

// A workspace name can be a prompt. Never promote it to a project name.
export function projectName(w: W) {
  return (
    w.projectDisplayName?.trim() || (w.project === null ? "无项目" : "未分组")
  );
}
export function product(w: W, c: Config) {
  return c.mapping[w.ref.key]?.trim() || projectName(w);
}
export const title = (a: A) => a.title?.trim() || a.ref.id;
// A workspace title can legitimately equal a session, project or branch.
// Keep the host's title stable as sessions and branches change.
export const folderTitle = (workspace: W) =>
  workspace.title?.trim() || workspace.name?.trim() || workspace.directory;
export type NodeRow = {
  key: string;
  name: string;
  level: Level;
  children: NodeRow[];
  counts: Record<State, number>;
  total: number;
  time: number;
  created?: number;
  need: number;
  folders?: W[];
  collection?: string;
  w?: W;
  a?: A;
  h?: Host;
};
// Stages partition the active directory. Keep the fine-grained state on
// each row so a sleeping or blank session never looks like a successful turn.
export function stageCounts({
  total,
  need,
  counts,
}: Pick<NodeRow, "total" | "need" | "counts">) {
  return {
    all: total,
    running: counts.running,
    need,
    finished: counts.finished + counts.closed + counts.idle,
  };
}

export function settledDetail({ counts }: Pick<NodeRow, "counts">) {
  return (["finished", "closed", "idle"] as const)
    .filter((state) => counts[state] > 0)
    .map((state) => states[state] + " " + counts[state])
    .join("  ·  ");
}

export function shortWorkspaceId(id: string) {
  return id.length > 10 ? id.slice(-6) : id;
}

// Keep the actual workspace even when several workspaces share a collection.
export function sessionLocation(session: NodeRow, config: Config) {
  const workspace = session.w!;
  return {
    group: product(workspace, config),
    project: workspace.projectDisplayName?.trim() || "",
    workspace: folderTitle(workspace),
    directory: workspace.directory,
    branch: workspace.branch,
  };
}

function row(key: string, name: string, level: Level): NodeRow {
  return {
    key,
    name,
    level,
    children: [],
    counts: {
      input: 0,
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
const stateKeys = Object.keys(states) as State[];
function addCounts(parent: NodeRow, child: NodeRow) {
  for (const state of stateKeys) parent.counts[state] += child.counts[state];
  parent.total += child.total;
  parent.time = Math.max(parent.time, child.time);
  parent.need += child.need;
}
export function branchRow(
  key: string,
  name: string,
  level: Level,
  children: NodeRow[],
) {
  const branch = row(key, name, level);
  branch.children = children;
  for (const item of children) addCounts(branch, item);
  return branch;
}
function summarize(r: NodeRow, c: Config) {
  for (const child of r.children) {
    summarize(child, c);
    addCounts(r, child);
  }
  sortChildren(r, c);
}

export function projectVisible(project: NodeRow, config: Config) {
  return (
    config.projectVisibility[project.key] ??
    (!config.hideEmptyProjects || project.total > 0)
  );
}

// Project settings need the complete tree even when the user hides every project.
// Reuse the ordered branches and recalculate only the visible root's totals.
export function visibleRoot(root: NodeRow, config: Config) {
  const projects = root.children.filter((project) =>
    projectVisible(project, config),
  );
  if (projects.length === root.children.length) return root;
  const result = row(root.key, root.name, root.level);
  result.children = projects;
  for (const project of projects) addCounts(result, project);
  return result;
}

// Keep natural numeric ordering without setting up a collator per comparison.
export const compareNames =
  typeof Intl.Collator === "function"
    ? new Intl.Collator("zh-CN", { numeric: true }).compare
    : (a: string, b: string) => a.localeCompare(b, "zh-CN", { numeric: true });

export function attentionFirst(a: NodeRow, b: NodeRow) {
  return (
    b.need - a.need || b.counts.running - a.counts.running || b.time - a.time
  );
}

export function sortChildren(r: NodeRow, c: Config) {
  const arr = r.children;
  if (arr.length < 2) return;
  const level = arr[0].level;
  const sort: string = c.sort[level];
  const rank =
    sort === "自定义" && c.manual[r.key]
      ? new Map(c.manual[r.key].map((key, i) => [key, i]))
      : undefined;
  // A session created after the last drag has no place yet. It starts at the
  // top, where new sessions appear in the creation-time order.
  const unplaced = level === "agent" ? -1 : Infinity;
  function compare(a: NodeRow, b: NodeRow) {
    switch (sort) {
      case "自定义": {
        const order =
          (rank?.get(a.key) ?? unplaced) - (rank?.get(b.key) ?? unplaced);
        return order || (b.created ?? 0) - (a.created ?? 0);
      }
      case "创建时间":
        return (b.created ?? 0) - (a.created ?? 0);
      case "待处理优先":
        return attentionFirst(a, b);
      case "最近活动":
        return b.time - a.time;
      case "会话数":
        return b.total - a.total;
      default:
        return 0;
    }
  }
  const direction = sort === "名称倒序" ? -1 : 1;
  arr.sort(
    (a, b) =>
      compare(a, b) ||
      direction * compareNames(a.name, b.name) ||
      a.key.localeCompare(b.key),
  );
}

// Paseo-delegated sessions have ordinary directory entries, unlike provider
// subagents. Follow their explicit links before hiding background helpers.
export function visibleSessions(
  agents: readonly A[],
  online?: ReadonlyMap<string, Host>,
) {
  const byHost = new Map<string, Map<string, A>>();
  const visible: A[] = [];
  for (const a of agents) {
    const { hostId, id } = a.ref;
    if ((online && !online.has(hostId)) || hostId !== a.workspace.hostId)
      continue;
    let entries = byHost.get(hostId);
    if (!entries) {
      entries = new Map();
      byHost.set(hostId, entries);
    }
    if (entries.has(id)) continue;
    entries.set(id, a);
    if (!a.background) visible.push(a);
  }
  const parents = new Set<A>();
  for (const entries of byHost.values()) {
    for (let child of entries.values()) {
      if (
        !(child.parentAgent || child.parentAgentId) ||
        classify(child) !== "running"
      )
        continue;
      while (true) {
        const host = child.parentAgent?.hostId ?? child.ref.hostId;
        const id = child.parentAgent?.id ?? child.parentAgentId;
        if (!id) break;
        const parent = byHost.get(host)?.get(id);
        // A shared ancestor has already been followed. This also bounds cycles.
        if (
          !parent ||
          currentState(parent).status === "closed" ||
          parents.has(parent)
        )
          break;
        parents.add(parent);
        child = parent;
      }
    }
  }
  return visible.map((a) =>
    parents.has(a) ? { ...a, childWorking: true } : a,
  );
}

export function build(hosts: readonly Host[], ws: W[], agents: A[], c: Config) {
  const online = new Map(
    hosts
      .filter((host) => host.status === "online")
      .map((host) => [host.serverId, host]),
  );
  const root = row("root", "全部项目", "product");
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
  const grouped = new Map<string, A[]>();
  for (const a of visibleSessions(agents, online)) {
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
        pending: true,
        project: undefined,
        name: "待同步工作区",
        projectDisplayName: "",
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
  const seenFolders = new Set<string>();
  for (const w of [...ws, ...pending]) {
    const h = online.get(w.ref.hostId);
    if (!h || w.background || seenFolders.has(w.ref.key)) continue;
    seenFolders.add(w.ref.key);
    const p = product(w, c),
      collection = c.collections[w.ref.key];
    const list = grouped.get(w.ref.key) || [];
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
    if (collection) folder.collection = collection;
    if (!folder.folders) folder.folders = [];
    folder.folders.push(w);
    folder.w ??= w;
    folder.time = Math.max(folder.time, Date.parse(w.lastPromptAt || "") || 0);
    for (const a of list) {
      const item = add(folder, "a:" + a.ref.key, title(a), "agent");
      item.a = a;
      item.w = w;
      const st = classify(item.a);
      item.counts[st] = 1;
      item.total = 1;
      item.time = Date.parse(a.lastActivityAt) || 0;
      item.created = Date.parse(a.createdAt ?? "") || 0;
      item.need = +(st === "input" || st === "permission" || st === "error");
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
  const sessions: NodeRow[] = [];
  function collect(node: NodeRow) {
    if (node.a) sessions.push(node);
    else for (const child of node.children) collect(child);
  }
  collect(n);
  return sessions;
}
