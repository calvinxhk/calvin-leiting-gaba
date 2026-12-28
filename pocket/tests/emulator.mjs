/** Exercise the installed, signed APK. Run only in a dedicated, unpaired Android emulator. */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import assert from "node:assert/strict";
import { setTimeout as pause } from "node:timers/promises";
import { testHost } from "./host.mjs";

const serial = process.env.ANDROID_SERIAL;
if (!/^emulator-\d+$/.test(serial ?? "")) throw new Error("用 ANDROID_SERIAL 指定专用的安卓模拟器");
const run = promisify(execFile);
const adb = async (...args) =>
  (
    await run("adb", ["-s", serial, ...args.map(String)], { timeout: 30000, maxBuffer: 4_000_000 })
  ).stdout.trim();
const shell = (...args) => adb("shell", ...args);
const pkg = "io.github.calvinxhk.orbit";
const launch = () => shell("am", "start", "-W", "-n", pkg + "/.OrbitActivity");
const pid = () => shell("pidof", pkg);

async function find(label, kind = "", retries = 5) {
  for (let attempt = 0; attempt < retries; attempt++) {
    const xml = await adb("exec-out", "uiautomator", "dump", "/dev/tty");
    for (const match of xml.matchAll(/<node [^>]*>/g)) {
      const attrs = Object.fromEntries(
        [...match[0].matchAll(/([\w-]+)="([^"]*)"/g)].map(([_, k, v]) => [k, v]),
      );
      if (
        attrs.package !== pkg ||
        !attrs.class.endsWith(kind) ||
        !(attrs.text || attrs["content-desc"] || "").includes(label)
      )
        continue;
      const [x1, y1, x2, y2] = attrs.bounds.match(/\d+/g).map(Number);
      if (x2 <= x1 || y2 <= y1) continue;
      return { tap: () => shell("input", "tap", Math.floor((x1 + x2) / 2), Math.floor((y1 + y2) / 2)) };
    }
    await pause(250);
  }
  throw new Error("模拟器内没有找到控件 " + (label || kind));
}
async function type(text) {
  // Only the generated fixture and a fixed ASCII sample are sent to the test emulator.
  assert.match(text, /^[A-Za-z0-9#:/.=_-]+$/);
  await (await find("", "EditText")).tap();
  await pause(700);
  // "input text" generates individual key events. Avoid flooding the IME while
  // the emulator is busy resizing the WebView or compiling a cold page.
  for (let i = 0; i < text.length; i += 48) {
    await shell("input", "text", "'" + text.slice(i, i + 48) + "'");
    await pause(125);
  }
  if (/mInputShown=true/.test(await shell("dumpsys", "input_method"))) {
    await shell("input", "keyevent", 4);
    await pause(350);
  }
}

assert.equal(await shell("getprop", "ro.kernel.qemu"), "1");
assert.match(await shell("pm", "path", pkg), /^package:/, "请先安装随身版 APK");
await launch();
await find("先体验离线演示", "Button");
const host = await testHost();
const port = "tcp:" + host.endpoint.split(":").pop();
let mapped = false,
  testing = false;
try {
  await adb("reverse", "--no-rebind", port, port);
  mapped = true;
  // WebView may expose checked=false even for a visibly checked HTML control.
  await find("下次启动将自动连接");
  await (await find("加密保存配对", "CheckBox")).tap();
  await find("退出进程后不保留配对");
  testing = true;
  const processId = await pid();
  await type(host.link);
  await find("加密中继");
  await (await find("连接主机", "Button")).tap();
  await (await find("本地连接检查", "Button", 9)).tap();
  await find("安全连接已建立");
  assert.deepEqual(host.modes, ["protected"]);
  assert.equal(host.events[0].clientType, "mobile");
  await type("OrbitPing");
  await (await find("发送消息", "Button")).tap();
  await find("回执已送达");
  await shell("input", "keyevent", 3);
  await pause(700);
  await launch();
  await find("回执已送达");
  const subscribed = () =>
    host.events.filter(
      (e) => e.type === "agent.timeline.set_subscription.request" && e.agentIds.includes("alpha"),
    ).length;
  const previous = subscribed();
  assert.ok(previous > 0);
  host.disconnect();
  for (let attempt = 0; attempt < 60 && subscribed() === previous; attempt++) await pause(250);
  assert.ok(subscribed() > previous, "断线后未重建当前会话订阅");
  assert.ok(host.modes.length >= 2 && host.modes.every((m) => m === "protected"));
  host.append("alpha", { type: "assistant_message", text: "网络恢复后的消息" });
  await find("网络恢复后的消息");
  await shell("input", "keyevent", 4);
  await (await find("模拟应答", "Button")).tap();
  await (await find("去应答", "Button")).tap();
  await (await find("拒绝", "Button")).tap();
  await (await find("确认拒绝", "Button")).tap();
  await find("模拟操作已处理");
  assert.equal(host.sent.length, 1);
  assert.equal(
    host.events.find((e) => e.type === "agent_permission_response")?.response.behavior,
    "deny",
  );
  assert.deepEqual(host.errors, []);
  assert.equal(processId, await pid());
  console.log(
    "Android",
    await shell("getprop", "ro.build.version.release"),
    "· 配对、收发、前后台、重连、审批与进程检查通过",
  );
} finally {
  if (testing) await shell("am", "force-stop", pkg);
  if (mapped) await adb("reverse", "--remove", port);
  await host.close();
}
await launch();
await find("先体验离线演示", "Button");
console.log("冷启动后没有保留临时配对");
