import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium, webkit } from "playwright";
import { flat, seed } from "./open-projects.mjs";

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
  await page.context().setOffline(true);
  if (!query.includes("fleet=small")) await seed(page, flat("设计系统"));
  await page.goto(preview + query);
  return { page, errors };
}

async function inView(page, locator) {
  const box = await locator.boundingBox();
  const { height } = page.viewportSize();
  assert.ok(box && box.y >= 0 && box.y + box.height <= height, String(locator));
}

for (const engine of [chromium, webkit]) {
  test(
    engine.name() + " 燃料舱常驻塔台，同一套餐只出一块仪表，仪表随窗口联动",
    async (step) => {
      const browser = await engine.launch();
      step.after(() => browser.close());
      const { page, errors } = await open(browser);
      const main = page.locator("main");
      await main.getByText("燃料舱", { exact: true }).waitFor();
      // The deck has no strip or tab in front of it any more.
      assert.equal(await button(main, /^打开燃料舱/).count(), 0);
      assert.equal(await main.getByRole("tab").count(), 0);
      // The title shows before the first readings arrive.
      await main.getByText("Max 20x", { exact: true }).waitFor();
      // Two hosts share the Team plan and two the Codex plan: one gauge each.
      for (const plan of ["Max 20x", "Team 5x", "Pro"])
        assert.equal(await main.getByText(plan, { exact: true }).count(), 1);
      assert.equal(
        await main.getByText("登录已过期", { exact: true }).count(),
        0,
      );
      await button(main, "已用尽或不可用 · 1").click();
      await main
        .getByText("Codex · Mac mini · office", { exact: true })
        .waitFor();
      await main.getByText("登录已过期", { exact: true }).waitFor();
      await main.getByText("额外用量", { exact: true }).waitFor();
      await main.getByText("剩余 $31.60 / $50.00", { exact: true }).waitFor();
      // The gauge reads the window closest to its limit until another one
      // is pointed at.
      const session = button(main, /^5 小时，剩余 4%，.*预计 9 分钟后用尽$/);
      const weekly = button(main, /^每周，剩余 28%，.*预计接近上限$/);
      const readout = (name) => main.getByText(name, { exact: true }).count();
      await session.waitFor();
      assert.equal(await readout("4%"), 1);
      assert.equal(await readout("剩余 4%"), 1);
      assert.equal(await readout("28%"), 0);
      await weekly.hover();
      await main.getByText("28%", { exact: true }).waitFor();
      assert.equal(await readout("4%"), 0);
      await page.mouse.move(2, 2);
      // A press keeps the window on the gauge after the pointer leaves.
      await weekly.click();
      await page.mouse.move(2, 2);
      assert.equal(await weekly.getAttribute("aria-selected"), "true");
      await weekly.click();
      await page.mouse.move(2, 2);
      assert.equal(await weekly.getAttribute("aria-selected"), "false");
      // A bar in the context bay opens its session.
      const bar = button(main, /^打开会话 .+ · 上下文剩余 7%$/);
      await bar.hover();
      await main.getByText(/^7% · 14\.0k \/ 200k$/).waitFor();
      await bar.click();
      assert.match(await page.locator("#target").innerText(), /agentId/);
      await button(main, "刷新燃料").click();
      await main.getByText(/剩余燃料 · 刚刚更新/).waitFor();
      // The quota line among the leads jumps down to the same deck.
      await page.mouse.wheel(0, -5000);
      await button(main, /^看燃料舱 · Claude Max 20x/).click();
      await inView(page, main.getByText("燃料舱", { exact: true }));
      assert.deepEqual(errors, []);
    },
  );
}

