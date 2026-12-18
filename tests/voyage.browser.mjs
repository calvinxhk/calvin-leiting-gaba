import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { build } from "esbuild";

const preview = new URL("../dist/demo.html", import.meta.url).href;
async function breakdown(report, visible, hidden, unit) {
  const split = report.getByRole("group", { name: "仓库分布" });
  for (const [scope, count] of [
    ["公开", visible],
    ["私有", hidden],
  ]) {
    const label = scope + "仓库 " + count.toLocaleString("en-US") + " " + unit;
    await split.getByText(label, { exact: true }).waitFor();
  }
  assert.ok(await split.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
}

const button = (root, name) =>
  root.getByRole("button", { name, exact: typeof name === "string" }).first();
async function launch(step, engine, width, height, query = "") {
  const browser = await engine.launch();
  step.after(() => browser.close());
  const touch = width < 1000;
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
    reducedMotion: "reduce",
  });
  const errors = [];
  page.setDefaultTimeout(4500);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.context().setOffline(true);
  await page.addInitScript(() => {
    window.heard = [];
    window.alerts = [];
    window.addEventListener("sample-audio", (e) => window.heard.push(e.detail));
    window.addEventListener("sample-notification", (e) =>
      window.alerts.push(e.detail),
    );
  });
  await page.goto(preview + "?silent=1&" + query);
  const main = page.locator("main");
  const report = main.getByRole("region", { name: "GitHub 成果" });
  const sidebar = page.locator("aside");
  async function hit(root, name, key = "Enter") {
    const element = button(root, name);
    await element.waitFor();
    if (touch) {
      await element.scrollIntoViewIfNeeded();
      const box = await element.boundingBox();
      assert.ok(
        box.width >= 44 && box.height >= 44,
        JSON.stringify({ name: String(name), box }),
      );
      await element.tap();
    } else await element.press(key);
  }
  async function verify() {
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    assert.deepEqual(errors, []);
  }
  return { page, report, main, sidebar, touch, hit, verify };
}

for (const [engine, w, h] of [
  [chromium, 1440, 960],
  [webkit, 320, 640],
  [chromium, 812, 375],
]) {
  test(
    engine.name() +
      " " +
      w +
      "×" +
      h +
      " 航线切换与统计周期，触摸、键盘、减弱动效和返回路径",
    async (step) => {
      const { page, report, hit, verify } = await launch(step, engine, w, h);
      const commits = button(report, "代码提交 38 · 土星");
      await commits.waitFor();
      assert.equal(await commits.getAttribute("aria-expanded"), "false");
      assert.equal(await report.getByRole("img").count(), 0);
      assert.equal(await report.getByText(/下一刻度/).count(), 0);
      const split = report.getByRole("group", { name: "仓库分布" });
      assert.equal(await split.count(), 0);
      await hit(report, "代码提交 38 · 土星");
      await report.getByText("土星航线 · 下一刻度 50").waitFor();
      await report.getByText("本人在默认分支的提交（含合并）").waitFor();
      await breakdown(report, 12, 26, "次提交");
      assert.equal(await commits.getAttribute("aria-expanded"), "true");
      await report.getByRole("img", { name: "土星航线" }).waitFor();
      await page.waitForFunction(() => {
        const image = document
          .querySelector('[data-testid="flight"]')
          ?.getBoundingClientRect();
        const legend = document
          .querySelector('main [aria-label="仓库分布"]')
          ?.getBoundingClientRect();
        const frame = document.querySelector("main").getBoundingClientRect();
        return (
          legend?.height > 0 &&
          legend.top >= frame.top - 1 &&
          legend.bottom <= frame.bottom + 1 &&
          image?.height > 0 &&
          image.top >= frame.top &&
          image.bottom <= frame.bottom + 1
        );
      });
      const shuttle = report.getByTestId("shuttle");
      const frame = () => shuttle.evaluate((el) => el.style.transform);
      const start = await frame();
      assert.equal(await report.getByTestId("waypoint").count(), 3);
      await hit(report, "发起 PR 12 · 火星", "Space");
      await button(report, "发起 PR 12 · 火星").waitFor();
      await report.getByText("火星航线 · 下一刻度 20").waitFor();
      await report.getByText("本人在此期间发起的全部 PR").waitFor();
      await breakdown(report, 3, 9, "个 PR");
      await report.getByRole("img", { name: "火星航线" }).waitFor();
      assert.notEqual(await frame(), start);
      assert.equal(await report.getByTestId("waypoint").count(), 2);
      await hit(report, "已合并 PR 9 · 木星");
      await button(report, "已合并 PR 9 · 木星").waitFor();
      await report.getByText("木星航线 · 下一刻度 10").waitFor();
      await report.getByText("本人发起且在此期间合并的 PR").waitFor();
      await breakdown(report, 2, 7, "个 PR");
      await hit(report, "创建 Issue 6 · 海王星");
      await button(report, "创建 Issue 6 · 海王星").waitFor();
      await report.getByText("海王星航线 · 下一刻度 10").waitFor();
      await report.getByText("本人在此期间创建的全部 Issue").waitFor();
      await breakdown(report, 0, 6, "个 Issue");
      await hit(report, "近 30 天");
      await button(report, "创建 Issue 27 · 海王星").waitFor();
      await report.getByText("海王星航线 · 下一刻度 50").waitFor();
      await breakdown(report, 0, 27, "个 Issue");
      await hit(report, "近 90 天");
      await button(report, "创建 Issue 79 · 海王星").waitFor();
      await report.getByText("海王星航线 · 下一刻度 100").waitFor();
      await breakdown(report, 0, 79, "个 Issue");
      await hit(report, "近 7 天");
      await button(report, "创建 Issue 6 · 海王星").waitFor();
      await report.getByText("海王星航线 · 下一刻度 10").waitFor();
      await hit(report, "刷新 GitHub 成果");
      await hit(page, "切换主题");
      const still = await frame();
      await page.waitForTimeout(115);
      assert.equal(await frame(), still);
      await hit(report, "收起航线");
      await split.waitFor({ state: "detached" });
      await shuttle.waitFor({ state: "detached" });
      await hit(report, "创建 Issue 6 · 海王星");
      await report.getByRole("img", { name: "海王星航线" }).waitFor();
      await hit(report, "创建 Issue 6 · 海王星", "Space");
      await shuttle.waitFor({ state: "detached" });
      await hit(page, "侧边栏");
      await hit(page.locator("aside"), "塔台");
      await report.getByText("星辰大海").waitFor();
      await verify();
    },
  );
}

