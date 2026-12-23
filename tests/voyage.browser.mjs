import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { build } from "esbuild";
import { openProjects } from "./open-projects.mjs";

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
    timezoneId: "Asia/Shanghai",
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
  if (query.includes("fleet=small")) await openProjects(page);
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

async function checkLink(page, report, name, filter, touch) {
  const link = report.getByRole("button", { name });
  await link.scrollIntoViewIfNeeded();
  if (touch) {
    const box = await link.boundingBox();
    assert.ok(box.height >= 44 && box.width >= 44);
    await link.tap();
  } else await link.press("Enter");
  const target = page.locator("#target");
  await target.waitFor();
  const url = new URL((await target.innerText()).replace("模拟跳转 ", ""));
  assert.equal(url.origin, "https://github.com");
  assert.equal(url.searchParams.get("q"), filter);
  await target.click();
  await target.waitFor({ state: "detached" });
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
      " 采纳航线按时间查看、分组清单、触摸与键盘返回",
    async (step) => {
      const { page, report, hit, verify, touch } = await launch(
        step,
        engine,
        w,
        h,
      );
      const commits = button(report, "更新代码 38 次");
      await commits.waitFor();
      assert.equal(await commits.getAttribute("aria-expanded"), "false");
      assert.doesNotMatch(await report.innerText(), /PR|Issue|Commit|下一刻度/);
      const split = report.getByRole("group", { name: "仓库分布" });
      assert.equal(await split.count(), 0);
      await report.getByText("比前 7 天多 3 项").waitFor();
      await report
        .getByRole("img", { name: /1、0、2、1、2、0、3 项/ })
        .waitFor();
      await report.getByText("一半用时不超过 39 分钟").waitFor();
      assert.equal(await report.getByTestId("duration-bar").count(), 3);
      const ship = report.getByTestId("shuttle");
      const position = () => ship.evaluate((el) => el.style.transform);
      const start = await position();
      assert.ok(await button(report, "下一时段").isDisabled());
      await hit(report, "上一时段", "Space");
      assert.notEqual(await position(), start);
      await report.getByRole("button", { name: /采纳的 0 项改动/ }).waitFor();
      await hit(report, "下一时段");
      assert.equal(await position(), start);
      await checkLink(
        page,
        report,
        /采纳的 3 项改动/,
        "is:pr author:orbit-pilot is:merged merged:2026-04-19T10:00:01Z..2026-04-20T10:00:00Z",
        touch,
      );
      if (!touch) {
        await hit(report, "4/16 截止，采纳 2 项", "Space");
        await report
          .getByRole("button", { name: /4\/16 18:00 采纳的 2 项/ })
          .waitFor();
      }
      await hit(report, "更新代码 38 次");
      await breakdown(report, 12, 26, "次提交");
      await report.getByText(/默认分支.*Commit/).waitFor();
      assert.equal(await commits.getAttribute("aria-expanded"), "true");
      await checkLink(
        page,
        report,
        "在 GitHub 查看更新代码记录",
        "author:orbit-pilot author-date:2026-04-13T10:00:01Z..2026-04-20T10:00:00Z",
        touch,
      );
      await hit(report, "提出改动 12 项", "Space");
      await breakdown(report, 3, 9, "项改动");
      await report.getByText(/PR.*包括草稿/).waitFor();
      const cohort = report.getByRole("group", { name: "本期提出的改动去向" });
      for (const text of ["已采纳 8 项", "尚未关闭 3 项", "已关闭未采纳 1 项"])
        await cohort.getByText(text, { exact: true }).waitFor();
      await hit(report, "获得采纳 9 项");
      assert.equal(await cohort.count(), 0);
      await report.getByText(/包括更早提出的改动/).waitFor();
      await breakdown(report, 2, 7, "项改动");
      await hit(report, "记录问题 6 条");
      await report.getByText(/Issue/).waitFor();
      await breakdown(report, 0, 6, "条记录");
      await hit(report, "近 30 天");
      await breakdown(report, 0, 27, "条记录");
      await report.getByText("比前 30 天少 5 项").waitFor();
      await hit(report, "近 90 天");
      await breakdown(report, 0, 79, "条记录");
      await report.getByText("一半用时不超过 54 分钟").waitFor();
      await hit(report, "刷新 GitHub 成果");
      await hit(page, "切换主题");
      const still = await position();
      await page.waitForTimeout(120);
      assert.equal(await position(), still);
      await hit(report, "收起活动详情");
      await split.waitFor({ state: "detached" });
      await hit(report, "记录问题 79 条");
      await hit(report, "记录问题 79 条", "Space");
      await split.waitFor({ state: "detached" });
      await checkLink(
        page,
        report,
        /查看提出已满 7 天/,
        "is:pr author:orbit-pilot is:open draft:false created:<=2026-04-13T10:00:00Z sort:created-asc",
        touch,
      );
      await hit(page, "侧边栏");
      await hit(page.locator("aside"), "塔台");
      await report.getByText("星辰大海").waitFor();
      await verify();
    },
  );
}

