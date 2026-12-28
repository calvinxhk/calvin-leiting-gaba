import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  ImageUp,
  Link2,
  LockKeyhole,
  ScanLine,
  Telescope,
  ChevronDown,
  X,
} from "lucide-react";
import { Logo, Problem, Spinner, IconButton, Back } from "./ui.tsx";
import { android } from "./native.ts";
import { uniqueId, type Profile } from "./model.ts";
import { parseTarget } from "./target.ts";

async function decode(source: CanvasImageSource, w: number, h: number) {
  if (!w || !h) return;
  const canvas = document.createElement("canvas"),
    scale = Math.min(1, 960 / Math.max(w, h));
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error();
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const { default: read } = await import("jsqr");
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return read(pixels.data, pixels.width, pixels.height, { inversionAttempts: "attemptBoth" })?.data;
}
function Scanner({ onCode, close }: { onCode: (s: string) => void; close: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const receive = useRef(onCode);
  receive.current = onCode;
  const [err, error] = useState("");
  useEffect(() => {
    let gone = false,
      stream: MediaStream | undefined,
      timer: ReturnType<typeof setTimeout>;
    const video = ref.current!;
    const stop = () => stream?.getTracks().forEach((t) => t.stop());
    async function scan() {
      try {
        const code = await decode(video, video.videoWidth, video.videoHeight);
        if (!gone && code) {
          stop();
          receive.current(code);
          return;
        }
        if (!gone) timer = setTimeout(scan, 300);
      } catch {
        stop();
        if (!gone) error("扫码失败，请粘贴配对链接。");
      }
    }
    (async () => {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 960 } },
        audio: false,
      });
      if (gone) {
        stop();
        return;
      }
      video.srcObject = stream;
      await video.play();
      if (!gone) void scan();
    })().catch(() => {
      stop();
      if (!gone) error("未能开启相机，请允许相机权限或粘贴链接。");
    });
    return () => {
      gone = true;
      clearTimeout(timer);
      stop();
      video.srcObject = null;
    };
  }, []);
  return (
    <div className="scanner">
      <div className="viewfinder">
        <video muted ref={ref} playsInline />
        <div />
        <IconButton name="关闭相机" onClick={close}>
          <X />
        </IconButton>
      </div>
      {err ? <Problem>{err}</Problem> : <p className="sub">将电脑上的配对二维码放入取景框</p>}
    </div>
  );
}

