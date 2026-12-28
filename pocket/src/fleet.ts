import { type Connection, type Profile, type State, type Chat, type Stage } from "./model.ts";

export interface Host extends State {
  profile: Profile;
  link: Connection;
  items: Chat[];
  next?: string;
  fetching?: boolean;
  listError?: string;
  lastSync?: number;
  stored?: boolean;
}
type Task = { timer?: ReturnType<typeof setTimeout>; again?: boolean; pages: number; disposed?: boolean };
/**
 * The client owns one small directory per host. Delayed replies must never update
 * a replacement connection or a different host that happens to use the same agent IDs.
 */
export class Fleet {
  private hosts: Host[] = [];
  private tasks = new Map<Connection, Task>();
  private observers = new Set<() => void>();
  private saved = new Map<string, Profile>();
  private readonly persist: (ps: Profile[]) => Promise<unknown>;
  private readonly warning: (msg: string) => void;
  private readonly signal: (kind: Exclude<Stage, "running">) => void;
  constructor(persist: Fleet["persist"], warning: Fleet["warning"], signal: Fleet["signal"]) {
    this.persist = persist;
    this.warning = warning;
    this.signal = signal;
  }
  snapshot = () => this.hosts;
  listen = (fn: () => void) => {
    this.observers.add(fn);
    return () => {
      this.observers.delete(fn);
    };
  };
  private publish() {
    this.observers.forEach((fn) => fn());
  }
  private set(link: Connection, patch: Partial<Host>) {
    const old = this.hosts.find((h) => h.link === link);
    if (!old) return;
    this.hosts = this.hosts.map((h) => (h === old ? { ...h, ...patch } : h));
    this.publish();
  }
  private commit() {
    const snapshot = [...this.saved.values()];
    void this.persist(snapshot)
      .then(() => {
        for (const saved of snapshot) {
          const host = this.hosts.find((h) => h.profile.id === saved.id);
          if (host && !host.stored && host.profile.remember && this.saved.get(saved.id) === saved)
            this.set(host.link, { stored: true });
        }
      })
      .catch(() => this.warning("本机保存的配对未能更新，请检查后重试。"));
  }
  add(profile: Profile, link: Connection, restored = false) {
    const previous = this.hosts.find((h) => h.profile.id === profile.id);
    if (previous) this.release(previous.link);
    const task: Task = { pages: 1 };
    this.tasks.set(link, task);
    if (restored) this.saved.set(profile.id, profile);
    const display = profile.title || "我的电脑";
    const fresh: Host = {
      state: "connecting",
      profile: { ...profile, title: display },
      link,
      stored: restored,
      items: [],
    };
    this.hosts = previous ? this.hosts.map((h) => (h === previous ? fresh : h)) : [...this.hosts, fresh];
    this.publish();
    const tick = () => {
      if (task.disposed || task.timer) return;
      task.timer = setTimeout(() => {
        task.timer = undefined;
        void this.refresh(link);
      }, 850);
    };
    const state = (s: State) => {
      if (task.disposed) return;
      if (s.state === "online" && s.serverId) {
        const paired = {
          ...profile,
          title: profile.title || s.hostname?.slice(0, 64) || display,
          serverId: s.serverId,
        };
        this.set(link, { ...s, profile: paired, error: undefined });
        if (paired.remember && !restored) {
          this.saved.set(profile.id, paired);
          this.commit();
          restored = true;
        } else if (!paired.remember && this.saved.delete(profile.id)) this.commit();
        void this.refresh(link);
      } else this.set(link, { state: s.state, error: s.error });
    };
    void link
      .start(state, tick)
      .catch(() => state({ state: "denied", error: "未能连接主机，请检查配对设置。" }));
  }
  private release(link: Connection) {
    const t = this.tasks.get(link);
    if (t) {
      t.disposed = true;
      clearTimeout(t.timer);
      this.tasks.delete(link);
    }
    link.close();
  }
  remove(id: string) {
    const h = this.hosts.find((h) => h.profile.id === id);
    if (h) this.release(h.link);
    if (this.saved.delete(id)) this.commit();
    this.hosts = this.hosts.filter((h) => h.profile.id !== id);
    this.publish();
  }
  close() {
    this.hosts.forEach((h) => this.release(h.link));
    this.hosts = [];
    this.publish();
  }
  resume() {
    for (const h of this.hosts) {
      if (h.state === "denied") continue;
      h.link.resume();
      if (h.state === "online") void this.refresh(h.link);
    }
  }
  insert(link: Connection, chat: Chat) {
    const h = this.hosts.find((h) => h.link === link);
    if (h) this.set(link, { items: [chat, ...h.items.filter((a) => a.id !== chat.id)] });
  }
  async refresh(link: Connection, more = false) {
    const h = this.hosts.find((h) => h.link === link);
    const t = this.tasks.get(link);
    if (!t || !h || h.state !== "online") return;
    if (h.fetching) {
      t.again = true;
      return;
    }
    this.set(link, { fetching: true, listError: undefined });
    try {
      const append = more && !!h.next;
      const collected = new Map<string, Chat>(append ? h.items.map((chat) => [chat.id, chat]) : []);
      let next = append ? h.next : undefined;
      const pages = t.pages + (append ? 1 : 0);
      let read = append ? t.pages : 0;
      for (; read < pages;) {
        const part = await link.list(next);
        if (t.disposed) return;
        for (const item of part.items) collected.set(item.id, item);
        read++;
        if (next && part.next === next) throw new Error("分页游标异常");
        next = part.next;
        if (!next) break;
      }
      t.pages = read;
      const items = [...collected.values()];
      const old = new Map(h.items.map((a) => [a.id, a.stage]));
      const changed = items.filter((a) => old.has(a.id) && old.get(a.id) !== a.stage);
      if (changed.some((a) => a.stage === "attention")) this.signal("attention");
      else if (changed.some((a) => a.stage === "done" && old.get(a.id) === "running"))
        this.signal("done");
      this.set(link, { items, next, lastSync: Date.now(), fetching: false });
    } catch {
      if (!t.disposed) this.set(link, { listError: "会话同步失败，点击重试", fetching: false });
    } finally {
      if (!t.disposed && t.again) {
        t.again = false;
        void this.refresh(link);
      }
    }
  }
}