test("回放采纳航线可暂停和继续，手动定位会停止回放，减少动态效果时直接到达", async (step) => {
  const { page, report, hit, verify } = await launch(step, chromium, 1330, 860);
  const ship = report.getByTestId("shuttle");
  const frame = () => ship.evaluate((el) => el.style.transform);
  const latest = await frame();
  await hit(report, "回放采纳航线");
  assert.notEqual(await frame(), latest);
  await button(report, "暂停回放").waitFor();
  await report
    .getByRole("button", { name: /4\/15 18:00 采纳的 0 项/ })
    .waitFor();
  await hit(report, "暂停回放");
  const paused = await frame();
  await page.waitForTimeout(1550);
  assert.equal(await frame(), paused);
  await hit(report, "回放采纳航线");
  await hit(report, "上一时段");
  await button(report, "回放采纳航线").waitFor();
  assert.ok(await button(report, "上一时段").isDisabled());
  await page.emulateMedia({ reducedMotion: "no-preference" });
  // The platform dispatches the reduced-motion change on its next frame.
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  const before = await frame();
  await hit(report, "4/20 截止，采纳 3 项");
  await page.waitForFunction(
    (prev) => {
      const el = document.querySelector('[data-testid="shuttle"]');
      return el.style.transform !== prev[0] && el.style.transform !== prev[1];
    },
    [before, latest],
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForTimeout(160);
  assert.equal(await frame(), latest);
  await verify();
});

test("GitHub 失败可重试，切换周期过滤迟到响应，0 与不可用不同", async (step) => {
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
  await button(report, "更新代码 38 次").waitFor();
  for (const [mode, label] of [
    ["missing", "GitHub CLI 未安装"],
    ["login", "GitHub 未登录"],
    ["zero", "这段时间还没有改动获采纳"],
    ["large", "123,456"],
  ]) {
    await page.goto(preview + "?outcomes=" + mode);
    await report.getByText(label, { exact: true }).waitFor();
    if (mode === "zero") {
      assert.equal(await report.getByTestId("shuttle").count(), 0);
      await hit(report, "更新代码 0 次");
      await breakdown(report, 0, 0, "次提交");
      await report.getByText("目前没有等待采纳的改动").waitFor();
    }
    if (mode === "large") {
      await hit(report, "近 90 天");
      await hit(report, /^更新代码 /);
      await breakdown(report, 39506, 83950, "次提交");
      await hit(report, "收起活动详情");
      await report
        .getByTestId("flight")
        .getByText("1/30", { exact: true })
        .waitFor();
      await report.getByRole("button", { name: /采纳的 2052 项/ }).waitFor();
    }
    await verify();
  }
  for (const mode of ["slow", "slowtime"]) {
    await page.goto(preview + "?outcomes=" + mode);
    if (mode === "slowtime") await report.getByText(/正在核对/).waitFor();
    await hit(report, "近 30 天");
    await hit(report, "更新代码 146 次");
    await report.getByText("一半用时不超过 46 分钟").waitFor();
    await page.waitForTimeout(780);
    assert.ok(await button(report, "更新代码 146 次").isVisible());
    assert.equal(await report.getByText(/39 分钟/).count(), 0);
  }
  await verify();
});

test("提交、分布、用时或趋势不全时保留其他数字并可恢复，手机横屏能滚到底和返回", async (step) => {
  const { page, report, hit, verify } = await launch(
    step,
    webkit,
    667,
    375,
    "outcomes=partial",
  );
  await report.getByText("提交统计暂不可用，请刷新重试").waitFor();
  assert.ok(await button(report, "更新代码 — 次").isDisabled());
  await hit(report, "提出改动 12 项");
  await breakdown(report, 3, 9, "项改动");
  await page.waitForFunction(() => {
    const main = document.querySelector("main").getBoundingClientRect();
    return ["仓库分布", "本期提出的改动去向", "收起活动详情"].every((label) => {
      const box = document
        .querySelector('main [aria-label="' + label + '"]')
        .getBoundingClientRect();
      return box.top >= main.top - 1 && box.bottom <= main.bottom + 1;
    });
  });
  await hit(report, "收起活动详情");
  await report
    .getByRole("group", { name: "仓库分布" })
    .waitFor({ state: "detached" });
  await page.goto(preview + "?outcomes=unsplit");
  await hit(report, "更新代码 38 次");
  await report.getByText("仓库分布暂不可用，请刷新重试").waitFor();
  await report.getByText("38", { exact: true }).waitFor();
  await page.goto(preview + "?outcomes=notime");
  await report.getByText("用时记录不完整，暂不显示").waitFor();
  await hit(report, "重试采纳用时");
  await report.getByText("一半用时不超过 39 分钟").waitFor();
  await page.goto(preview + "?outcomes=noflow");
  await report.getByText("各时段记录暂未对齐，请刷新重试").waitFor();
  await button(report, "获得采纳 9 项").waitFor();
  await report.getByText("待处理记录暂不可用，请刷新重试").waitFor();
  assert.equal(await report.getByTestId("flight").count(), 0);
  await hit(page, "侧边栏");
  await hit(page.locator("aside"), "塔台");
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
      assert.equal(await dock.getAttribute("aria-selected"), "true");
      const fleet = sidebar.getByRole("tab", { name: "全舰队 6" });
      if (touch) await fleet.tap();
      else await fleet.press("Enter");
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
