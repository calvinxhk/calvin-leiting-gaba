import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Bell,
  BookOpen,
  ChevronRight,
  Monitor,
  Plus,
  RefreshCw,
  Trash2,
  Pencil,
  LogOut,
  ShieldCheck,
  LockKeyhole,
} from "lucide-react";
import {
  type Profile,
  type Chat,
  type Options,
  type Fuel,
  uniqueId,
  providerName,
  MAX_INPUT,
} from "./model.ts";
import type { Host } from "./fleet.ts";
import { android, requestAlerts } from "./native.ts";
import { Blank, IconButton, Modal, Problem, Spinner } from "./ui.tsx";

export const connectionLabel = {
  connecting: "连接中",
  offline: "离线",
  denied: "连接失败",
  online: "在线",
};
export function HostInfo({ host }: { host: Host }) {
  return (
    <div className="hostName">
      <span className={"hostDot " + host.state} />
      <strong>{host.profile.title}</strong>
      <small>{connectionLabel[host.state]}</small>
    </div>
  );
}
export function Settings({
  hosts,
  edit,
  remove,
  retry,
  leave,
  alerts,
  setAlerts,
  licenses,
  close,
}: {
  hosts: Host[];
  edit: (p?: Profile) => void;
  remove: (id: string) => void;
  retry: (p: Profile) => void;
  leave?: () => void;
  alerts: boolean;
  setAlerts: (val: boolean) => void;
  licenses: () => void;
  close: () => void;
}) {
  const [forget, select] = useState<string>();
  const [err, error] = useState(""),
    [busy, wait] = useState(false);
  async function toggle() {
    error("");
    if (alerts) {
      setAlerts(false);
      return;
    }
    wait(true);
    try {
      if (!(await requestAlerts())) throw new Error();
      setAlerts(true);
    } catch {
      error("未能开启通知，请检查系统通知权限。");
    } finally {
      wait(false);
    }
  }
  return (
    <Modal title="主机与设置" close={close}>
      <div className="group">
        {leave && <p className="sub">离线演示使用模拟数据。退出后将清除本次操作。</p>}
        {hosts.map((h) => (
          <section className="hostCard group" key={h.profile.id}>
            <HostInfo host={h} />
            <div className="inline sub">
              <Monitor size={16} />
              {h.hostname || "等待电脑响应"}
              {h.version ? " · " + h.version : ""}
            </div>
            {!leave && (
              <>
                <small className="inline">
                  {h.stored ? (
                    <>
                      <LockKeyhole size={14} /> 已在本机加密保存
                    </>
                  ) : (
                    "本次连接"
                  )}
                </small>
                {h.error && <Problem>{h.error}</Problem>}
                {forget === h.profile.id ? (
                  <div className="group">
                    <p>移除此主机、配对资料和本机草稿？电脑上的会话会保留。</p>
                    <div className="actions">
                      <button className="secondary" onClick={() => select(undefined)}>
                        取消
                      </button>
                      <button className="danger" onClick={() => remove(h.profile.id)}>
                        确认移除
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="inline">
                    {h.state !== "online" && (
                      <button className="secondary" onClick={() => retry(h.profile)}>
                        <RefreshCw size={16} />
                        重连
                      </button>
                    )}
                    <button className="secondary" onClick={() => edit(h.profile)}>
                      <Pencil size={16} />
                      编辑
                    </button>
                    <IconButton
                      name={"移除 " + h.profile.title}
                      className="red push"
                      onClick={() => select(h.profile.id)}
                    >
                      <Trash2 size={19} />
                    </IconButton>
                  </div>
                )}
              </>
            )}
          </section>
        ))}
        {leave ? (
          <button className="secondary" onClick={leave}>
            <LogOut size={18} />
            退出演示
          </button>
        ) : (
          <>
            <button className="secondary" onClick={() => edit()}>
              <Plus size={20} />
              添加主机
            </button>
            <div className="divider" />
            <button
              className="setting"
              role="switch"
              aria-checked={alerts}
              aria-label="状态通知"
              disabled={busy}
              onClick={() => void toggle()}
            >
              <Bell size={19} />
              <span className="grow">
                状态通知<small>保持连接时，提醒你应答或查看已完成的任务。</small>
              </span>
              {busy ? <Spinner /> : <span className="switch" />}
            </button>
            {err && <Problem>{err}</Problem>}
            <small className="inline">
              <ShieldCheck size={15} />
              {android ? "移除主机可以清除本机保存的配对。" : "浏览器刷新或关闭后需要重新配对。"}
            </small>
          </>
        )}
        <button className="setting" onClick={licenses}>
          <BookOpen size={18} />
          <span className="grow">开源许可</span>
          <ChevronRight size={18} />
        </button>
      </div>
    </Modal>
  );
}
export function Licenses({ close }: { close: () => void }) {
  const [text, set] = useState("");
  useEffect(() => {
    fetch("credits.txt")
      .then((r) => (r.ok ? r.text() : Promise.reject()))
      .then(set, () => set("未能读取许可文件。"));
  }, []);
  return (
    <Modal title="开源许可" close={close} wide>
      <pre className="licenses">{text || "读取中…"}</pre>
    </Modal>
  );
}

