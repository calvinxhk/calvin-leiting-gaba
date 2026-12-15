import { z } from "zod";
import type { HostUsage } from "./activity";
import { signal, lastActive } from "./radar-data";
import type { NodeRow } from "./model";
import { contextLoad } from "./usage";
import { issueUrl, repoName } from "./issues";

export const titleLimit = 180;
const source = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("manual") }),
  z.object({ kind: z.literal("session"), key: z.string().min(1) }),
  z.object({
    kind: z.literal("issue"),
    repo: z.string().refine((s) => !!repoName(s)),
    number: z.number().int().positive(),
  }),
]);
export const boardSchema = z.object({
  repo: z.string().default(""),
  projectRepos: z.record(z.string(), z.string()).default({}),
  active: z.string().default(""),
  items: z
    .array(
      z.object({
        id: z.string().min(1),
        title: z.string().min(1).max(titleLimit),
        source,
        done: z.boolean(),
        created: z.number().int().min(0).max(8640000000000000),
      }),
    )
    .default([]),
});
export type Board = z.infer<typeof boardSchema>;
export type Task = Board["items"][number];
export type TaskSource = Task["source"];
// A selected project uses its own explicit association. A disconnected
// project should never show suggestions from a different checkout.
export function linkedRepo(board: Board, project: string) {
  return repoName(project ? (board.projectRepos[project] ?? "") : board.repo);
}
export function connectRepo(board: Board, project: string, name: string) {
  const repo = repoName(name);
  if (!project) return { ...board, repo };
  const projectRepos = { ...board.projectRepos };
  if (repo) projectRepos[project] = repo;
  else delete projectRepos[project];
  return { ...board, projectRepos };
}
export function taskLabel(value: string) {
  return value.replace(/\s+/g, " ").trim().slice(0, titleLimit).trim();
}
export function sourceKey(source: TaskSource) {
  return source.kind === "issue"
    ? issueUrl(source)
    : source.kind === "session"
      ? source.key
      : "";
}
export function addItem(
  board: Board,
  title: string,
  source: TaskSource,
  now: number,
) {
  const clean = taskLabel(title);
  if (!clean) return board;
  const key = sourceKey(source);
  if (key && board.items.some((item) => sourceKey(item.source) === key))
    return board;
  let id = now.toString(36);
  while (board.items.some((item) => item.id === id)) id += "-";
  return {
    ...board,
    items: [
      { id, title: clean, source, created: now, done: false },
      ...board.items,
    ],
  };
}

// At most one open task can be the current one. Completing or removing it
// also clears the marker. Restoring it must not replace a newer choice.
export function updateItem(
  board: Board,
  id: string,
  patch: Pick<Partial<Task>, "title" | "done"> | null,
) {
  const items = patch
    ? board.items.map((item) => (item.id === id ? { ...item, ...patch } : item))
    : board.items.filter((item) => item.id !== id);
  return {
    ...board,
    items,
    active: board.active === id && (!patch || patch.done) ? "" : board.active,
  };
}

export const groups = ["等你处理", "上下文", "可回看"] as const;
export type Suggestion = {
  row: NodeRow;
  group: (typeof groups)[number];
  priority: number;
  reason: string;
  action: string;
};

// One suggested action per visible session. Finishing a turn never implies
// success, and reading a result alone doesn't put it in the waiting queue.
export function recommendations(
  sessions: NodeRow[],
  usage: ReadonlyMap<string, HostUsage>,
  now: number,
) {
  const result: Suggestion[] = [];
  for (const row of sessions) {
    const agent = row.a!;
    const kind = signal(row);
    const load = contextLoad(usage.get(agent.ref.hostId)?.get(agent.ref.id));
    const suggest = (priority: number, reason: string, action: string) =>
      result.push({
        row,
        group: groups[priority < 3 ? 0 : priority === 3 ? 1 : 2],
        priority,
        reason,
        action,
      });
    if (kind === "异常") suggest(0, kind, "检查报错和最后一步执行结果");
    else if (kind === "待确认") suggest(1, kind, "核对待授权的操作");
    else if (kind === "待回答") suggest(2, kind, "回答会话中的问题");
    else if (load !== undefined && load >= 0.8 && !row.counts.closed)
      suggest(
        3,
        "上下文 " + Math.round(load * 100) + "%",
        "继续前先整理关键结论和待办",
      );
    else if (kind === "本轮结束" && agent.requiresAttention)
      suggest(4, kind, "回看本轮输出，确认结果");
    else if (
      kind === "执行中" &&
      lastActive(row.time, now) !== "时间未知" &&
      now - row.time >= 3600000
    )
      suggest(5, "执行中", "上次活跃已超过一小时，查看进度");
    else if (kind === "本轮结束" && lastActive(row.time, now) === "1 小时内")
      suggest(6, kind, "回看最近的工作");
  }
  return result.sort(
    (a, b) =>
      a.priority - b.priority ||
      (a.row.need
        ? (a.row.time || Infinity) - (b.row.time || Infinity)
        : b.row.time - a.row.time) ||
      a.row.key.localeCompare(b.row.key),
  );
}