test("侧栏底部的燃料行和输入框上方的用量胶囊都能打开读数，并通往塔台", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const { page, errors } = await open(browser);
  await page.getByText("侧边栏", { exact: true }).click();
  const row = page.getByRole("button", { name: "燃料", exact: true });
  await row.waitFor();
  await page.locator(".native").getByText("Codex 每周").waitFor();
  await row.click();
  const popover = page.locator("#popover");
  await button(popover, /^5 小时，剩余 21%/).waitFor();
  // The brief opens on primary periods, with model details one tap away.
  assert.equal(await popover.getByText("每周 · Fable").count(), 0);
  assert.equal(await popover.getByText("本会话上下文剩余").count(), 0);
  await button(popover, "显示其他周期").click();
  await popover.getByText("每周 · Fable").waitFor();
  await button(popover, "收起其他周期").click();
  await button(popover, "在塔台查看燃料舱").click();
  await page.locator("main").getByText("塔台", { exact: true }).waitFor();
  await inView(page, page.locator("main").getByText("燃料舱", { exact: true }));
  assert.equal(await popover.count(), 0);
  // The pill follows the session whose tab is open.
  await page.getByText("侧边栏", { exact: true }).click();
  await button(page.locator("aside"), /^会话 数据同步/).click();
  const pill = page.locator(".composer button");
  await pill.waitFor();
  const label = await pill.getAttribute("aria-label");
  assert.match(
    label,
    /^上下文剩余 \d+% · [\d.]+k \/ 200k，Claude 5 小时 剩余 21%$/,
  );
  assert.match(await pill.innerText(), /^上下文剩余 \d+%$/);
  await pill.click();
  await popover.getByText("本会话上下文剩余").waitFor();
  await popover.getByText("最近一轮").waitFor();
  // Only this session's own host is listed.
  assert.equal(await popover.getByText("Max 20x").count(), 0);
  await popover.getByText("Team 5x").waitFor();
  await popover.getByText("提供方余量（仅供参考）").waitFor();
  assert.deepEqual(errors, []);
});

test("主机不上报燃料时不占底部一行，燃料舱说明原因，上下文照常读取", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const { page, errors } = await open(browser, {}, "?quota=0");
  const main = page.locator("main");
  await main.getByText("燃料读取失败").waitFor();
  await main.getByText("最近一轮 token").waitFor();
  // Nothing to forecast about plans that report nothing.
  const leads = await main
    .getByRole("region", { name: "先机" })
    .getByRole("group")
    .evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("aria-label").split(" · ")[0]),
    );
  assert.ok(!leads.includes("燃料") && leads.includes("上下文"), String(leads));
  // The session's own reading still has its pill.
  await page.getByText("侧边栏", { exact: true }).click();
  assert.match(
    await page.locator(".composer button").getAttribute("aria-label"),
    /^上下文剩余 \d+% · [\d.]+k \/ 200k$/,
  );
  assert.equal(
    await page.getByRole("button", { name: "燃料", exact: true }).count(),
    0,
  );
  assert.deepEqual(errors, []);
});

test("手机上燃料舱排在提醒下方，从提醒跳过去后仪表可点、上下文可读", async (step) => {
  const browser = await webkit.launch();
  step.after(() => browser.close());
  const { page, errors } = await open(browser, {
    viewport: { width: 375, height: 760 },
    hasTouch: true,
    isMobile: true,
  });
  const main = page.locator("main");
  const jump = button(main, /^看燃料舱 · Claude Max 20x/);
  await jump.waitFor();
  const box = await jump.boundingBox();
  assert.ok(box.height >= 44 && box.width >= 44, JSON.stringify(box));
  await jump.tap();
  const title = main.getByText("燃料舱", { exact: true });
  await inView(page, title);
  await main.getByText("剩余燃料 · 刚刚更新").waitFor();
  const weekly = button(main, /^每周，剩余 28%/);
  await weekly.scrollIntoViewIfNeeded();
  await weekly.tap();
  assert.equal(await weekly.getAttribute("aria-selected"), "true");
  await main.getByText("6 个会话逼近上限").scrollIntoViewIfNeeded();
  await inView(page, main.getByText("6 个会话逼近上限"));
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  assert.deepEqual(errors, []);
});

