import type {
  AgentPermissionRequest,
  AgentPermissionResponse,
  AgentTimelineItem,
} from "@getpaseo/protocol/agent-types";
import type { AgentSnapshotPayload } from "@getpaseo/protocol/messages";

export interface Profile {
  id: string;
  title: string;
  target: string;
  password?: string;
  remember: boolean;
  /** Bound only after the host authenticates. Never silently accept a different host. */
  serverId?: string;
}
export type Stage = "running" | "attention" | "done";
export const labels = { all: "全部", running: "航行中", attention: "待应答", done: "已靠港" };
export interface Chat {
  id: string;
  name: string;
  project: string;
  workspaceId?: string;
  provider: string;
  model: string;
  updatedAt: string;
  status: AgentSnapshotPayload["status"];
  stage: Stage;
  pending: AgentPermissionRequest[];
  error?: string;
}
export interface Row {
  key: string;
  role: "user" | "assistant" | "note" | "error" | "tool";
  text: string;
  time: string;
  clipped?: boolean;
}
export interface Page {
  rows: Row[];
  before?: Cursor;
  after?: Cursor;
  reset?: boolean;
}
export interface Cursor {
  epoch: string;
  seq: number;
}
export type Direction = "tail" | "before" | "after";
export interface Workspace {
  id: string;
  name: string;
  cwd: string;
}
export interface Options {
  workspaces: Workspace[];
  providers: string[];
}
export interface Fuel {
  id: string;
  label: string;
  percent: number;
  reset?: string;
}
export type LinkState = "connecting" | "online" | "offline" | "denied";
export interface State {
  state: LinkState;
  error?: string;
  serverId?: string;
  version?: string;
  hostname?: string;
}
export interface Connection {
  start: (state: (s: State) => void, changed: () => void) => Promise<void>;
  close: () => void;
  resume: () => void;
  list: (cursor?: string) => Promise<{ items: Chat[]; next?: string }>;
  options: () => Promise<Options>;
  usage: () => Promise<Fuel[]>;
  create: (workspace: Workspace, provider: string, text: string, id: string) => Promise<Chat>;
  page: (agent: string, dir: Direction, cursor?: Cursor) => Promise<Page>;
  watch: (agent: string, changed: () => void) => () => void;
  send: (agent: string, text: string, messageId: string) => Promise<"queued" | "sent">;
  respond: (agent: string, request: string, response: AgentPermissionResponse) => Promise<void>;
  stop: (agent: string) => Promise<void>;
}

export const PAGE_SIZE = 24;
export const MAX_TEXT = 24000;
export const MAX_PAGE_TEXT = 112000;
export const MAX_INPUT = 16000;
export const uniqueId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, "0")).join("");
export const providerName = (name: string) =>
  ({ codex: "Codex", claude: "Claude Code", opencode: "OpenCode", copilot: "Copilot" })[name] ?? name;
export const basename = (s: string) => s.split(/[\\/]/).filter(Boolean).pop() || "未命名项目";
export const keyOf = (host: string, agent: string) => JSON.stringify([host, agent]);

export function toChat(a: AgentSnapshotPayload): Chat {
  const busy =
    a.status === "running" ||
    a.status === "initializing" ||
    !!a.activeTurn ||
    a.nextTurnPending ||
    (a.backgroundWork?.runningCount ?? 0) > 0;
  const needs =
    a.pendingPermissions.length > 0 ||
    a.status === "error" ||
    (a.requiresAttention && a.attentionReason === "permission");
  return {
    id: a.id,
    name: (a.title?.trim() || providerName(a.provider) + " 会话").slice(0, 240),
    project: basename(a.cwd).slice(0, 120),
    workspaceId: a.workspaceId,
    provider: a.provider,
    model: a.model ?? "",
    updatedAt: a.updatedAt,
    status: a.status,
    stage: needs ? "attention" : busy ? "running" : "done",
    pending: a.pendingPermissions,
    error: a.status === "error" ? a.lastError?.slice(0, 600) : undefined,
  };
}

