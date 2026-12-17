import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { build } from "esbuild";

const preview = new URL("../dist/demo.html", import.meta.url).href;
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
      const { page, report, main, hit, verify } = await launch(
        step,
        engine,
        w,
        h,
      );
      await report.getByText("代码提交 38 / 50").waitFor();
      await report.getByRole("img", { name: "土星航线" }).waitFor();
      const shuttle = report.getByTestId("shuttle");
      const frame = () => shuttle.evaluate((el) => el.style.transform);
      const start = await frame();
      assert.equal(await report.getByTestId("waypoint").count(), 3);
      await hit(report, "发起 PR 12 · 火星", "Space");
      await report.getByText("发起 PR 12 / 20").waitFor();
      await report.getByRole("img", { name: "火星航线" }).waitFor();
      assert.notEqual(await frame(), start);
      assert.equal(await report.getByTestId("waypoint").count(), 2);
      await hit(report, "合并 PR 9 · 木星");
      await report.getByText("合并 PR 9 / 10").waitFor();
      await hit(report, "解决 Issue 6 · 海王星");
      await report.getByText("解决 Issue 6 / 10").waitFor();
      await hit(report, "近 30 天");
      await report.getByText("解决 Issue 27 / 50").waitFor();
      await hit(report, "近 90 天");
      await report.getByText("解决 Issue 79 / 100").waitFor();
      await hit(report, "近 7 天");
      await report.getByText("解决 Issue 6 / 10").waitFor();
      await hit(report, "刷新 GitHub 成果");
      await hit(page, "切换主题");
      const still = await frame();
      await page.waitForTimeout(115);
      assert.equal(await frame(), still);
      const end = main
        .getByRole("region", { name: "项目动向" })
        .getByText("空闲 / 休眠", { exact: true });
      await end.scrollIntoViewIfNeeded();
      await hit(page, "侧边栏");
      await hit(page.locator("aside"), "塔台");
      await report.getByText("星辰大海").waitFor();
      await verify();
    },
  );
}

test("航线启用动效时沿航迹飞行，开启减少动态效果后停在准确进度", async (step) => {
  const { page, report, verify } = await launch(step, chromium, 1330, 860);
  const ship = report.getByTestId("shuttle");
  await report.getByText("代码提交 38 / 50").waitFor();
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
  await report.getByText("代码提交 38 / 50").waitFor();
  for (const [mode, label] of [
    ["missing", "GitHub CLI 未安装"],
    ["login", "GitHub 未登录"],
    ["zero", "代码提交 0 / 1"],
    ["large", "123,456"],
  ]) {
    await page.goto(preview + "?outcomes=" + mode);
    await report.getByText(label, { exact: true }).waitFor();
    await verify();
  }
  await page.goto(preview + "?outcomes=slow");
  await hit(report, "近 30 天");
  await report.getByText("代码提交 146 / 200").waitFor();
  await page.waitForTimeout(550);
  assert.ok(await report.getByText("代码提交 146 / 200").isVisible());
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

test("离线解码三条 MP3 均为单声道普通话短句，非静音且未削波", async (step) => {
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