test("同一主机切换 Codex 和 Claude 时，胶囊只提示当前提供方的燃料", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const { page, errors } = await open(browser, {}, "?fleet=small");
  await page.getByText("侧边栏", { exact: true }).click();
  const aside = page.locator("aside");
  const composer = page.locator(".composer");
  await aside.getByRole("tab", { name: /^航行中/ }).click();
  await button(aside, /^会话 看一下 PR/).click();
  await button(
    composer,
    /^上下文剩余 .+，Codex 每周 剩余 42%，点数余额 38,640 点$/,
  ).waitFor();
  await aside.getByRole("tab", { name: /^已靠港/ }).click();
  await button(aside, /^会话 侧栏视觉优化/).click();
  await button(composer, /^上下文剩余 .+，Claude 5 小时 剩余 21%$/).waitFor();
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
      " 燃料弹窗能滚到底，刷新与塔台入口始终可点",
    async (step) => {
      const browser = await engine.launch();
      step.after(() => browser.close());
      const { page, errors } = await open(browser, {
        viewport: { width, height },
        hasTouch: touch,
        isMobile: touch,
      });
      await page.getByText("侧边栏", { exact: true }).click();
      await button(page, "燃料").click();
      const pop = page.locator("#popover");
      const list = pop.getByTestId("quota-list");
      const actions = pop.getByTestId("quota-actions");
      const refresh = button(pop, "刷新燃料");
      const jump = button(pop, "在塔台查看燃料舱");
      const expired = button(pop, "已用尽或不可用 · 1");
      if (touch) await expired.tap();
      else await expired.click();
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
      // The tower opens scrolled to its deck, phone or desktop alike.
      const main = page.locator("main");
      await main.getByRole("region", { name: "先机" }).waitFor();
      await page.waitForFunction(() => {
        const title = [...document.querySelectorAll("main *")].find(
          (node) => node.textContent === "燃料舱" && !node.children.length,
        );
        const box = title?.getBoundingClientRect();
        return box && box.top >= 0 && box.bottom <= innerHeight;
      });
      assert.deepEqual(errors, []);
    },
  );
}

for (const [engine, width, height] of [
  [chromium, 1280, 870],
  [webkit, 320, 625],
  [chromium, 812, 375],
]) {
  test(
    engine.name() +
      " " +
      width +
      " 混合套餐、数字周期、余量与重置排序、触控上下文明细",
    async (step) => {
      const browser = await engine.launch();
      step.after(() => browser.close());
      const touch = width < 1000;
      const { page, errors } = await open(
        browser,
        { viewport: { width, height }, hasTouch: touch, isMobile: touch },
        "?quota=mixed",
      );
      const hit = async (element) => {
        await element.waitFor();
        await element.scrollIntoViewIfNeeded();
        if (!touch) return element.press("Enter");
        const box = await element.boundingBox();
        assert.ok(box.width >= 44 && box.height >= 44, JSON.stringify(box));
        await element.tap();
      };
      await button(page, "侧边栏").click();
      const footer = page.locator("aside");
      await hit(button(footer, "Codex 每周 剩余 42% · 38,640 点"));
      const pop = page.locator("#popover");
      const first = () =>
        pop
          .getByRole("button", { name: /，剩余 / })
          .first()
          .getAttribute("aria-label");
      await pop.getByText("Pro", { exact: true }).waitFor();
      assert.match(await first(), /^5 小时，剩余 66%/);
      assert.equal(await pop.getByText("登录已过期").count(), 0);
      assert.equal(await pop.getByText("旧周期").count(), 0);
      assert.equal(await pop.getByText("10", { exact: true }).count(), 0);
      assert.equal(await pop.getByText("套餐 10", { exact: true }).count(), 1);
      await pop.getByText("剩余 30 次 / 80 次").waitFor();
      await hit(button(pop, "最早重置"));
      assert.match(await first(), /^周期 10，剩余 10%/);
      const numeric = button(pop, /^周期 10，剩余 10%/);
      await hit(numeric);
      assert.equal(await numeric.getAttribute("aria-expanded"), "true");
      assert.equal(await numeric.getByText(/已用/).count(), 0);
      assert.equal(await numeric.getByText(/重置$/).count(), 2);
      await numeric.getByText(/重置$/).last().waitFor();
      await hit(button(pop, "剩余最多"));
      assert.match(await first(), /^5 小时，剩余 66%/);
      await hit(button(pop, "已用尽或不可用 · 3"));
      await pop.getByText("登录已过期").waitFor();
      await pop.getByText("重置后待更新").waitFor();
      await button(pop, /^每周，剩余 0%/).waitFor();
      await hit(button(pop, "在塔台查看燃料舱"));
      const main = page.locator("main");
      await main.getByText("燃料舱", { exact: true }).waitFor();
      await hit(button(main, /^上下文明细 · /));
      await hit(button(main, /^更多会话 · 还有/));
      const targets = main.getByRole("button", {
        name: /^打开会话 .+ · 上下文剩余 \d+% · /,
      });
      assert.equal(await targets.count(), 20);
      await hit(targets.last());
      assert.match(await page.locator("#target").innerText(), /agentId/);
      await button(page, /^模拟跳转/).click();
      await hit(button(main, "收起上下文明细"));
      assert.equal(await targets.count(), 0);
      const cost = main.getByText(/^费用估算 .* · 仅含 \d+ 个上报费用的会话$/);
      assert.equal(await cost.count(), 0);
      assert.equal(await main.getByText(/^缓存命中率 /).count(), 0);
      await hit(button(main, "展开最近一轮 token"));
      await main.getByText(/^缓存命中率 /).waitFor();
      await cost.waitFor();
      await hit(button(main, "收起最近一轮 token"));
      await cost.waitFor({ state: "detached" });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      assert.deepEqual(errors, []);
    },
  );
}