export interface TimelineEntry {
  seqStart: number;
  seqEnd: number;
  item: AgentTimelineItem;
  timestamp: string;
}
/** Drop attachment bytes, plugin payloads and tool output before putting anything in React state. */
export function toRows(entries: TimelineEntry[]): Row[] {
  let left = MAX_PAGE_TEXT;
  const out: Row[] = [];
  for (const entry of entries.slice(-PAGE_SIZE).reverse()) {
    const item = entry.item;
    let role: Row["role"] = "note",
      text = "";
    switch (item.type) {
      case "assistant_message":
        role = "assistant";
        text = item.text;
        break;
      case "user_message":
        role = "user";
        text = (item.text || "") + (item.images?.length ? "\n[图片 × " + item.images.length + "]" : "");
        break;
      case "error":
        role = "error";
        text = item.message;
        break;
      case "notification":
        role = item.level === "error" ? "error" : "note";
        text = item.message;
        break;
      case "tool_call":
        role = "tool";
        text =
          item.name +
          " · " +
          ({ completed: "已完成", failed: "失败", running: "执行中", canceled: "已取消" }[
            item.status as string
          ] ?? "工具调用");
        break;
      case "todo":
        text = "任务清单 · " + item.items.length + " 项";
        break;
      case "reasoning":
        continue;
      default:
        continue;
    }
    if (typeof text !== "string" || !text.trim()) continue;
    // Reserve a short excerpt for each older row without ever exceeding the page budget.
    const n = Math.min(role === "tool" ? 160 : MAX_TEXT, left - 160 * (PAGE_SIZE - out.length - 1));
    left -= Math.min(text.length, n);
    out.push({
      key: entry.seqStart + "-" + entry.seqEnd,
      role,
      text: text.slice(0, n),
      time: entry.timestamp,
      clipped: text.length > n,
    });
  }
  return out.reverse();
}

export function elapsed(value: string, now = Date.now()) {
  const ms = now - Date.parse(value);
  if (!Number.isFinite(ms)) return "";
  if (ms < 60000) return "刚刚";
  if (ms < 3600000) return Math.floor(ms / 60000) + " 分钟";
  if (ms < 86400000) return Math.floor(ms / 3600000) + " 小时";
  const d = new Date(value);
  return d.getMonth() + 1 + "月" + d.getDate() + "日";
}

export type Question = {
  header: string;
  question: string;
  multiSelect: boolean;
  options: { label: string; description?: string }[];
  free: boolean;
};
export function questions(request: AgentPermissionRequest): Question[] | null {
  const raw = request.input?.questions;
  if (!Array.isArray(raw) || !raw.length || raw.length > 12) return null;
  const result: Question[] = [];
  for (const q of raw) {
    if (
      !q ||
      typeof q.question !== "string" ||
      !q.question.trim() ||
      (q.options && !Array.isArray(q.options))
    )
      return null;
    if (
      q.options?.some(
        (o: unknown) => !o || typeof o !== "object" || !("label" in o) || typeof o.label !== "string",
      )
    )
      return null;
    result.push({
      header: typeof q.header === "string" && q.header ? q.header : q.question,
      question: q.question,
      multiSelect: q.multiSelect === true,
      options: (q.options ?? []).map((o: { label: string; description?: unknown }) => ({
        label: o.label,
        description: typeof o.description === "string" ? o.description : undefined,
      })),
      free: !q.options?.length || q.allowOther !== false,
    });
  }
  return result;
}

export function answerQuestions(
  req: AgentPermissionRequest,
  values: string[][],
): AgentPermissionResponse {
  const qs = questions(req);
  if (!qs || qs.length !== values.length) throw new Error("缺少问题");
  const answers: Record<string, string> = Object.create(null);
  qs.forEach((q, i) => {
    const value = values[i]
      .map((s) => s.trim())
      .filter(Boolean)
      .join(", ");
    if (!value) throw new Error("缺少答案");
    answers[q.header] = value;
    answers[q.question] = value;
  });
  return { behavior: "allow", updatedInput: { ...req.input, answers } };
}
