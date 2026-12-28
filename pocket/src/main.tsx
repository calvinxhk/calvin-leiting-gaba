import "./webview.ts";
import {
  Component,
  useEffect,
  useMemo,
  useState,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpRight,
  ChevronDown,
  Fuel,
  Layers3,
  Monitor,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Sun,
  X,
} from "lucide-react";
import { demo, sampleProfiles } from "./demo.ts";
import { Fleet, type Host } from "./fleet.ts";
import { android, loadProfiles, saveProfiles, minimize, notify } from "./native.ts";
import { elapsed, labels, providerName, keyOf, type Profile, type Chat } from "./model.ts";
import { Connect } from "./Connect.tsx";
import { ChatPanel } from "./ChatPanel.tsx";
import { Settings, NewChat, FuelPanel, Licenses, connectionLabel } from "./Sheets.tsx";
import { Blank, IconButton, Logo, Problem, Spinner, StageIcon } from "./ui.tsx";
import "./style.css";

type Sheet = "settings" | "new" | "fuel" | "licenses";
type Entry = { host: Host; chat: Chat; key: string };
function preference(key: string) {
  try {
    return localStorage.getItem("orbit." + key);
  } catch {
    return null;
  }
}
function remember(key: string, value: string) {
  try {
    localStorage.setItem("orbit." + key, value);
  } catch {}
}
const startupTheme =
  preference("theme") || (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
document.documentElement.dataset.theme = startupTheme;

class Boundary extends Component<{ children: ReactNode; exit: () => void }, { fault: boolean }> {
  state = { fault: false };
  static getDerivedStateFromError() {
    return { fault: true };
  }
  render() {
    return this.state.fault ? (
      <Blank>
        <Problem>此页面暂时无法显示，请返回后重试。</Problem>
        <button className="secondary" onClick={this.props.exit}>
          返回
        </button>
      </Blank>
    ) : (
      this.props.children
    );
  }
}

function App() {
  const [theme, paint] = useState(startupTheme);
  const [sample, simulate] = useState(false),
    [ready, start] = useState(false),
    [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const [sheet, open] = useState<Sheet>();
  const [pair, setup] = useState<{ original?: Profile }>();
  const [focus, select] = useState<string>();
  const [group, filter] = useState<keyof typeof labels>("all"),
    [scope, choose] = useState("");
  const [query, search] = useState("");
  const [alerts, setAlerts] = useState(preference("alerts") === "on");
  const enabled = useRef(false);
  enabled.current = alerts && !sample;
  const [fleet] = useState(
    () =>
      new Fleet(saveProfiles, warn, (kind) => {
        if (enabled.current) notify(kind);
      }),
  );
  const hosts = useSyncExternalStore(fleet.listen, fleet.snapshot);
  const container = useRef<HTMLDivElement>(null);
  function reset() {
    select(undefined);
    filter("all");
    choose("");
    search("");
    open(undefined);
    setup(undefined);
    warn("");
  }
  function leave() {
    reset();
    fleet.close();
    simulate(false);
  }
  function enter() {
    reset();
    simulate(true);
    sampleProfiles.forEach((p) => fleet.add(p, demo(p)));
  }
  async function add(p: Profile, restored = false) {
    if (!restored) {
      wait(true);
      warn("");
    }
    try {
      const { live } = await import("./paseo.ts");
      const link = live(p);
      fleet.add(p, link, restored);
      if (!restored) {
        reset();
        choose(p.id);
      }
    } catch {
      warn("未能打开连接。请核对链接，必要时重新配对。");
    } finally {
      if (!restored) wait(false);
    }
  }
  useEffect(() => {
    (async () => {
      try {
        await Promise.all((await loadProfiles()).map((p) => add(p, true)));
      } catch {
        warn("无法读取本机保存的配对。请重新配对。");
      } finally {
        start(true);
      }
    })();
    const resume = () => {
      if (!document.hidden) fleet.resume();
    };
    window.addEventListener("orbit:resume", resume);
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      window.removeEventListener("orbit:resume", resume);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
      fleet.close();
    };
  }, [fleet]);
  const directory = useMemo(
    () =>
      hosts
        .flatMap((host) =>
          host.items.map((chat) => ({ host, chat, key: keyOf(host.profile.id, chat.id) })),
        )
        .sort((a, b) => Date.parse(b.chat.updatedAt) - Date.parse(a.chat.updatedAt)),
    [hosts],
  );
  const [opened, retain] = useState<Entry>();
  const pinned = opened?.key === focus ? opened : undefined;
  const fresh = directory.find((m) => m.key === focus);
  const selected =
    fresh ??
    (pinned && hosts.some((h) => h.link === pinned.host.link)
      ? { ...pinned, host: hosts.find((h) => h.link === pinned.host.link)! }
      : undefined);
  useEffect(() => {
    if (fresh) retain(fresh);
    else if (!focus) retain(undefined);
  }, [focus, fresh]);
  function show(msg: Entry) {
    select(msg.key);
    retain(msg);
  }
  function created(host: Host, chat: Chat, foreground: boolean) {
    if (!fleet.snapshot().some((h) => h.link === host.link)) return;
    if (foreground) reset();
    fleet.insert(host.link, chat);
    if (foreground) show({ host, chat, key: keyOf(host.profile.id, chat.id) });
    void fleet.refresh(host.link);
  }
  function closeChat() {
    const previous = container.current?.querySelector<HTMLElement>('[aria-current="true"]');
    select(undefined);
    requestAnimationFrame(() => previous?.focus({ preventScroll: true }));
  }
  function closePair() {
    setup(undefined);
    warn("");
    open("settings");
  }
  function back() {
    const dlg = document.querySelector("dialog[open]");
    if (dlg) {
      dlg.dispatchEvent(new Event("cancel", { cancelable: true }));
      return;
    }
    const camera = document.querySelector<HTMLButtonElement>('[aria-label="关闭相机"]');
    if (camera) {
      camera.click();
      return;
    }
    if (sheet) open(undefined);
    else if (pair) closePair();
    else if (selected) closeChat();
    else if (sample) leave();
    else if (android) minimize();
  }
  const goBack = useRef(back);
  goBack.current = back;
  const layer = !!(pair || sheet || selected || sample);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("dialog[open]")) {
        e.preventDefault();
        goBack.current();
      }
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]")
      ) {
        const input = document.getElementById("search");
        if (input && input.getClientRects().length) {
          e.preventDefault();
          input.focus();
        }
      }
    };
    const press = () => goBack.current();
    window.addEventListener("keydown", key);
    window.addEventListener("orbit:back", press);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("orbit:back", press);
    };
  }, []);
  useEffect(() => {
    if (android || !ready) return;
    if (layer && !history.state?.orbit) history.pushState({ orbit: true }, "");
    else if (!layer && history.state?.orbit) history.back();
    const pop = () => {
      if (layer && !history.state?.orbit) {
        goBack.current();
        history.pushState({ orbit: true }, "");
      }
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, [layer, ready]);
  const slot = hosts.find((h) => h.profile.id === scope);
  const visible = slot ? [slot] : hosts;
  const listing = directory.filter((m) => !slot || m.host === slot);
  const searchText = query.trim().toLowerCase();
  const matches = listing.filter(
    ({ chat: a, host: h }) =>
      (group === "all" || a.stage === group) &&
      (!searchText ||
        [a.name, a.project, a.model, providerName(a.provider), h.profile.title].some((s) =>
          s.toLowerCase().includes(searchText),
        )),
  );
  useEffect(() => {
    if (container.current) container.current.scrollTop = 0;
  }, [scope, group, query]);
  const online = hosts.filter((h) => h.state === "online").length;
  const firstPending = listing.find((m) => m.chat.pending.length && m.host.state === "online");
  const loading = visible.some((h) => h.fetching || h.state === "connecting");
  const message = error && (
    <div className="toast">
      <Problem>{error}</Problem>
      <IconButton name="关闭提示" onClick={() => warn("")}>
        <X size={18} />
      </IconButton>
    </div>
  );
  if (!ready || busy)
    return (
      <main className="boot">
        <Logo />
        <Spinner />
      </main>
    );
  if (!hosts.length || pair)
    return (
      <>
        <Connect
          original={pair?.original}
          add={(p) => void add(p)}
          demo={!hosts.length ? enter : undefined}
          back={pair ? closePair : undefined}
        />
        {message}
      </>
    );
  const close = () => open(undefined);
  return (
    <main className={"app" + (selected ? " viewing" : "")}>
      <aside className="hub" aria-label="会话列表">
        <div className="top">
          <div className="header">
            <Logo />
            {sample && (
              <button className="demo" title="退出离线演示" onClick={leave}>
                演示 <X size={13} />
              </button>
            )}
            <div className="inline push">
              <IconButton name="剩余燃料" onClick={() => open("fuel")}>
                <Fuel size={19} />
              </IconButton>
              <IconButton
                name={theme === "dark" ? "切换浅色" : "切换深色"}
                onClick={() => {
                  const next = theme === "dark" ? "light" : "dark";
                  paint(next);
                  remember("theme", next);
                  document.documentElement.dataset.theme = next;
                }}
              >
                {theme === "dark" ? <Sun size={20} /> : <Moon size={20} />}
              </IconButton>
              <IconButton name="主机与设置" onClick={() => open("settings")}>
                <Settings2 size={21} />
              </IconButton>
            </div>
          </div>
          <div className="headline">
            <div className="grow">
              <h1>会话</h1>
              <div className="scope">
                <Monitor size={15} />
                <select
                  aria-label="选择主机"
                  value={slot?.profile.id ?? ""}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option value="">
                    全部主机 · {online}/{hosts.length} 在线
                  </option>
                  {hosts.map((h) => (
                    <option key={h.profile.id} value={h.profile.id}>
                      {h.profile.title} · {connectionLabel[h.state]}
                    </option>
                  ))}
                </select>
                <ChevronDown size={15} />
              </div>
            </div>
            <button className="primary new" onClick={() => open("new")} disabled={!online}>
              <Plus size={19} />
              新建会话
            </button>
          </div>
        </div>
        <div className="controls">
          <div className="inline find">
            <div className="inputIcon grow">
              <Search />
              <input
                id="search"
                name="search"
                aria-label="搜索会话"
                autoComplete="off"
                value={query}
                placeholder="搜索会话、项目或模型"
                onChange={(e) => search(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && query) {
                    e.preventDefault();
                    search("");
                  }
                  if (e.key === "Enter" && !e.nativeEvent.isComposing && matches.length) {
                    e.currentTarget.blur();
                    show(matches[0]);
                  }
                }}
              />
              {query && (
                <IconButton name="清空搜索" onClick={() => search("")}>
                  <X size={17} />
                </IconButton>
              )}
            </div>
            <IconButton name="刷新会话" disabled={loading} onClick={() => fleet.resume()}>
              {loading ? <Spinner /> : <RefreshCw size={18} />}
            </IconButton>
          </div>
          <div className="tabs" aria-label="按状态筛选">
            {(Object.keys(labels) as (keyof typeof labels)[]).map((k) => (
              <button key={k} aria-pressed={k === group} onClick={() => filter(k)} className={k}>
                {labels[k]}
                <span>
                  {k === "all" ? listing.length : listing.filter((a) => a.chat.stage === k).length}
                </span>
              </button>
            ))}
          </div>
        </div>
        <div ref={container} className="directory" tabIndex={0} aria-label="已加载的会话">
          {visible.map((h) =>
            h.state !== "online" ? (
              <button className="connection" key={h.profile.id} onClick={() => open("settings")}>
                <span className={"hostDot " + h.state} />
                <span>
                  {h.profile.title} · {h.error || connectionLabel[h.state]}
                </span>
                <ArrowUpRight size={17} />
              </button>
            ) : h.listError ? (
              <button
                key={h.profile.id}
                className="connection"
                onClick={() => void fleet.refresh(h.link)}
              >
                {h.profile.title} · {h.listError}
              </button>
            ) : null,
          )}
          {!matches.length && (
            <Blank>
              {loading ? (
                <>
                  <Spinner /> 正在同步会话
                </>
              ) : searchText || group !== "all" ? (
                <>
                  已加载的会话中没有匹配项
                  <button
                    className="textAction"
                    onClick={() => {
                      search("");
                      filter("all");
                    }}
                  >
                    清除筛选
                  </button>
                </>
              ) : online ? (
                "暂无会话，请新建一个会话"
              ) : (
                "请检查主机连接"
              )}
            </Blank>
          )}
          {matches.map((m) => (
            <button key={m.key} className="entry" aria-current={m.key === focus} onClick={() => show(m)}>
              <span className={"badge " + m.chat.stage}>
                <StageIcon stage={m.chat.stage} />
              </span>
              <div className="grow">
                <div className="rowTop">
                  <strong>{m.chat.name}</strong>
                  <time>{elapsed(m.chat.updatedAt)}</time>
                </div>
                <div className="rowBottom">
                  <span>
                    {providerName(m.chat.provider)} · {m.chat.project} · {m.host.profile.title}
                  </span>
                  <span className={"stage " + m.chat.stage}>{labels[m.chat.stage]}</span>
                </div>
              </div>
            </button>
          ))}
          {visible
            .filter((h) => h.next)
            .map((h) => (
              <button
                className="page textAction"
                key={h.profile.id}
                disabled={h.fetching || h.state !== "online"}
                onClick={() => void fleet.refresh(h.link, true)}
              >
                加载更多 · {h.profile.title}
                <ChevronDown size={16} />
              </button>
            ))}
        </div>
      </aside>
      {selected ? (
        <Boundary key={selected.key} exit={closeChat}>
          <ChatPanel
            host={selected.host}
            chat={selected.chat}
            back={closeChat}
            refresh={() => void fleet.refresh(selected.host.link)}
          />
        </Boundary>
      ) : (
        <section className="welcome">
          <div>
            <Layers3 size={28} />
            <h2>选择一个会话</h2>
            <p>从左侧继续工作，或按 Ctrl / ⌘ + K 搜索。</p>
            {firstPending ? (
              <button className="secondary" onClick={() => show(firstPending)}>
                查看待应答
                <ArrowUpRight size={18} />
              </button>
            ) : (
              <button className="secondary" onClick={() => open("settings")}>
                <Monitor size={18} />
                管理主机
              </button>
            )}
          </div>
        </section>
      )}
      {sheet === "settings" && (
        <Settings
          hosts={hosts}
          close={close}
          alerts={alerts}
          setAlerts={(val) => {
            setAlerts(val);
            remember("alerts", val ? "on" : "off");
          }}
          licenses={() => open("licenses")}
          edit={(original) => {
            close();
            setup({ original });
          }}
          remove={(id) => {
            fleet.remove(id);
            if (slot?.profile.id === id) choose("");
            if (selected?.host.profile.id === id) select(undefined);
            if (!fleet.snapshot().length) reset();
          }}
          retry={(p) => {
            close();
            void add(p);
          }}
          leave={sample ? leave : undefined}
        />
      )}
      {sheet === "new" && (
        <NewChat
          hosts={hosts}
          initial={slot?.state === "online" ? scope : undefined}
          created={created}
          close={close}
        />
      )}
      {sheet === "fuel" && <FuelPanel hosts={hosts} close={close} />}
      {sheet === "licenses" && <Licenses close={() => open("settings")} />}
      {message}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(
  <Boundary exit={() => location.reload()}>
    <App />
  </Boundary>,
);
