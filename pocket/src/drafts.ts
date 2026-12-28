import { uniqueId, type Connection } from "./model.ts";

interface Draft {
  text: string;
  busy: boolean;
  error?: string;
  receipt?: string;
}

// Keep in-flight requests and drafts scoped to a single authenticated connection.
// Switching between chats never replays a command or moves text between hosts.
class Composer {
  private current: Draft = { text: "", busy: false };
  private pending?: { text: string; id: string };
  private listeners = new Set<() => void>();
  read = () => this.current;
  listen = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  private update(d: Draft) {
    this.current = d;
    this.listeners.forEach((fn) => fn());
  }
  edit = (text: string) => {
    if (!this.current.busy) this.update({ text, busy: false });
  };
  async send(link: Connection, id: string) {
    const text = this.current.text.trim();
    if (!text || this.current.busy) return false;
    if (this.pending?.text !== text) this.pending = { text, id: uniqueId() };
    this.update({ text: this.current.text, busy: true });
    try {
      const receipt = await link.send(id, text, this.pending.id);
      this.pending = undefined;
      this.update({
        text: "",
        busy: false,
        receipt: receipt === "queued" ? "已排队，当前任务完成后发送" : "主机已接收",
      });
      return true;
    } catch {
      this.update({
        text: this.current.text,
        busy: false,
        error: "未收到发送确认，草稿已保留。请先核对会话，再决定是否重试。",
      });
      return false;
    }
  }
  clearReceipt = () => {
    if (this.current.receipt) this.update({ ...this.current, receipt: undefined });
  };
}
const cache = new WeakMap<Connection, Map<string, Composer>>();
export function composerFor(link: Connection, agent: string) {
  let drafts = cache.get(link);
  if (!drafts) {
    drafts = new Map();
    cache.set(link, drafts);
  }
  let draft = drafts.get(agent);
  if (!draft) {
    draft = new Composer();
    drafts.set(agent, draft);
  }
  return draft;
}
