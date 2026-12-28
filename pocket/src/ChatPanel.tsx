import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  ShieldCheck,
  Square,
  Terminal,
  TriangleAlert,
} from "lucide-react";
import type { Host } from "./fleet.ts";
import { providerName, MAX_INPUT, type Chat, type Direction, type Page, type Row } from "./model.ts";
import { Back, Blank, IconButton, Modal, Problem, Spinner, StageLabel } from "./ui.tsx";
import { RichText } from "./RichText.tsx";
import { Permission } from "./Permission.tsx";
import { composerFor } from "./drafts.ts";
import { android } from "./native.ts";

const clock = new Intl.DateTimeFormat("zh-CN", {
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
function format(value: string) {
  return Number.isFinite(Date.parse(value)) ? clock.format(new Date(value)) : "";
}
const EventRow = memo(function EventRow({ row, provider }: { row: Row; provider: string }) {
  if (row.role === "note" || row.role === "tool" || row.role === "error") {
    return (
      <div className={"event " + row.role}>
        {row.role === "tool" ? (
          <Terminal size={15} />
        ) : row.role === "error" ? (
          <TriangleAlert size={15} />
        ) : null}
        <RichText text={row.text} plain clipped={row.clipped} />
      </div>
    );
  }
  const me = row.role === "user";
  return (
    <article className={row.role}>
      <header>
        {!me && <img src="orbit.png" width="23" height="23" alt="" />}
        <strong>{me ? "你" : providerName(provider)}</strong>
        <time dateTime={row.time}>{format(row.time)}</time>
      </header>
      <RichText text={row.text} plain={me} clipped={row.clipped} />
    </article>
  );
});
function nearEnd(el: HTMLElement) {
  return el.scrollHeight - el.scrollTop - el.clientHeight < 58;
}

function useHistory(host: Host, id: string) {
  const { link } = host;
  const connected = host.state === "online";
  const list = useRef<HTMLDivElement>(null);
  const [page, set] = useState<Page>();
  const [error, fail] = useState(false),
    [busy, loading] = useState(false);
  const [away, showJump] = useState(false);
  const current = useRef<Page | undefined>(undefined);
  const active = useRef(0),
    running = useRef(false),
    again = useRef<{ dir: Direction; background: boolean } | undefined>(undefined);
  const scroll = useRef<"bottom" | "top" | undefined>(undefined);
  const follow = useRef(true);
  const fetch = useCallback(
    async function read(dir: Direction = "tail", background = false) {
      if (!connected) return;
      if (background && (!follow.current || current.current?.after)) return;
      if (running.current) {
        // An explicit page change takes precedence over a delayed stream refresh.
        if (!background || !again.current) again.current = { dir, background };
        return;
      }
      const req = active.current;
      const before = current.current;
      running.current = true;
      if (!background) loading(true);
      try {
        const p = await link.page(
          id,
          dir,
          dir === "before" ? before?.before : dir === "after" ? before?.after : undefined,
        );
        if (active.current !== req) return;
        fail(false);
        if (background && !follow.current) return;
        if (background && before && JSON.stringify(before) === JSON.stringify(p)) return;
        current.current = p;
        scroll.current = dir === "before" && !p.reset ? "top" : "bottom";
        set(p);
      } catch {
        if (active.current === req) fail(true);
      } finally {
        if (active.current === req) {
          running.current = false;
          loading(false);
          if (again.current) {
            const next = again.current;
            again.current = undefined;
            void read(next.dir, next.background);
          }
        }
      }
    },
    [connected, id, link],
  );
  useEffect(() => {
    loading(false);
    if (!connected) return;
    void fetch("tail", !!current.current);
    let timer: ReturnType<typeof setTimeout> | undefined;
    function update() {
      if (timer || document.hidden) return;
      timer = setTimeout(() => {
        timer = undefined;
        void fetch("tail", true);
      }, 650);
    }
    let off: (() => void) | undefined;
    try {
      off = link.watch(id, update);
    } catch {
      fail(true);
    }
    const check = setInterval(update, 30000);
    document.addEventListener("visibilitychange", update);
    window.addEventListener("orbit:resume", update);
    return () => {
      active.current++;
      running.current = false;
      again.current = undefined;
      off?.();
      clearTimeout(timer);
      clearInterval(check);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("orbit:resume", update);
    };
  }, [fetch, connected, id, link]);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el || !scroll.current) return;
    el.scrollTop = scroll.current === "bottom" ? el.scrollHeight : 0;
    scroll.current = undefined;
    follow.current = nearEnd(el) && !page?.after;
    showJump(!follow.current);
  }, [page]);
  useEffect(() => {
    const el = list.current!;
    const resize = new ResizeObserver(() => {
      if (follow.current) el.scrollTop = el.scrollHeight;
    });
    resize.observe(el);
    return () => resize.disconnect();
  }, []);
  function moved() {
    const el = list.current!;
    const following = nearEnd(el) && !current.current?.after;
    const rejoined = following && !follow.current;
    follow.current = following;
    showJump(!following);
    if (rejoined) void fetch("tail", true);
  }
  return { page, busy, error, away, list, moved, fetch };
}