test("全部失效时直接列出原因和刷新，有余额时底栏优先显示实际单位", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const { page, errors } = await open(browser, {}, "?quota=expired");
  await button(page, "侧边栏").click();
  await button(page.locator("aside"), "已用尽").click();
  const pop = page.locator("#popover");
  await pop.getByText("登录已过期").waitFor();
  await pop.getByText("重置后待更新").waitFor();
  await button(pop, "刷新燃料").click();
  assert.equal(await button(pop, "剩余最多").count(), 0);
  await page.goto(preview + "?quota=balance");
  await button(page, "侧边栏").click();
  await button(page.locator("aside"), "Codex 剩余 30 次 / 80 次").click();
  await pop.getByText("按次付费").waitFor();
  assert.deepEqual(errors, []);
});

for (const [engine, width, height] of [
  [chromium, 1440, 920],
  [webkit, 320, 620],
  [chromium, 812, 375],
]) {
  test(
    engine.name() +
      " " +
      width +
      " Codex 周燃料与点数同时可读，周额度用尽仍可查点数",
    async (step) => {
      const browser = await engine.launch();
      step.after(() => browser.close());
      const touch = width < 1000;
      const { page, errors } = await open(
        browser,
        { viewport: { width, height }, hasTouch: touch, isMobile: touch },
        "?quota=weekly",
      );
      const hit = async (locator) =>
        touch ? locator.tap() : locator.press("Enter");
      const main = page.locator("main");
      const aside = page.locator("aside");
      const pop = page.locator("#popover");
      for (const left of [10, 0]) {
        if (!left) await page.goto(preview + "?quota=extra");
        await hit(button(page, "侧边栏"));
        const amount = button(
          aside,
          left ? "Codex 每周 剩余 10% · 38,640 点" : "Codex 剩余 38,640 点",
        );
        await amount.waitFor();
        const rect = await amount.boundingBox();
        assert.ok(
          rect.x + rect.width <= width &&
            rect.width >= 44 &&
            (!touch || rect.height >= 44),
        );
        assert.ok(
          await amount.evaluate(
            (el) =>
              el.scrollWidth <= el.clientWidth + 1 &&
              [...el.querySelectorAll("*")].every(
                (child) =>
                  !child.clientWidth ||
                  child.scrollWidth <= child.clientWidth + 1,
              ),
          ),
        );
        if (touch)
          assert.ok(
            (await button(aside, "燃料").boundingBox()).height <= 46,
            "侧栏燃料入口保持单行",
          );
        await hit(amount);
        await pop.getByText("点数余额", { exact: true }).waitFor();
        await pop.getByText("38,640 点", { exact: true }).waitFor();
        const period = button(pop, new RegExp("^每周，剩余 " + left + "%"));
        const track = period.getByTestId("reserve-track");
        const ratio = await track.evaluate(
          (el) =>
            el.firstElementChild.getBoundingClientRect().width /
            el.getBoundingClientRect().width,
        );
        assert.ok(Math.abs(ratio - left / 100) < 0.01, String(ratio));
        assert.equal(await pop.getByText(/已用尽或不可用/).count(), 0);
        await hit(button(pop, "在塔台查看燃料舱"));
        const gauge = main.getByRole("progressbar", { name: "每周剩余燃料" });
        await gauge.waitFor();
        assert.equal(await gauge.getAttribute("aria-valuenow"), String(left));
        assert.equal(
          await main.getByText("点数余额", { exact: true }).count(),
          1,
        );
        await main.getByText("38,640 点", { exact: true }).first().waitFor();
      }
      assert.deepEqual(errors, []);
    },
  );
}

