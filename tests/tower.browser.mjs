import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

// Only the bundled offline fixture is used. The tower reads hosts, sessions
// and quotas from it and sends nothing anywhere.
const preview = new URL("../dist/demo.html", import.meta.url).href;
const button = (root, name) =>
  root.getByRole("button", { name, exact: typeof name === "string" }).first();

async function screen(step, engine, width, height, query = "") {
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
  page.on("pageerror", (error) => errors.push(error.message));
  // The tower must work without any network at all.
  await page.context().setOffline(true);
  page.setDefaultTimeout(5000);
  await page.goto(preview + query);
  const main = page.locator("main");
  const hit = async (locator) => {
    await locator.waitFor();
    if (touch) {
      await locator.scrollIntoViewIfNeeded();
      const box = await locator.boundingBox();
      assert.ok(
        box.width >= 44 && box.height >= 44,
        JSON.stringify({ box, target: String(locator) }),
      );
      await locator.tap();
    } else await locator.click();
  };
  const press = (name) => hit(button(main, name));
  const shown = async (locator) => {
    const box = await locator.boundingBox();
    assert.ok(
      box && box.y >= 0 && box.y + box.height <= height,
      String(locator),
    );
  };
  const kinds = () =>
    main
      .getByRole("region", { name: "先机" })
      .getByRole("group")
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("aria-label").split(" · ")[0]),
      );
  const verify = async () => {
    assert.ok(
      await main.evaluate(
        (node) =>
          node.scrollWidth <= node.clientWidth + 1 &&
          document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    assert.deepEqual(errors, []);
  };
  return { page, main, touch, hit, press, shown, kinds, verify };
}

for (const [engine, w, h] of [
  [chromium, 1440, 980],
  [webkit, 320, 640],
  [chromium, 812, 375],
]) {
  test(
    engine.name() +
      " " +
      w +
      "×" +
      h +
      " 先机打开会话、跳到燃料舱、展开收起，滚到底并能从侧栏回来",
    async (step) => {
      const { page, main, touch, press, shown, kinds, verify } = await screen(
        step,
        engine,
        w,
        h,
      );
      await main.getByText("2 件事需要马上处理", { exact: true }).waitFor();
      await main.getByText(/^4\/6 台主机在线 · 最近一次额度重置在/).waitFor();
      assert.deepEqual(await kinds(), [
        "异常",
        "额度",
        "等你",
        "上下文",
        "停滞",
      ]);
      // Each line points at one session or one reading, never a list.
      await press(/^打开会话 · 4 个会话在等你回答或确认/);
      assert.match(await page.locator("#target").innerText(), /agentId/);
      await button(page, /^模拟跳转/).click();
      await press(/^看燃料舱 · Claude Max 20x/);
      await shown(main.getByText("燃料舱", { exact: true }));
      await press("再看 4 条");
      assert.equal((await kinds()).length, 9);
      await press("收起");
      assert.equal((await kinds()).length, 5);
      const end = main
        .getByRole("region", { name: "项目动向" })
        .getByText("空闲 / 休眠", { exact: true });
      await end.scrollIntoViewIfNeeded();
      await shown(end);
      await verify();
      // A phone shows one surface at a time. The sidebar is the way back.
      if (touch && w < 750) {
        await button(page, "侧边栏").tap();
        await page
          .locator("aside")
          .getByRole("tab", { name: "全舰队 49" })
          .waitFor();
        await button(page.locator("aside"), "塔台").tap();
        await main.getByRole("region", { name: "先机" }).waitFor();
        assert.deepEqual(await kinds(), [
          "异常",
          "额度",
          "等你",
          "上下文",
          "停滞",
        ]);
      }
      await verify();
    },
  );
}

for (const [engine, w, h] of [
  [chromium, 1440, 980],
  [webkit, 375, 780],
]) {
  test(
    engine.name() + " " + w + " 主机离线和会话进展实时改写先机",
    async (step) => {
      const { page, main, press, kinds, verify } = await screen(
        step,
        engine,
        w,
        h,
      );
      const lead = (kind) =>
        main
          .getByRole("region", { name: "先机" })
          .getByLabel(new RegExp("^" + kind + " · "));
      await press("再看 4 条");
      await lead("主机").getByText("2 台主机未连接").waitFor();
      const quota = lead("额度").first();
      assert.match(
        await quota.getAttribute("aria-label"),
        /新会话可先交给构建机上的 Codex Pro，已用 58%/,
      );
      await button(page, "构建机离线").click();
      await lead("主机").getByText("3 台主机未连接").waitFor();
      await main.getByText(/^3\/6 台主机在线/).waitFor();
      // The plan with room is now suggested on a host that is still online.
      await page.waitForFunction(
        () =>
          ![...document.querySelectorAll('main [role="group"]')].some((node) =>
            /^额度 · .*交给构建机上的/.test(node.getAttribute("aria-label")),
          ),
      );
      await button(page, "构建机上线").click();
      await lead("主机").getByText("2 台主机未连接").waitFor();
      // A new question joins the waiting line; answering it takes it away.
      await button(page, "模拟进度").click();
      await lead("等你").getByText("5 个会话在等你回答或确认").waitFor();
      await button(page, "模拟进度").click();
      await lead("等你").getByText("4 个会话在等你回答或确认").waitFor();
      assert.equal((await kinds()).length, 9);
      await verify();
    },
  );
}

test("会话少时提醒写出具体会话，没有异常就不出现异常一行", async (step) => {
  const { main, kinds, verify } = await screen(
    step,
    chromium,
    1280,
    900,
    "?fleet=small",
  );
  await main.getByText("2 件事值得提前留意", { exact: true }).waitFor();
  assert.deepEqual(await kinds(), ["等你", "额度"]);
  await main
    .getByRole("region", { name: "先机" })
    .getByText("「帮我写一段一分钟的自我介绍视频脚本，先给结构」等你回答")
    .waitFor();
  await main
    .getByRole("region", { name: "项目动向" })
    .getByLabel(/^个人笔记 · 等你 1，近 1 小时 1，共 1 · 1 台主机/)
    .waitFor();
  await verify();
});