interface Props {
  original?: Profile;
  add: (p: Profile) => void;
  demo?: () => void;
  back?: () => void;
}
export function Connect({ original, add, demo, back }: Props) {
  const file = useRef<HTMLInputElement>(null);
  const [title, name] = useState(original?.title ?? "");
  const [target, change] = useState(original?.target ?? "");
  const [password, secret] = useState("");
  const [remember, toggle] = useState(original?.remember ?? android);
  const [reading, read] = useState(false),
    [scan, camera] = useState(false),
    [err, error] = useState("");
  const [details, show] = useState(!!original);
  let location = "";
  if (target.trim())
    try {
      const t = parseTarget(target);
      location = (t.offer ? "加密中继 · " : "直连 · ") + new URL(t.url).host;
    } catch {}
  const onCode = (raw: string) => {
    camera(false);
    try {
      if (!parseTarget(raw).offer) throw new Error();
      change(raw.trim());
      secret("");
      error("");
    } catch {
      error("没有识别到 Paseo 配对码，请重试。");
    }
  };
  async function image(f?: File) {
    if (!f) return;
    if (f.size > 10 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(f.type)) {
      error("请选择 10 MB 以内的 PNG、JPEG 或 WebP 二维码。");
      return;
    }
    read(true);
    try {
      const bitmap = await createImageBitmap(f, { resizeWidth: 900, resizeQuality: "high" });
      try {
        onCode((await decode(bitmap, bitmap.width, bitmap.height)) ?? "");
      } finally {
        bitmap.close();
      }
    } catch {
      error("无法读取二维码图片，请改用配对链接。");
    } finally {
      read(false);
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    try {
      const t = parseTarget(target);
      const same = original && target.trim() === original.target;
      add({
        id: original?.id ?? uniqueId(),
        title: title.trim() || original?.title || "",
        target: target.trim(),
        password: password || t.password || (same ? original?.password : undefined),
        remember,
        serverId: same ? original?.serverId : t.offer?.serverId,
      });
    } catch (e) {
      error(e instanceof Error ? e.message : "请核对配对信息");
    }
  }
  return (
    <main className="onboard">
      <div className="sky">
        <div className="brand">
          {back && <Back onClick={back} />}
          <Logo />
        </div>
        <div className="intro">
          <h1>随时回到工作现场</h1>
          <p>查看进度、继续对话，及时处理授权请求。</p>
        </div>
      </div>
      <div className="pairing">
        <form onSubmit={submit} autoComplete="off">
          <h1>{original ? "编辑连接" : "连接你的电脑"}</h1>
          <p className="sub">
            在电脑的 Paseo 中打开「设置 → 主机 → 配对设备」，扫描二维码或粘贴配对链接。
          </p>
          {scan ? (
            <Scanner close={() => camera(false)} onCode={onCode} />
          ) : (
            <div className="scanbuttons">
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  error("");
                  camera(true);
                }}
              >
                <ScanLine /> 扫描二维码
              </button>
              <IconButton
                name="从图片识别二维码"
                className="secondary"
                disabled={reading}
                onClick={() => file.current?.click()}
              >
                {reading ? <Spinner /> : <ImageUp />}
              </IconButton>
              <input
                type="file"
                hidden
                tabIndex={-1}
                ref={file}
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  void image(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>
          )}
          <label className="field">
            <span>配对链接</span>
            <div className="inputIcon">
              <Link2 />
              <input
                type="password"
                autoComplete="new-password"
                spellCheck="false"
                maxLength={8192}
                placeholder="粘贴链接或 wss:// 地址"
                value={target}
                onChange={(e) => {
                  change(e.target.value);
                  error("");
                  if (target && target !== e.target.value) secret("");
                }}
              />
            </div>
          </label>
          {location && <small className="endpoint">{location}</small>}
          {location.startsWith("直连") && (
            <small className="endpoint">
              直连需要主机允许来源 {window.location.origin}。推荐使用电脑上的配对码。
            </small>
          )}
          <button
            type="button"
            aria-expanded={details}
            className="textAction options"
            onClick={() => show(!details)}
          >
            主机别名与密码 <ChevronDown size={16} />
          </button>
          {details && (
            <div className="group">
              <label className="field">
                <span>主机别名</span>
                <input
                  value={title}
                  maxLength={32}
                  placeholder="我的电脑"
                  onChange={(e) => name(e.target.value)}
                />
              </label>
              <label className="field">
                <span>主机密码（可选）</span>
                <input
                  type="password"
                  value={password}
                  maxLength={128}
                  placeholder={
                    original?.password && target === original.target
                      ? "留空沿用原密码"
                      : "主机设置了密码时填写"
                  }
                  autoComplete="new-password"
                  onChange={(e) => secret(e.target.value)}
                />
              </label>
            </div>
          )}
          {android && (
            <label className="check">
              <input
                type="checkbox"
                checked={remember}
                aria-checked={remember}
                onChange={(e) => toggle(e.target.checked)}
              />{" "}
              在此设备加密保存配对
            </label>
          )}
          {err && <Problem>{err}</Problem>}
          <button className="primary connect" disabled={!target.trim() || reading}>
            连接主机 <ArrowRight size={19} />
          </button>
          <small className="privacy">
            <LockKeyhole size={15} />
            {android
              ? remember
                ? "成功连接后，下次启动将自动连接"
                : "本次连接有效，退出进程后不保留配对"
              : "配对信息只在当前页面内存中保留"}
          </small>
          {demo && (
            <button className="textAction preview" type="button" onClick={demo}>
              <Telescope size={19} /> 先体验离线演示
            </button>
          )}
          {back && (
            <button type="button" className="textAction preview" onClick={back}>
              取消
            </button>
          )}
        </form>
      </div>
    </main>
  );
}