// Most Codex plans only have a weekly quota. A 0 credit pool beside a full
// week must not read like an empty tank, in the sidebar, popover or deck.
for (const [engine, width, height] of [
  [chromium, 1440, 920],
  [webkit, 320, 620],
  [chromium, 812, 375],
]) {
  test(
    engine.name() + " " + width + " 没买点数时只显示周额度，不出现 0 点",
    async (step) => {
      const browser = await engine.launch();
      step.after(() => browser.close());
      const touch = width < 1000;
      const { page, errors } = await open(
        browser,
        { viewport: { width, height }, hasTouch: touch, isMobile: touch },
        "?quota=unbought",
      );
      const hit = async (locator) =>
        touch ? locator.tap() : locator.press("Enter");
      const main = page.locator("main");
      const pop = page.locator("#popover");
      await hit(button(page, "侧边栏"));
      const amount = button(page.locator("aside"), "Codex 每周 剩余 100%");
      await amount.waitFor();
      await hit(amount);
      await button(pop, /^每周，剩余 100%/).waitFor();
      assert.equal(await pop.getByText("点数余额", { exact: true }).count(), 0);
      assert.equal(await pop.getByText(/^0 点$/).count(), 0);
      await hit(button(pop, "在塔台查看燃料舱"));
      await main.getByRole("progressbar", { name: "每周剩余燃料" }).waitFor();
      assert.equal(
        await main.getByText("点数余额", { exact: true }).count(),
        0,
      );
      assert.equal(await main.getByText(/0 点/).count(), 0);
      assert.deepEqual(errors, []);
    },
  );
}

