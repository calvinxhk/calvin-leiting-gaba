import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium, webkit } from "playwright";

// Only the bundled offline fixture is used: its hosts report sample quotas
// and every sample session carries a sample reading.
const preview = new URL("../dist/demo.html", import.meta.url).href;
const button = (root, name) =>
  root.getByRole("button", { name, exact: typeof name === "string" }).first();

async function open(browser, options = {}, query = "") {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
    ...options,
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.setDefaultTimeout(5000);
  await page.goto(preview + query);
  return { page, errors };
}

for (const engine of [chromium, webkit]) {
  test(
    engine.name() + " 燃料条常驻塔台，燃料舱按主机显示额度并联动仪表",
    async (step) => {
      const browser = await engine.launch();
      step.after(() => browser.close());
      const { page, errors } = await open(browser);
      const main = page.locator("main");
      // The strip reads the tightest window first and names the deck.
      const strip = button(main, /^打开燃料舱 · Claude 5 小时 已用 96%/);
      await strip.waitFor();
      assert.match(
        await strip.getAttribute("aria-label"),
        /6 个会话上下文逼近上限$/,
      );
      const height = (await strip.boundingBox()).height;
      const radar = main.getByRole("tab", { name: "会话雷达" });
      const before = (await radar.boundingBox()).y;
      await strip.click();
      const fuel = main.getByRole("tab", { name: "燃料舱" });
      assert.equal(await fuel.getAttribute("aria-selected"), "true");
      await button(main, /^收起燃料舱/).waitFor();
      // Opening the deck moves nothing above it.
      assert.equal((await radar.boundingBox()).y, before);
      // Two hosts share the Team plan and two the Codex plan: one gauge each.
      for (const plan of ["Max 20x", "Team 5x", "Pro"])
        assert.equal(await main.getByText(plan, { exact: true }).count(), 1);
      await main
        .getByText(
          "Codex · Mac mini · office：登录已过期，请在这台主机上重新登录",
        )
        .waitFor();
      // The gauge reads the window closest to its limit until another one
      // is pointed at.
      const session = button(
        main,
        /^5 小时，已用 96%，.*照此速度 9 分钟后用完$/,
      );
      const weekly = button(main, /^每周，已用 72%，.*勉强撑到重置$/);
      const readout = (name) => main.getByText(name, { exact: true }).count();
      await session.waitFor();
      // The strip, the window's own row and the gauge all read 96%.
      assert.equal(await readout("96%"), 3);
      assert.equal(await readout("72%"), 1);
      await weekly.hover();
      await page.waitForFunction(
        () =>
          [...document.querySelectorAll("main *")].filter(
            (node) => node.textContent === "72%" && node.children.length < 2,
          ).length === 2,
      );
      assert.equal(await readout("96%"), 2);
      await page.mouse.move(2, 2);
      // A press keeps the window on the gauge after the pointer leaves.
      await weekly.click();
      await page.mouse.move(2, 2);
      assert.equal(await weekly.getAttribute("aria-selected"), "true");
      await weekly.click();
      await page.mouse.move(2, 2);
      assert.equal(await weekly.getAttribute("aria-selected"), "false");
      // Watching one host narrows the deck to the plans signed in there.
      await button(main, /^只看主机 设计工作站 /).click();
      await button(main, /^收起燃料舱 · Claude 5 小时 已用 96%/).waitFor();
      assert.equal(await main.getByText("Team 5x", { exact: true }).count(), 0);
      assert.equal(await main.getByText("Pro", { exact: true }).count(), 0);
      await main.getByText("额外用量", { exact: true }).waitFor();
      await main.getByText("已用 $18.40 / $50.00", { exact: true }).waitFor();
      await button(main, /^只看主机 设计工作站 /).click();
      // A bar in the context bay opens its session.
      const bar = button(main, /^打开会话 .+ · 上下文 93%$/);
      await bar.hover();
      await main.getByText(/^93% · 186k \/ 200k$/).waitFor();
      await bar.click();
      assert.match(await page.locator("#target").innerText(), /agentId/);
      await button(main, "刷新额度").click();
      await main.getByText(/额度与用量 · 刚刚更新/).waitFor();
      // The strip toggles the deck, and the tabs leave it as well.
      await button(main, /^收起燃料舱/).click();
      assert.equal(await radar.getAttribute("aria-selected"), "true");
      assert.equal(
        (await button(main, /^打开燃料舱/).boundingBox()).height,
        height,
      );
      assert.deepEqual(errors, []);
    },
  );
}