interface Props {
  host: Host;
  chat: Chat;
  back: () => void;
  refresh: () => void;
}
export function ChatPanel({ host, chat, back, refresh }: Props) {
  const { link } = host;
  const online = host.state === "online";
  const { page, busy, error, away, list, moved, fetch } = useHistory(host, chat.id);
  const [permit, choose] = useState<string>();
  const [stop, pause] = useState(false),
    [stopping, wait] = useState(false),
    [stopError, alert] = useState(false);
  const pending = chat.pending.find((p) => p.id === permit);
  const draft = composerFor(link, chat.id);
  const {
    text,
    receipt,
    busy: sending,
    error: sendError,
  } = useSyncExternalStore(draft.listen, draft.read);
  const input = useRef<HTMLTextAreaElement>(null);
  const canSend = online && !!text.trim() && !sending && !chat.pending.length && text.length <= MAX_INPUT;
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  useLayoutEffect(() => {
    const el = input.current!;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + "px";
  }, [text]);
  useEffect(() => {
    if (receipt) {
      const t = setTimeout(draft.clearReceipt, 3500);
      return () => clearTimeout(t);
    }
  }, [receipt, draft]);
  async function send() {
    if (!canSend) return;
    if ((await draft.send(link, chat.id)) && mounted.current) {
      refresh();
      void fetch("tail");
    }
  }
  async function cancel() {
    if (stopping || !online) return;
    wait(true);
    alert(false);
    try {
      await link.stop(chat.id);
      if (mounted.current) {
        refresh();
        void fetch();
        pause(false);
      }
    } catch {
      alert(true);
    } finally {
      wait(false);
    }
  }
  const requests = chat.pending;
  return (
    <section className="chat" aria-label={"会话 · " + chat.name}>
      <div className="chatHead">
        <Back onClick={back} />
        <div className="grow">
          <h2 title={chat.name}>{chat.name}</h2>
          <div className="meta">
            <StageLabel stage={chat.stage} />
            <span>
              {host.profile.title} · {chat.project} · {providerName(chat.provider)}
              {chat.model && chat.model !== providerName(chat.provider) ? " / " + chat.model : ""}
            </span>
          </div>
        </div>
        {chat.stage === "running" && (
          <IconButton
            name="停止当前任务"
            className="stop"
            disabled={!online}
            onClick={() => {
              alert(false);
              pause(true);
            }}
          >
            <Square size={17} fill="currentColor" />
          </IconButton>
        )}
        <IconButton
          name="刷新消息"
          disabled={busy || !online}
          onClick={() => {
            refresh();
            void fetch();
          }}
        >
          {busy ? <Spinner /> : <RefreshCw size={18} />}
        </IconButton>
      </div>
      {!online && (
        <div className="notice" role="status">
          连接中断，暂时只读。草稿仍在本机。
        </div>
      )}
      {error && online && (
        <div className="notice">
          <button className="textAction" onClick={() => void fetch()}>
            消息暂时无法同步，重试
          </button>
        </div>
      )}
      {/* Older Android WebViews collapse a focusable, named log into a single accessibility node. */}
      <div
        className="transcript"
        ref={list}
        role="log"
        tabIndex={android ? undefined : 0}
        aria-label={page ? "消息记录，本页 " + page.rows.length + " 条" : "消息记录"}
        aria-relevant="additions text"
        onScroll={moved}
      >
        <div className="column">
          {page?.before && (
            <button
              className="textAction page"
              disabled={!online || busy}
              onClick={() => void fetch("before")}
            >
              <ChevronUp size={18} />
              更早的消息
            </button>
          )}
          {page?.reset && <small>记录已更新，已返回最新一页。</small>}
          {!page && busy && (
            <Blank>
              <Spinner /> 正在读取消息
            </Blank>
          )}
          {page && !page.rows.length && <Blank>本页没有可显示的文本</Blank>}
          {page?.rows.map((row) => (
            <EventRow key={row.key} row={row} provider={chat.provider} />
          ))}
          {page?.after && (
            <button
              className="textAction page"
              disabled={!online || busy}
              onClick={() => void fetch("after")}
            >
              更新的消息
              <ChevronDown size={18} />
            </button>
          )}
          {chat.error && <Problem>{chat.error}</Problem>}
        </div>
      </div>
      <div className="composeArea">
        {away && (
          <IconButton
            name={online ? "最新消息" : "到底部"}
            className="jump secondary"
            onClick={() => {
              if (online) void fetch();
              else if (list.current) list.current.scrollTop = list.current.scrollHeight;
            }}
            disabled={busy}
          >
            <ArrowDown size={20} />
          </IconButton>
        )}
        <div className="column">
          {!!requests.length && (
            <div className="permits">
              {requests.map((p) => (
                <button className="permission" key={p.id} onClick={() => choose(p.id)}>
                  <ShieldCheck size={20} />
                  <span>{p.title || p.name}</span>
                  <strong>去应答</strong>
                </button>
              ))}
            </div>
          )}
          {sendError && <Problem>{sendError}</Problem>}
          {receipt && (
            <div className="receipt" role="status">
              {receipt}
            </div>
          )}
          <form
            className="compose"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <textarea
              ref={input}
              rows={1}
              autoComplete="off"
              aria-label="消息"
              value={text}
              maxLength={MAX_INPUT}
              placeholder={requests.length ? "请先处理待应答" : "发送消息…"}
              readOnly={sending}
              onChange={(e) => draft.edit(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.nativeEvent.isComposing || e.keyCode === 229 || e.shiftKey)
                  return;
                if (e.metaKey || e.ctrlKey || matchMedia("(pointer: fine)").matches) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            <button className="primary icon" aria-label="发送消息" title="发送消息" disabled={!canSend}>
              {sending ? <Spinner /> : <ArrowUp size={22} />}
            </button>
          </form>
          {text.length > MAX_INPUT - 500 && (
            <small>
              {text.length} / {MAX_INPUT}
            </small>
          )}
        </div>
      </div>
      {pending && (
        <Modal title="处理待应答" close={() => choose(undefined)}>
          <Permission
            key={pending.id}
            request={pending}
            locked={!online}
            close={() => choose(undefined)}
            reply={async (data) => {
              try {
                await link.respond(chat.id, pending.id, data);
              } finally {
                if (mounted.current) {
                  refresh();
                  void fetch();
                }
              }
            }}
          />
        </Modal>
      )}
      {stop && (
        <Modal title="停止当前任务？" close={() => pause(false)}>
          <div className="group">
            <p>将请求主机停止「{chat.name}」当前这轮工作。已经写入的改动会保留。</p>
            {stopError && <Problem>未确认停止结果，请先刷新核对。</Problem>}
            <div className="actions">
              <button className="secondary" onClick={() => pause(false)}>
                取消
              </button>
              <button className="danger" disabled={!online || stopping} onClick={() => void cancel()}>
                {stopping ? <Spinner /> : "确认停止"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