for (const engine of [chromium, webkit]) {
  const phone = engine === webkit;
  test(
    engine.name() + " 燃料显示范围可多选、只看一台和恢复，长标签与余量保持单行",
    async (step) => {
      const browser = await engine.launch();
      step.after(() => browser.close());
      const { page, errors } = await open(
        browser,
        {
          viewport: phone
            ? { width: 320, height: 640 }
            : { width: 1280, height: 900 },
          hasTouch: phone,
          isMobile: phone,
        },
        "?quota=hosts&fleet=small",
      );
      const hit = async (target) => {
        await target.scrollIntoViewIfNeeded();
        if (!phone) return target.press("Enter");
        const box = await target.boundingBox();
        assert.ok(
          box.height >= 44 && box.width >= 44,
          String(target) + JSON.stringify(box),
        );
        await target.tap();
      };
      const single = async (target) => {
        await target.waitFor();
        assert.ok(
          await target.evaluate((el) => {
            const line = parseFloat(getComputedStyle(el).lineHeight);
            return (
              el.clientHeight <= line + 1 &&
              el.scrollWidth <= el.clientWidth + 1
            );
          }),
          String(target),
        );
      };
      const side = page.locator("aside");
      const pop = page.locator("#popover");
      const deck = page.getByRole("region", { name: "燃料舱" });
      const footer = side.locator(".native-row").last();
      const value = (text) => footer.getByText(text, { exact: true });
      const fullPlan = "self_serve_business_preview_lite";
      const host = (name) => pop.getByRole("checkbox", { name, exact: true });
      await hit(button(page, "侧边栏"));
      await single(value("Claude 5 小时"));
      await single(value("剩余 97%"));
      assert.ok(
        Math.abs(
          (await value("Claude 5 小时").boundingBox()).y -
            (await value("剩余 97%").boundingBox()).y,
        ) < 4,
      );
      await hit(button(footer, "燃料"));
      await single(pop.getByText("Business", { exact: true }));
      await pop
        .getByText("preview.studio@example.org", { exact: true })
        .waitFor();
      assert.equal(await pop.getByText(fullPlan).count(), 0);
      await hit(button(pop, "查看完整套餐名 Business"));
      const full = pop.getByText(fullPlan, { exact: true });
      await full.waitFor();
      assert.ok(
        await full.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      );
      await hit(button(pop, "收起完整套餐名 Business"));
      await hit(button(pop, "燃料显示范围"));
      await hit(button(pop, "只看主机 Mac mini"));
      assert.equal(await host("Mac mini").getAttribute("aria-checked"), "true");
      assert.equal(await host("构建机").getAttribute("aria-checked"), "false");
      await single(value("剩余 42%"));
      if (phone) await hit(host("构建机"));
      else await host("构建机").press("Space");
      await single(value("剩余 97%"));
      await hit(host("构建机"));
      if (phone) await page.setViewportSize({ width: 667, height: 375 });
      await hit(button(pop, "只看提供方 Codex"));
      await hit(button(pop, "完成"));
      await pop.getByText("只看 Mac mini · Codex", { exact: true }).waitFor();
      await single(value("剩余 42%"));
      assert.equal(await pop.getByText("Business", { exact: true }).count(), 0);
      assert.equal(await pop.getByText("Team 5x", { exact: true }).count(), 0);
      assert.ok(
        await pop
          .getByTestId("quota-list")
          .evaluate(
            (el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollTop < 2,
          ),
      );
      await hit(button(pop, "在塔台查看燃料舱"));
      await deck.getByText("pilot@example.org").waitFor();
      assert.equal(await deck.getByText("Business").count(), 0);
      assert.equal(await button(page.locator("main"), "查看燃料").count(), 0);
      await button(deck, /^每周，剩余 42%/).waitFor();
      // Focus the first available control on reload. Measuring the deck
      // must not replace that button while its readings are arriving.
      await page.addInitScript(() => {
        const ready = new MutationObserver(() => {
          const filter = document.querySelector(
            '[aria-label="燃料舱"] [aria-label="燃料显示范围"]',
          );
          if (!filter) return;
          ready.disconnect();
          filter.focus({ preventScroll: true });
        });
        ready.observe(document, { childList: true, subtree: true });
      });
      await page.reload();
      await deck.getByText("只看 Mac mini · Codex", { exact: true }).waitFor();
      await button(deck, /^每周，剩余 42%/).waitFor();
      const filter = button(deck, "燃料显示范围");
      assert.ok(await filter.evaluate((el) => el === document.activeElement));
      await hit(filter);
      await hit(button(deck, "恢复全部"));
      await hit(button(deck, "完成"));
      await button(deck, /^5 小时，剩余 97%/).waitFor();
      await single(deck.getByText("Business", { exact: true }));
      await hit(button(page, "侧边栏"));
      await single(value("剩余 97%"));
      assert.deepEqual(errors, []);
    },
  );
}

test("仅选的燃料主机离线或没有勾选任何主机时仍能重新选择，不显示其他主机", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const { page, errors } = await open(browser, {}, "?quota=hosts");
  const side = page.locator("aside");
  const pop = page.locator("#popover");
  await button(page, "侧边栏").click();
  await button(side, "燃料").click();
  await button(pop, "燃料显示范围").click();
  await button(pop, "只看主机 构建机").click();
  await button(pop, "完成").click();
  await button(page, "构建机离线").click();
  await button(side, "暂无读数").waitFor();
  await pop.getByText(/所选范围暂无读数/).waitFor();
  assert.equal(await pop.getByText("pilot@example.org").count(), 0);
  await button(page, "构建机上线").click();
  await button(side, "Claude 5 小时 剩余 97%").waitFor();
  await button(pop, "燃料显示范围").click();
  await pop.getByRole("checkbox", { name: "构建机" }).click();
  await button(pop, "完成").click();
  await pop.getByText("未选择主机").waitFor();
  await page.reload();
  await button(page, "侧边栏").click();
  await button(side, "暂无读数").click();
  await button(pop, "燃料显示范围").click();
  await button(pop, "全部主机").click();
  await button(pop, "完成").click();
  await pop.getByText("pilot@example.org").waitFor();
  await button(pop, /^查看完整套餐名 custom team/).click();
  await pop
    .getByText("custom_team_subscription_for_preview", { exact: true })
    .waitFor();
  await button(side, "Claude 5 小时 剩余 97%").waitFor();
  assert.deepEqual(errors, []);
});