test("侧栏底部的额度行和输入框上方的用量胶囊都能打开读数，并通往塔台", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const { page, errors } = await open(browser);
  await page.getByText("侧边栏", { exact: true }).click();
  const row = page.getByRole("button", { name: "额度", exact: true });
  await row.waitFor();
  await page.locator(".native").getByText("Claude 5 小时").waitFor();
  await row.click();
  const popover = page.locator("#popover");
  await button(popover, /^5 小时，已用 79%/).waitFor();
  // A popover lists the two windows on each gauge and nothing else.
  assert.equal(await popover.getByText("每周 · Fable").count(), 0);
  assert.equal(await popover.getByText("本会话上下文").count(), 0);
  await button(popover, "在塔台查看燃料舱").click();
  await page.locator("main").getByText("塔台", { exact: true }).waitFor();
  assert.equal(await popover.count(), 0);
  // The pill follows the session whose tab is open.
  await page.getByText("侧边栏", { exact: true }).click();
  await button(page.locator("aside"), /^会话 数据同步/).click();
  const pill = page.locator(".composer button");
  await pill.waitFor();
  const label = await pill.getAttribute("aria-label");
  assert.match(
    label,
    /^上下文已用 \d+% · [\d.]+k \/ 200k，Claude 5 小时已用 79%$/,
  );
  assert.match(await pill.innerText(), /^上下文 \d+%$/);
  await pill.click();
  await popover.getByText("本会话上下文").waitFor();
  await popover.getByText("最近一轮").waitFor();
  // Only this session's own host is listed.
  assert.equal(await popover.getByText("Max 20x").count(), 0);
  await popover.getByText("Team 5x").waitFor();
  assert.deepEqual(errors, []);
});

test("主机不上报额度时不占底部一行，燃料条只读上下文，燃料舱说明原因", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const { page, errors } = await open(browser, {}, "?quota=0");
  const main = page.locator("main");
  const strip = button(main, /^打开燃料舱 · 6 个会话上下文逼近上限$/);
  await strip.waitFor();
  await strip.click();
  await main
    .getByText(
      "这些主机没有上报额度。读取额度需要主机运行 Paseo 0.21 或更新的版本。",
    )
    .waitFor();
  await main.getByText("最近一轮 token").waitFor();
  // The session's own reading still has its pill.
  await page.getByText("侧边栏", { exact: true }).click();
  assert.match(
    await page.locator(".composer button").getAttribute("aria-label"),
    /^上下文已用 \d+% · [\d.]+k \/ 200k$/,
  );
  assert.equal(
    await page.getByRole("button", { name: "额度", exact: true }).count(),
    0,
  );
  assert.deepEqual(errors, []);
});

test("手机上燃料条一行可点，燃料舱在抽屉里打开", async (step) => {
  const browser = await webkit.launch();
  step.after(() => browser.close());
  const { page, errors } = await open(browser, {
    viewport: { width: 375, height: 760 },
    hasTouch: true,
    isMobile: true,
  });
  const main = page.locator("main");
  const strip = button(main, /^打开燃料舱 · Claude 5 小时 已用 96%/);
  await strip.waitFor();
  const box = await strip.boundingBox();
  assert.ok(box.height >= 44 && box.height < 60, String(box.height));
  await strip.tap();
  const sheet = page.getByRole("dialog", { name: "燃料舱" });
  await sheet.getByText("额度与用量 · 刚刚更新").waitFor();
  // The sheet carries the name, so the deck does not repeat it.
  assert.equal(await sheet.getByText("燃料舱", { exact: true }).count(), 1);
  const weekly = button(sheet, /^每周，已用 72%/);
  await weekly.scrollIntoViewIfNeeded();
  await weekly.tap();
  assert.equal(await weekly.getAttribute("aria-selected"), "true");
  await sheet.getByText("上下文", { exact: true }).scrollIntoViewIfNeeded();
  await sheet.getByText("6 个会话逼近上限").waitFor();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  assert.deepEqual(errors, []);
});