export function NewChat({
  hosts,
  initial,
  created,
  close,
}: {
  hosts: Host[];
  initial?: string;
  created: (host: Host, chat: Chat, foreground: boolean) => void;
  close: () => void;
}) {
  const [id, choose] = useState(initial ?? hosts.find((h) => h.state === "online")?.profile.id);
  const host = hosts.find((h) => h.profile.id === id && h.state === "online");
  const link = host?.link;
  const [data, set] = useState<Options>(),
    [workspace, select] = useState(""),
    [provider, pick] = useState("");
  const [text, write] = useState(""),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const [refresh, load] = useState(0);
  const visible = useRef(true);
  useEffect(
    () => () => {
      visible.current = false;
    },
    [],
  );
  const last = useRef<{ params: string; key: string } | undefined>(undefined);
  useEffect(() => {
    let stale = false;
    set(undefined);
    fail("");
    select("");
    pick("");
    void link?.options().then(
      (r) => {
        if (stale) return;
        set(r);
        select(r.workspaces[0]?.id ?? "");
        pick(r.providers[0] ?? "");
      },
      () => {
        if (!stale) fail("工作区或模型服务读取失败，请重试。");
      },
    );
    return () => {
      stale = true;
    };
  }, [link, refresh]);
  const placement = data?.workspaces.find((w) => w.id === workspace);
  const ready = host && placement && provider && text.trim() && !busy;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready || !host || !placement) return;
    const params = JSON.stringify([id, workspace, provider, text.trim()]);
    if (last.current?.params !== params) last.current = { key: uniqueId(), params };
    wait(true);
    fail("");
    try {
      const chat = await host.link.create(placement, provider, text.trim(), last.current.key);
      created(host, chat, visible.current);
    } catch {
      fail("未能确认创建结果。请核对主机会话列表，再重试。");
      wait(false);
    }
  }
  return (
    <Modal
      title="新建会话"
      close={() => {
        visible.current = false;
        close();
      }}
    >
      <form className="group" onSubmit={submit}>
        <label className="field">
          <span>主机</span>
          <select
            aria-label="主机"
            disabled={busy}
            value={id ?? ""}
            onChange={(e) => {
              set(undefined);
              select("");
              choose(e.target.value);
            }}
          >
            {hosts.map((h) => (
              <option key={h.profile.id} disabled={h.state !== "online"} value={h.profile.id}>
                {h.profile.title} · {connectionLabel[h.state]}
              </option>
            ))}
          </select>
        </label>
        {!host ? (
          <Problem>所选主机已断开，请重新选择。</Problem>
        ) : !data ? (
          error ? (
            <button type="button" className="secondary" onClick={() => load(refresh + 1)}>
              重新读取
            </button>
          ) : (
            <p className="inline">
              <Spinner /> 正在读取工作区
            </p>
          )
        ) : (
          <>
            <label className="field">
              <span>工作区</span>
              <select
                aria-label="工作区"
                disabled={busy || !data.workspaces.length}
                value={workspace}
                onChange={(e) => select(e.target.value)}
              >
                {data.workspaces.map((w) => (
                  <option value={w.id} key={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
            {!data.workspaces.length && <Problem>请先在电脑的 Paseo 中打开项目。</Problem>}
            <label className="field">
              <span>模型服务</span>
              <select
                aria-label="模型服务"
                disabled={busy || !data.providers.length}
                value={provider}
                onChange={(e) => pick(e.target.value)}
              >
                {data.providers.map((p) => (
                  <option key={p} value={p}>
                    {providerName(p)}
                  </option>
                ))}
              </select>
            </label>
            {!data.providers.length && <Problem>此主机没有可用的模型服务，请在电脑上完成配置。</Problem>}
          </>
        )}
        <label className="field">
          <span>第一条消息</span>
          <textarea
            value={text}
            disabled={busy}
            rows={4}
            maxLength={MAX_INPUT}
            placeholder="希望这个会话完成什么？"
            onChange={(e) => write(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
          />
        </label>
        {error && <Problem>{error}</Problem>}
        {busy && <small>关闭窗口不会取消请求，稍后可在会话列表中查看结果。</small>}
        <button className="primary" disabled={!ready}>
          {busy ? (
            <>
              <Spinner /> 等待主机确认
            </>
          ) : (
            "创建并发送"
          )}
        </button>
      </form>
    </Modal>
  );
}

function Gauges({ host }: { host: Host }) {
  const [tanks, fill] = useState<Fuel[]>(),
    [failed, fail] = useState(false),
    [reload, ask] = useState(0);
  const { link, state } = host;
  useEffect(() => {
    let stale = false;
    if (state !== "online") return;
    fill(undefined);
    fail(false);
    void link.usage().then(
      (items) => {
        if (!stale) fill(items);
      },
      () => {
        if (!stale) fail(true);
      },
    );
    return () => {
      stale = true;
    };
  }, [reload, link, state]);
  return (
    <section className="hostCard group">
      <div className="inline">
        <HostInfo host={host} />
        <IconButton
          className="push"
          name={"刷新 " + host.profile.title + " 额度"}
          disabled={state !== "online" || (!failed && !tanks)}
          onClick={() => ask(reload + 1)}
        >
          <RefreshCw size={16} />
        </IconButton>
      </div>
      {state !== "online" ? (
        <small>等待连接</small>
      ) : failed ? (
        <Problem>暂时无法读取额度</Problem>
      ) : !tanks ? (
        <Spinner />
      ) : !tanks.length ? (
        <Blank>主机没有提供额度数据</Blank>
      ) : (
        tanks.map((t) => (
          <div className="tank" key={t.id}>
            <div className="inline">
              <span>{t.label}</span>
              <strong className="push">{t.percent}%</strong>
            </div>
            <progress value={t.percent} max="100" aria-label={t.label} />
            {t.reset && Number.isFinite(Date.parse(t.reset)) && (
              <small>重置时间 {new Date(t.reset).toLocaleString("zh-CN")}</small>
            )}
          </div>
        ))
      )}
    </section>
  );
}
export function FuelPanel({ hosts, close }: { hosts: Host[]; close: () => void }) {
  return (
    <Modal title="剩余燃料" close={close}>
      <div className="group">
        <p className="sub">主机报告的可用额度，按模型服务与计费周期显示。</p>
        {hosts.map((h) => (
          <Gauges host={h} key={h.profile.id} />
        ))}
      </div>
    </Modal>
  );
}