test("塔台筛选燃料后同步隐藏额度和登录提醒，当前会话仍看自己主机的上下文和套餐", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const { page, errors } = await open(browser);
  const main = page.locator("main");
  const deck = main.getByRole("region", { name: "燃料舱" });
  const leads = main.getByRole("region", { name: "先机" });
  await button(leads, /^看燃料舱 · Claude Max 20x/).waitFor();
  await button(leads, /^再看 /).click();
  await button(leads, /^看燃料舱 · Codex · Mac mini · office/).waitFor();
  await button(deck, "燃料显示范围").click();
  await button(deck, "只看主机 构建机").click();
  await button(deck, "只看提供方 Codex").click();
  await button(deck, "完成").click();
  await deck.getByText("只看 构建机 · Codex", { exact: true }).waitFor();
  assert.equal(await button(leads, /^看燃料舱/).count(), 0);
  assert.equal(await deck.getByText(/Mac mini|Max 20x|Team 5x/).count(), 0);
  await main.getByText("4/6 台在线", { exact: true }).waitFor();
  await button(page, "侧边栏").click();
  const side = page.locator("aside");
  await side.getByRole("tab", { name: "全舰队 49" }).waitFor();
  const pill = button(page.locator(".composer"), /Claude 5 小时 剩余 21%/);
  await pill.click();
  const pop = page.locator("#popover");
  await pop.getByText("本会话上下文剩余").waitFor();
  await pop.getByText("Team 5x").waitFor();
  assert.equal(await button(pop, "燃料显示范围").count(), 0);
  assert.deepEqual(errors, []);
});

test("侧栏收窄到 210 像素仍保留完整余量，保存失败不会换掉原先的选择", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const { page, errors } = await open(browser, {}, "?quota=hosts");
  await button(page, "侧边栏").click();
  const side = page.locator("aside");
  const footer = side.locator(".native-row").last();
  const row = button(footer, "Claude 5 小时 剩余 97%");
  await row.waitFor();
  await side.evaluate((node) => {
    node.style.width = "210px";
  });
  await row.getByText("Claude 5h", { exact: true }).waitFor();
  assert.ok(
    await row.evaluate((el) =>
      [...el.querySelectorAll('[dir="auto"]')].every(
        (item) =>
          item.scrollWidth <= item.clientWidth + 1 &&
          item.clientHeight <=
            parseFloat(getComputedStyle(item).lineHeight) + 1,
      ),
    ),
  );
  await row.press("Enter");
  const pop = page.locator("#popover");
  await button(pop, "燃料显示范围").click();
  for (const name of [
    "剩余最多",
    "最早重置",
    "Mac mini · mini",
    "星港主机",
    "在塔台查看燃料舱",
    "Business",
  ]) {
    const label = pop.getByText(name, { exact: true }).first();
    assert.ok(
      await label.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth + 1 &&
          el.scrollHeight <= el.clientHeight + 1,
      ),
      name,
    );
  }
  // Block exactly one write in the offline device settings adapter.
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "calvin-demo-fuel-display") {
        Storage.prototype.setItem = write;
        throw new Error("模拟保存失败");
      }
      return write.call(this, key, value);
    };
  });
  await button(pop, "只看主机 Mac mini · mini").click();
  await page.getByText("燃料显示范围保存失败").waitFor();
  await row.waitFor();
  assert.equal(
    await pop
      .getByRole("checkbox", { name: "构建机" })
      .getAttribute("aria-checked"),
    "true",
  );
  await button(pop, "只看主机 Mac mini · mini").click();
  await button(pop, "完成").click();
  await button(side, "Codex 每周 剩余 42% · 38,640 点").waitFor();
  assert.deepEqual(errors, []);
});