test("航线启用动效时沿航迹飞行，开启减少动态效果后停在准确进度", async (step) => {
  const { page, report, hit, verify } = await launch(step, chromium, 1330, 860);
  const ship = report.getByTestId("shuttle");
  await hit(report, "代码提交 38 · 土星");
  const frame = () => ship.evaluate((node) => node.style.transform);
  const still = await frame();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.waitForFunction(
    (previous) =>
      document.querySelector('[data-testid="shuttle"]').style.transform !==
      previous,
    still,
  );
  const first = await frame();
  await page.waitForFunction(
    (previous) =>
      document.querySelector('[data-testid="shuttle"]').style.transform !==
      previous,
    first,
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForTimeout(140);
  assert.equal(await frame(), still);
  await verify();
});

test("GitHub 失败可重试，切换周期时过滤迟到响应，0 与不可用不同", async (step) => {
  const { page, report, hit, verify } = await launch(
    step,
    webkit,
    320,
    640,
    "outcomes=retry",
  );
  await report.getByText("GitHub 读取失败").waitFor();
  assert.equal(await report.getByText("0", { exact: true }).count(), 0);
  await hit(report, "刷新 GitHub 成果");
  await button(report, "代码提交 38 · 土星").waitFor();
  for (const [mode, label] of [
    ["missing", "GitHub CLI 未安装"],
    ["login", "GitHub 未登录"],
    ["zero", "土星航线 · 下一刻度 1"],
    ["large", "123,456"],
  ]) {
    await page.goto(preview + "?outcomes=" + mode);
    if (mode === "zero") await hit(report, "代码提交 0 · 土星");
    await report.getByText(label, { exact: true }).waitFor();
    if (mode === "zero") await breakdown(report, 0, 0, "次提交");
    if (mode === "large") {
      await hit(report, /^代码提交 /);
      await breakdown(report, 39506, 83950, "次提交");
      await hit(report, "收起航线");
    }
    await verify();
  }
  await page.goto(preview + "?outcomes=slow");
  await hit(report, "近 30 天");
  await hit(report, "代码提交 146 · 土星");
  await report.getByText("土星航线 · 下一刻度 200").waitFor();
  await page.waitForTimeout(550);
  assert.ok(await button(report, "代码提交 146 · 土星").isVisible());
  await verify();
});

test("提交或仓库分布暂不可用时保留可靠计数，手机横屏仍可切换和返回", async (step) => {
  const { page, report, hit, verify } = await launch(
    step,
    webkit,
    667,
    375,
    "outcomes=partial",
  );
  await report.getByText("提交统计暂不可用，请刷新重试").waitFor();
  assert.ok(await button(report, "代码提交 — · 土星").isDisabled());
  await hit(report, "发起 PR 12 · 火星");
  await breakdown(report, 3, 9, "个 PR");
  const split = report.getByRole("group", { name: "仓库分布" });
  await page.waitForFunction(() => {
    const area = document.querySelector("main").getBoundingClientRect();
    const inside = (el) =>
      el &&
      el.getBoundingClientRect().top >= area.top - 1 &&
      el.getBoundingClientRect().bottom <= area.bottom + 1;
    return [
      '[aria-label="仓库分布"]',
      '[data-testid="flight"]',
      '[aria-label="收起航线"]',
    ].every((selector) => inside(document.querySelector("main " + selector)));
  });
  await hit(report, "收起航线");
  await split.waitFor({ state: "detached" });
  await page.goto(preview + "?silent=1&outcomes=unsplit");
  await hit(report, "代码提交 38 · 土星");
  await report.getByText("仓库分布暂不可用，请刷新重试").waitFor();
  assert.equal(await split.count(), 0);
  await report.getByText("38", { exact: true }).waitFor();
  await hit(report, "创建 Issue 6 · 海王星");
  await hit(report, "收起航线");
  await verify();
});

for (const [engine, w, h, questions] of [
  [chromium, 1440, 960, "events"],
  [webkit, 320, 640, "events"],
  [chromium, 812, 375, "gap"],
]) {
  test(
    engine.name() +
      " " +
      w +
      "×" +
      h +
      " 待应答语音试听、静音、恢复及新请求提醒 " +
      questions,
    async (step) => {
      const { page, hit, sidebar, touch, verify } = await launch(
        step,
        engine,
        w,
        h,
        "fleet=small&questions=" + questions,
      );
      const toggle = () => hit(sidebar, "视图设置");
      await hit(page, "侧边栏");
      await sidebar.getByRole("tab", { name: /^待应答/ }).waitFor();
      const samples = () =>
        page.evaluate(() => ({
          audio: window.heard.length,
          notifications: window.alerts.length,
        }));
      assert.deepEqual(await samples(), { audio: 0, notifications: 0 });
      await toggle();
      await hit(page, "试听待应答语音");
      assert.deepEqual(await samples(), { audio: 1, notifications: 0 });
      const clip = await page.evaluate(() => window.heard[0]);
      assert.equal(clip.mimeType, "audio/mpeg");
      assert.ok(clip.bytes > 10000);
      await hit(page, "关闭待应答语音");
      await button(page, "开启待应答语音").waitFor();
      if (touch) await hit(page, "关闭视图设置");
      else await toggle();
      await hit(page, "模拟进度");
      await page.waitForFunction(() => window.alerts.length === 1);
      assert.deepEqual(await samples(), { audio: 1, notifications: 1 });
      assert.deepEqual(
        await page.evaluate(() => window.alerts.map((a) => [a.cue, a.hostId])),
        [["question", "laptop"]],
      );
      await toggle();
      await hit(page, "开启待应答语音");
      if (touch) await hit(page, "关闭视图设置");
      else await toggle();
      if (questions === "events") {
        await hit(page, "模拟进度");
        await page.waitForFunction(() => window.heard.length === 2);
        await hit(page, "模拟进度");
        assert.deepEqual(await samples(), { audio: 2, notifications: 2 });
        assert.deepEqual(
          await page.evaluate(() => window.alerts.map((e) => e.eventId)),
          ["ask-1", "ask-2"],
        );
      }
      await page.reload();
      await hit(page, "侧边栏");
      await toggle();
      await button(page, "关闭待应答语音").waitFor();
      assert.deepEqual(await samples(), { audio: 0, notifications: 0 });
      await verify();
    },
  );
}

for (const [engine, w, h] of [
  [chromium, 1440, 960],
  [webkit, 320, 568],
  [chromium, 812, 375],
]) {
  test(
    engine.name() +
      " " +
      w +
      "×" +
      h +
      " 靠港提醒、未读筛选与跨主机跳转、独立开关和返回",
    async (step) => {
      const { page, sidebar, hit, touch, verify } = await launch(
        step,
        engine,
        w,
        h,
        "fleet=small&docking=1",
      );
      const counts = () =>
        page.evaluate(() => [window.heard.length, window.alerts.length]);
      const unread = (n) =>
        sidebar.getByText("靠港未读 " + n, { exact: true }).waitFor();
      const toggle = () => hit(sidebar, "视图设置");
      const close = () => (touch ? hit(page, "关闭视图设置") : toggle());
      const next = () => hit(page, "模拟进度");
      await hit(page, "侧边栏");
      await unread(1);
      assert.deepEqual(await counts(), [0, 0]);
      await next();
      await unread(2);
      await page
        .getByRole("status")
        .filter({ hasText: "有个会话已靠港。" })
        .waitFor();
      assert.deepEqual(await counts(), [1, 1]);
      await next();
      await unread(2);
      assert.deepEqual(await counts(), [1, 1]);
      await next();
      await unread(3);
      assert.deepEqual(await counts(), [2, 2]);
      assert.deepEqual(
        await page.evaluate(() =>
          window.alerts.map(({ cue, hostId, agentId }) => [
            cue,
            hostId,
            agentId,
          ]),
        ),
        [
          ["docked", "laptop", "small-2"],
          ["docked", "linux", "small-4"],
        ],
      );
      await hit(sidebar, "只看未读", "Space");
      const dock = sidebar.getByRole("tab", { name: "已靠港 4" });
      assert.equal(await dock.getAttribute("aria-selected"), "true");
      assert.equal(await button(sidebar, /^会话 侧栏视觉优化/).count(), 0);
      const last = button(sidebar, /^会话 课程素材整理.*靠港未读/);
      await last.scrollIntoViewIfNeeded();
      await last.getByText("未读", { exact: true }).waitFor();
      await hit(sidebar, /^打开最新靠港未读会话 对齐 Windows 端设置页/);
      const target = page.locator("#target");
      const opened = JSON.parse(
        (await target.innerText()).replace(/^模拟跳转\s*/, ""),
      );
      assert.equal(opened.hostId, "linux");
      assert.equal(opened.id, "small-4");
      await hit(page, /^模拟跳转/);
      await unread(2);
      await hit(sidebar, /^会话 课程素材整理.*靠港未读/);
      await hit(page, /^模拟跳转/);
      await unread(1);
      await hit(sidebar, "全部已靠港");
      await button(sidebar, /^会话 侧栏视觉优化/).waitFor();
      if (touch) await dock.tap();
      else await dock.press("Space");
      assert.equal(
        await sidebar
          .getByRole("tab", { name: "全舰队 6" })
          .getAttribute("aria-selected"),
        "true",
      );
      await hit(sidebar, /^打开最新靠港未读会话 看一下 PR/);
      await hit(page, /^模拟跳转/);
      assert.equal(await button(sidebar, "只看未读").count(), 0);
      assert.deepEqual(await counts(), [2, 2]);
      await toggle();
      await hit(page, "试听靠港语音");
      assert.deepEqual(await counts(), [3, 2]);
      await hit(page, "关闭靠港语音");
      await button(page, "开启靠港语音").waitFor();
      await button(page, "关闭待应答语音").waitFor();
      await close();
      await next();
      await next();
      await unread(1);
      assert.deepEqual(await counts(), [3, 3]);
      await toggle();
      await hit(page, "开启靠港语音");
      await hit(page, "关闭靠港通知");
      await button(page, "关闭待应答通知").waitFor();
      await close();
      await next();
      await next();
      await unread(2);
      assert.deepEqual(await counts(), [4, 3]);
      await page.reload();
      await hit(page, "侧边栏");
      await toggle();
      await button(page, "开启靠港通知").waitFor();
      await hit(page, "关闭靠港语音");
      await close();
      await next();
      await unread(2);
      assert.deepEqual(await counts(), [0, 0]);
      await verify();
    },
  );
}

test("浏览器拦截声音仍有文字提示和靠港未读入口", async (step) => {
  const { page, hit, sidebar, verify } = await launch(
    step,
    webkit,
    390,
    844,
    "fleet=small&docking=1&blocked=1",
  );
  await hit(page, "侧边栏");
  await button(sidebar, "只看未读").waitFor();
  await hit(page, "模拟进度");
  await page
    .getByRole("status")
    .filter({ hasText: /已靠港。语音未播放.*试听/ })
    .waitFor();
  await sidebar.getByText("靠港未读 2").waitFor();
  await verify();
});

test("离线解码四条 MP3 均为单声道普通话短句，非静音且未削波", async (step) => {
  const { page } = await launch(step, chromium, 1100, 820);
  const { outputFiles } = await build({
    entryPoints: ["client/voice-media.ts"],
    platform: "node",
    format: "esm",
    write: false,
  });
  const { clips } = await import(
    "data:text/javascript;base64," +
      Buffer.from(outputFiles[0].text).toString("base64")
  );
  assert.deepEqual(Object.keys(clips).sort(), [
    "confirm",
    "docked",
    "error",
    "question",
  ]);
  for (const b64 of Object.values(clips)) {
    const sound = await page.evaluate(async (encoded) => {
      const ctx = new OfflineAudioContext(1, 24000, 24000);
      const audio = await ctx.decodeAudioData(
        Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)).buffer,
      );
      const data = audio.getChannelData(0);
      return {
        channels: audio.numberOfChannels,
        duration: audio.duration,
        peak: data.reduce((v, x) => Math.max(v, Math.abs(x)), 0),
      };
    }, b64);
    assert.equal(sound.channels, 1);
    assert.ok(sound.duration > 1 && sound.duration < 3);
    assert.ok(sound.peak > 0.15 && sound.peak < 1);
  }
});