test("同一主机切换 Codex 和 Claude 时，胶囊只提示当前提供方的额度", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const { page, errors } = await open(browser, {}, "?fleet=small");
  await page.getByText("侧边栏", { exact: true }).click();
  const aside = page.locator("aside");
  const composer = page.locator(".composer");
  await aside.getByRole("tab", { name: /^航行中/ }).click();
  await button(aside, /^会话 看一下 PR/).click();
  await button(composer, /^上下文已用 .+，Codex 每周已用 58%$/).waitFor();
  await aside.getByRole("tab", { name: /^已靠港/ }).click();
  await button(aside, /^会话 侧栏视觉优化/).click();
  await button(composer, /^上下文已用 .+，Claude 5 小时已用 79%$/).waitFor();
  assert.deepEqual(errors, []);
});

for (const [engine, width, height, touch] of [
  [chromium, 1440, 900, false],
  [webkit, 375, 812, true],
  [chromium, 812, 375, true],
  [chromium, 1180, 820, true],
  [webkit, 320, 568, true],
]) {
  test(
    engine.name() +
      " " +
      width +
      "×" +
      height +
      " 额度弹窗能滚到底，刷新与塔台入口始终可点",
    async (step) => {
      const browser = await engine.launch();
      step.after(() => browser.close());
      const { page, errors } = await open(browser, {
        viewport: { width, height },
        hasTouch: touch,
        isMobile: touch,
      });
      await page.getByText("侧边栏", { exact: true }).click();
      await button(page, "额度").click();
      const pop = page.locator("#popover");
      const list = pop.getByTestId("quota-list");
      const actions = pop.getByTestId("quota-actions");
      const refresh = button(pop, "刷新额度");
      const jump = button(pop, "在塔台查看燃料舱");
      await pop.getByText(/登录已过期/).waitFor({ state: "attached" });
      const fixed = await actions.boundingBox();
      const bounds = await pop.boundingBox();
      assert.ok(
        bounds.y >= 0 &&
          bounds.y + bounds.height <= height &&
          bounds.height <= 442,
        JSON.stringify(bounds),
      );
      for (const target of [refresh, jump]) {
        const box = await target.boundingBox();
        assert.ok(
          box.x >= bounds.x &&
            box.x + box.width <= bounds.x + bounds.width + 1 &&
            box.y + box.height <= bounds.y + bounds.height,
          JSON.stringify({ bounds, box }),
        );
        if (touch) assert.ok(box.height >= 44);
      }
      await list.evaluate((node) => (node.scrollTop = node.scrollHeight));
      const last = await pop.getByText(/登录已过期/).boundingBox();
      assert.ok(
        last.y + last.height <= fixed.y && last.y >= bounds.y,
        JSON.stringify({ last, fixed, bounds }),
      );
      assert.deepEqual(await actions.boundingBox(), fixed);
      if (touch) {
        await refresh.tap();
        await jump.tap();
      } else {
        await refresh.click();
        await jump.click();
      }
      await pop.waitFor({ state: "detached" });
      // A landscape phone may keep its sidebar alongside a narrow tower.
      const main = page.locator("main");
      if (touch && (await main.boundingBox()).width < 750) {
        const sheet = page.getByRole("dialog", { name: "燃料舱" });
        await sheet.getByText("上下文", { exact: true }).waitFor();
      } else {
        await button(main, /^收起燃料舱/).waitFor();
      }
      assert.deepEqual(errors, []);
    },
  );
}