for (const [engine, width, height] of [
  [chromium, 1440, 900],
  [webkit, 320, 568],
  [chromium, 667, 375],
]) {
  test(
    engine.name() +
      " " +
      width +
      " 0.23 多账号按会话读燃料，刷新不串号，塔台保留完整视图",
    async (step) => {
      const browser = await engine.launch();
      step.after(() => browser.close());
      const touch = width < 1000;
      const { page, errors } = await open(
        browser,
        {
          viewport: { width, height },
          hasTouch: touch,
          isMobile: touch,
        },
        "?fleet=small&quota=seats",
      );
      const aside = page.locator("aside");
      const composer = page.locator(".composer");
      const deck = page.locator("main").getByRole("region", { name: "燃料舱" });
      const pop = page.locator("#popover");
      const hit = async (target) =>
        touch ? target.tap() : target.press("Enter");
      const seeBoth = async () => {
        await deck.getByText("工作账号", { exact: true }).waitFor();
        await deck.getByText("个人账号", { exact: true }).waitFor();
        assert.equal(
          await deck.getByText("Business", { exact: true }).count(),
          2,
        );
        assert.doesNotMatch(await deck.innerText(), /codex:|\.demo/);
      };
      await seeBoth();
      await hit(button(page, "侧边栏"));
      await hit(aside.getByRole("tab", { name: /^航行中/ }));
      await hit(button(aside, /^会话 看一下 PR/));
      await button(aside, "Codex (个人账号) 每周 剩余 90%").waitFor();
      await hit(button(composer, /Codex \(工作账号\) 每周 剩余 10%$/));
      await pop.getByText("本会话燃料").waitFor();
      const titleColor = () =>
        pop
          .getByText("本会话上下文剩余")
          .evaluate((node) => getComputedStyle(node).color);
      const dark = await titleColor();
      await hit(button(page, "切换主题"));
      assert.notEqual(await titleColor(), dark);
      await pop.getByText("工作账号").waitFor();
      assert.equal(await pop.getByText("个人账号").count(), 0);
      const refresh = button(pop, "刷新燃料");
      const tower = button(pop, "在塔台查看燃料舱");
      for (const target of [refresh, tower]) {
        await inView(page, target);
        const box = await target.boundingBox();
        if (touch)
          assert.ok(box.width >= 44 && box.height >= 44, JSON.stringify(box));
      }
      await hit(refresh);
      await button(composer, /Codex \(工作账号\) 每周 剩余 9%$/).waitFor();
      await pop
        .getByTestId("quota-list")
        .evaluate((node) => (node.scrollTop = node.scrollHeight));
      await button(pop, /^每周，剩余 9%/).waitFor();
      await hit(tower);
      await pop.waitFor({ state: "detached" });
      await seeBoth();
      await hit(button(page, "侧边栏"));
      await hit(aside.getByRole("tab", { name: /^已靠港/ }));
      await hit(button(aside, /^会话 课程素材整理/));
      await button(composer, /Codex \(个人账号\) 每周 剩余 90%$/).waitFor();
      await hit(button(aside, /^会话 侧栏视觉优化/));
      await hit(button(composer, /^上下文剩余 .+200k$/));
      await pop.getByText("本会话暂无燃料读数").waitFor();
      await pop.getByText("最近一轮").waitFor();
      assert.equal(await pop.getByText(/工作账号|个人账号/).count(), 0);
      await hit(button(pop, "在塔台查看燃料舱"));
      await seeBoth();
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      assert.deepEqual(errors, []);
    },
  );
}
