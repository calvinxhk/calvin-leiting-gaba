import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium, webkit } from "playwright";
import { openOne, openProjects, seed } from "./open-projects.mjs";

// Only the bundled offline fixture is used. Changes to workspaces and
// sessions are scoped to a fresh browser context, never to a paired host.
const preview = new URL("../dist/demo.html", import.meta.url).href;
const button = (root, name) =>
  root.getByRole("button", { name, exact: typeof name === "string" }).first();
const tap = (root, name) => button(root, name).tap();
const radio = (root, name) => root.getByRole("radio", { name, exact: true });

async function checkTarget(locator) {
  const box = await locator.boundingBox();
  // Scrolled rows can measure a rounding error short of their size.
  assert.ok(box && box.width >= 43.99 && box.height >= 43.99, String(locator));
}

async function tapMark(page, label) {
  await label.scrollIntoViewIfNeeded();
  const bounds = await label.boundingBox();
  assert.ok(bounds);
  await page.touchscreen.tap(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2,
  );
}

// The tower adds up what each project row reports, so its totals can be
// held against the sidebar's counts without repeating them on screen.
function towerTotals(page, expected) {
  return page.waitForFunction((expected) => {
    const region = document.querySelector('main [aria-label="项目动向"]');
    if (!region) return false;
    const rows = [
      ...region.querySelectorAll('[role="button"][aria-expanded]'),
    ].map((node) => node.getAttribute("aria-label"));
    const sum = (pattern) =>
      rows.reduce(
        (total, label) => total + Number(label.match(pattern)?.[1] ?? 0),
        0,
      );
    return (
      (expected.running === undefined ||
        sum(/航行中 (\d+)/) === expected.running) &&
      (expected.waiting === undefined ||
        sum(/待应答 (\d+)/) === expected.waiting) &&
      (expected.total === undefined || sum(/共 (\d+)/) === expected.total)
    );
  }, expected);
}

async function inView(page, locator) {
  const box = await locator.boundingBox();
  const { height } = page.viewportSize();
  assert.ok(box && box.y >= 0 && box.y + box.height <= height, String(locator));
}

async function checkTower(page) {
  const main = page.locator("main");
  const foresight = main.getByRole("region", { name: "先机" });
  const projects = main.getByRole("region", { name: "项目动向" });
  await main.getByText("2 项紧急", { exact: true }).waitFor();
  // The headline counts are read-only. Project filters only appear on demand.
  assert.equal(
    await main
      .getByRole("button", {
        name: /^(只看航行中|只看待应答|只看已靠港|全舰队) · /,
      })
      .count(),
    0,
  );
  assert.equal(await main.getByRole("tab").count(), 0);
  const kinds = () =>
    foresight
      .getByRole("group")
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("aria-label").split(" · ")[0]),
      );
  assert.deepEqual(await kinds(), ["异常", "燃料", "等你", "上下文", "停滞"]);
  const error = button(main, /^打开会话 · 5 个会话报异常/);
  const quota = button(main, /^看燃料舱 · Claude Max 20x/);
  for (const target of [error, quota, button(main, "再看 4 条")])
    await checkTarget(target);
  await tap(main, "再看 4 条");
  // A second plan runs out later than the first, so it waits its turn.
  assert.deepEqual(await kinds(), [
    "异常",
    "燃料",
    "等你",
    "上下文",
    "停滞",
    "燃料",
    "登录",
    "主机",
    "沉寂",
  ]);
  await foresight
    .getByLabel(/^主机 · 2 台主机未连接 · 测试机 · 连接中\s+归档机 · 离线/)
    .waitFor();
  await tap(main, "收起");
  // A line opens the one session behind it.
  await error.tap();
  await page.locator("#target").waitFor();
  await tap(page, /^模拟跳转/);
  // A quota line jumps down to its reading.
  await quota.tap();
  await inView(page, main.getByText("燃料舱", { exact: true }));
  await projects
    .getByLabel(/^Aurora · 待应答 3，航行中 6，近 1 小时 7，共 12 · 3 台主机/)
    .waitFor();
  assert.equal(
    await projects.getByRole("button", { name: / · 查看会话$/ }).count(),
    6,
  );
  await towerTotals(page, { running: 22, waiting: 9, total: 49 });
  // GitHub outcomes are the last card.
  const end = main.getByRole("button", { name: /查看提出已满 7 天/ });
  await end.scrollIntoViewIfNeeded();
  await inView(page, end);
  await tap(page, "构建机离线");
  await main.getByText(/^3\/6 台在线/).waitFor();
  await towerTotals(page, { total: 31 });
  await tap(page, "构建机上线");
  await main.getByText(/^4\/6 台在线/).waitFor();
  await towerTotals(page, { total: 49 });
}

async function checkSettings(page, sidebar, dialog) {
  const item = button(sidebar, /^项目 设计系统 /);
  const list = await item.evaluateHandle((element) => {
    for (let node = element.parentElement; node; node = node.parentElement) {
      if (["auto", "scroll"].includes(getComputedStyle(node).overflowY))
        return node;
    }
  });
  const offset = await list.evaluate((element) => (element.scrollTop = 130));
  await tap(sidebar, "视图设置");
  const density = dialog.getByRole("tab", { name: "标准" });
  await checkTarget(density);
  assert.equal(await sidebar.getByRole("dialog").count(), 0);
  await tap(dialog, /^项目显隐/);
  await dialog.getByRole("switch", { name: "显示项目 设计系统" }).waitFor();
  await tap(dialog, "完成");
  await dialog.waitFor({ state: "detached" });
  assert.equal(await list.evaluate((element) => element.scrollTop), offset);
  await list.dispose();
  await tap(sidebar, /^切换和管理主机/);
  const lab = dialog.getByRole("checkbox", { name: /^构建机 · / });
  await checkTarget(lab);
  await lab.tap();
  assert.equal(await lab.getAttribute("aria-checked"), "true");
  await tap(dialog, "关闭切换主机");
  await tap(sidebar, /^切换和管理主机 · 构建机/);
  await tap(dialog, "查看全部主机");
  await sidebar.getByRole("tab", { name: "全舰队 49" }).waitFor();
}

async function checkSidebar(page) {
  const sidebar = page.locator("aside");
  const dialog = page.getByRole("dialog");
  await tap(page, "侧边栏");
  await button(sidebar, /^工作区操作 服务/).waitFor();
  for (const name of [
    /^项目 设计系统 /,
    /^新建 · 设计系统/,
    /^工作区操作 服务/,
    /^更多操作 导出进度/,
    /^切换和管理主机/,
    "视图设置",
  ])
    await checkTarget(button(sidebar, name));
  for (const tab of await sidebar.getByRole("tab").all())
    await checkTarget(tab);
  const strip = sidebar.getByRole("tablist", { name: "按状态筛选会话" });
  const tabs = strip.getByRole("tab");
  assert.deepEqual(
    await tabs.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("aria-label")),
    ),
    ["航行中 22", "待应答 9", "已靠港 18", "全舰队 49"],
  );
  assert.ok(
    await tabs.evaluateAll((nodes) =>
      nodes.every((node) =>
        [...node.querySelectorAll("div")].every(
          (child) => child.scrollWidth <= child.clientWidth + 1,
        ),
      ),
    ),
  );
  for (const [index, status] of [
    [0, "执行中"],
    [1, "待回答"],
    [2, "本轮结束"],
  ]) {
    await tabs.nth(index).tap();
    assert.equal(await tabs.nth(index).getAttribute("aria-selected"), "true");
    await sidebar.getByText(status, { exact: true }).first().waitFor();
    if (status === "本轮结束")
      await sidebar.getByText("本轮结束 14  ·  已休眠 2  ·  空闲 2").waitFor();
    if (status !== "待回答")
      assert.equal(
        await sidebar.getByText("待回答", { exact: true }).count(),
        0,
      );
  }
  // A second tap keeps the tab; only the last one shows everything.
  await tabs.nth(2).tap();
  assert.equal(await tabs.nth(2).getAttribute("aria-selected"), "true");
  await tabs.last().tap();
  assert.equal(await tabs.last().getAttribute("aria-selected"), "true");
  await checkSettings(page, sidebar, dialog);
  await tap(sidebar, /^工作区操作 服务/);
  await tap(dialog, /^重命名工作区 服务/);
  // A saved title equal to the project must survive even on a worktree.
  await dialog.getByPlaceholder("工作区名称").fill("设计系统");
  await tap(dialog, "保存");
  await tap(sidebar, /^工作区操作 设计系统/);
  await tap(dialog, /^归档工作区 设计系统/);
  await dialog.getByText("可能删除工作树目录及未提交的改动").waitFor();
  await tap(dialog, "取消");
  await tap(sidebar, /^更多操作 导出进度/);
  await tap(dialog, "归档 导出进度");
  await tap(dialog, "取消");
  await tap(sidebar, /^工作区操作 设计系统/);
  await tap(dialog, /^归档工作区 设计系统/);
  await tap(dialog, "确认归档");
  await sidebar.getByRole("tab", { name: "全舰队 46" }).waitFor();
  await tap(sidebar, "塔台");
  await towerTotals(page, { total: 46 });
}

for (const engine of [webkit, chromium]) {
  test(engine.name() + " 触屏侧栏与星港总览", async (suite) => {
    const browser = await engine.launch();
    suite.after(() => browser.close());
    for (const width of [320, 375, 430, 768]) {
      await suite.test(width + " 像素宽", async (step) => {
        const page = await browser.newPage({
          viewport: { width, height: width === 320 ? 640 : 830 },
          hasTouch: true,
          isMobile: true,
          reducedMotion: "reduce",
        });
        step.after(() => page.close());
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        page.setDefaultTimeout(5000);
        await openProjects(page, { groupBy: "project" });
        await page.goto(preview);
        if (width !== 430) await tap(page, "切换主题");
        await checkTower(page);
        await checkSidebar(page);
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        assert.deepEqual(errors, []);
      });
    }
  });
}

for (const engine of [webkit, chromium]) {
  test(
    engine.name() + " 隐藏顶部入口后仍可从窄侧栏打开总览，离线加载星港图片",
    async (step) => {
      const browser = await engine.launch();
      step.after(() => browser.close());
      const page = await browser.newPage({
        viewport: { width: 320, height: 668 },
        isMobile: true,
        hasTouch: true,
        reducedMotion: "reduce",
      });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.setDefaultTimeout(4500);
      await page.context().setOffline(true);
      await page.goto(preview + "?row=0");
      const sidebar = page.locator("aside");
      const main = page.locator("main");
      const checkImage = async (root, width, height) => {
        // React Native Web exposes a decoding image behind its decorative view.
        const images = root.locator('img[src^="data:image/"]');
        await images.first().waitFor({ state: "attached" });
        const dimensions = await images.evaluateAll(async (nodes) => {
          await Promise.all(nodes.map((image) => image.decode()));
          return nodes.map((image) => [
            image.naturalWidth,
            image.naturalHeight,
          ]);
        });
        assert.ok(dimensions.some(([w, h]) => w === width && h === height));
      };
      await main.getByRole("region", { name: "先机" }).waitFor();
      await checkImage(main, 1560, 520);
      await tap(page, "侧边栏");
      const open = button(sidebar, "打开星港 · 塔台");
      await open.waitFor();
      await checkTarget(open);
      assert.equal(
        await sidebar
          .getByRole("button", { name: "塔台", exact: true })
          .count(),
        0,
      );
      await checkImage(sidebar, 192, 192);
      await checkImage(sidebar, 936, 1404);
      await open.tap();
      await main.getByRole("region", { name: "先机" }).waitFor();
      assert.deepEqual(errors, []);
    },
  );
}

test("长按松手后保持菜单打开，不触发普通点击或跳转", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const page = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 375, height: 812 },
  });
  page.setDefaultTimeout(4000);
  const input = await page.context().newCDPSession(page);
  await openProjects(page, { groupBy: "project" });
  await page.goto(preview);
  await tap(page, "侧边栏");
  for (const [label, title] of [
    [/^项目 设计系统 /, "项目 · 设计系统"],
    [/^工作区 服务/, "工作区"],
    [/^会话 导出进度/, "会话详情"],
  ]) {
    const row = button(page.locator("aside"), label);
    await row.scrollIntoViewIfNeeded();
    const box = await row.boundingBox();
    await input.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: box.x + 30, y: box.y + 20 }],
    });
    await page.waitForTimeout(600);
    await input.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    const dialog = page.getByRole("dialog", { name: title, exact: true });
    await dialog.waitFor();
    assert.equal(await page.locator("#target").count(), 0);
    await tap(dialog, "关闭" + title);
    await dialog.waitFor({ state: "detached" });
  }
});

for (const engine of [chromium, webkit]) {
  test(
    engine.name() + " 桌面塔台的并排布局、键盘打开会话和窗口变化",
    async (step) => {
      const browser = await engine.launch();
      step.after(() => browser.close());
      const page = await browser.newPage({
        viewport: { width: 1440, height: 916 },
        reducedMotion: "reduce",
      });
      const errors = [];
      page.on("pageerror", (exception) => errors.push(exception.message));
      page.setDefaultTimeout(4000);
      await page.goto(preview);
      const main = page.locator("main");
      const box = (name) => main.getByRole("region", { name }).boundingBox();
      const deck = main.getByText("燃料舱", { exact: true });
      await main.getByRole("region", { name: "先机" }).waitFor();
      // Leads and projects share a row, and the deck spans the width below.
      const lay = async () => ({
        leads: await box("先机"),
        projects: await box("项目动向"),
        fuel: await deck.boundingBox(),
      });
      let { leads, projects, fuel } = await lay();
      assert.ok(Math.abs(leads.y - projects.y) < 1);
      assert.ok(projects.x >= leads.x + leads.width);
      assert.ok(
        fuel.y > Math.max(leads.y + leads.height, projects.y + projects.height),
      );
      const open = button(main, /^打开会话 · 5 个会话报异常/);
      await open.focus();
      await page.keyboard.press("Enter");
      await page.locator("#target").waitFor();
      await button(page, /^模拟跳转/).click();
      await button(main, "再看 4 条").focus();
      await page.keyboard.press("Space");
      await button(main, "收起").waitFor();
      const project = button(main, /^Aurora · 待应答/);
      await project.press("Enter");
      const sessions = main.getByRole("region", { name: "Aurora 的会话" });
      await button(sessions, "航行中").press("Space");
      // Stacking the cards must keep the session list and filter open.
      await page.setViewportSize({ width: 1080, height: 864 });
      await page.waitForFunction(() => {
        const top = (name) =>
          document
            .querySelector(`main [aria-label="${name}"]`)
            ?.getBoundingClientRect().top ?? 0;
        return top("项目动向") > top("先机") + 200;
      });
      ({ leads, projects, fuel } = await lay());
      assert.ok(projects.y > leads.y + leads.height);
      assert.ok(fuel.y > projects.y + projects.height);
      assert.equal(
        await button(sessions, "航行中").getAttribute("aria-pressed"),
        "true",
      );
      assert.ok(
        await main.evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
      );
      await page.setViewportSize({ width: 1600, height: 950 });
      await page.waitForFunction(() => {
        const top = (name) =>
          document
            .querySelector(`main [aria-label="${name}"]`)
            ?.getBoundingClientRect().top;
        return Math.abs(top("项目动向") - top("先机")) < 1;
      });
      assert.equal(await project.getAttribute("aria-expanded"), "true");
      await project.press("Space");
      await sessions.waitFor({ state: "detached" });
      const strip = page
        .locator("aside")
        .getByRole("tablist", { name: "按状态筛选会话" });
      const activeTab = (name) => strip.getByRole("tab", { name, exact: true });
      const need = activeTab("待应答 9");
      await need.hover();
      assert.equal(
        await need.evaluate((tab) => getComputedStyle(tab).cursor),
        "pointer",
      );
      await need.focus();
      await page.keyboard.press("Enter");
      assert.equal(await need.getAttribute("aria-selected"), "true");
      // Pressing or clicking it again stays put.
      await page.keyboard.press("Space");
      await need.click();
      assert.equal(await need.getAttribute("aria-selected"), "true");
      await page.keyboard.press("End");
      assert.equal(
        await activeTab("全舰队 49").getAttribute("aria-selected"),
        "true",
      );
      assert.ok(
        await activeTab("全舰队 49").evaluate(
          (tab) => tab === document.activeElement,
        ),
      );
      for (const [key, name] of [
        ["ArrowLeft", "已靠港 18"],
        ["Home", "航行中 22"],
        ["ArrowRight", "待应答 9"],
        ["End", "全舰队 49"],
        ["ArrowRight", "航行中 22"],
        ["ArrowLeft", "全舰队 49"],
      ]) {
        await page.keyboard.press(key);
        assert.equal(
          await activeTab(name).getAttribute("aria-selected"),
          "true",
        );
        assert.ok(
          await activeTab(name).evaluate(
            (tab) => tab === document.activeElement,
          ),
        );
      }
      // A question while running, an answer, a read finish and a restart.
      for (const [running, waiting, finished] of [
        [21, 10, 14],
        [22, 9, 14],
        [21, 9, 15],
        [22, 9, 14],
      ]) {
        await button(page, "模拟进度").click();
        await towerTotals(page, { running, waiting, total: 49 });
        await activeTab("航行中 " + running).waitFor();
        await activeTab("待应答 " + waiting).waitFor();
        await activeTab("已靠港 " + (finished + 4)).waitFor();
      }
      assert.deepEqual(errors, []);
    },
  );
}

for (const engine of [chromium, webkit]) {
  test(
    engine.name() + " 主轮空闲而子任务在跑时，侧栏和塔台同步筛选，切屏不丢进度",
    async (step) => {
      const browser = await engine.launch();
      step.after(() => browser.close());
      const mobile = engine === webkit;
      const page = await browser.newPage({
        viewport: mobile
          ? { width: 320, height: 640 }
          : { width: 1440, height: 960 },
        hasTouch: mobile,
        isMobile: mobile,
        reducedMotion: "reduce",
      });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.setDefaultTimeout(5000);
      await page.context().setOffline(true);
      const aside = page.locator("aside");
      const main = page.locator("main");
      const tab = (name) => aside.getByRole("tab", { name, exact: true });
      const advance = () =>
        mobile ? tap(page, "模拟进度") : button(page, "模拟进度").click();
      const parent = button(aside, /^会话 侧栏视觉优化/);
      const tower = (count) => towerTotals(page, { running: count });
      await openProjects(page);
      await page.goto(preview + "?fleet=small&children=1");
      // One child predates the subscription. A running sibling in another
      // workspace must not pull that workspace's idle parent into the filter.
      await tower(4);
      if (mobile) await tap(page, "侧边栏");
      await tab("航行中 4").waitFor();
      if (mobile) {
        await checkTarget(tab("航行中 4"));
        await tab("航行中 4").tap();
      } else {
        await tab("全舰队 6").focus();
        await page.keyboard.press("ArrowRight");
      }
      assert.equal(await tab("航行中 4").getAttribute("aria-selected"), "true");
      await button(aside, /^会话 课程素材整理/).waitFor();
      assert.equal(await parent.count(), 0);
      await advance();
      await tab("全舰队 6").waitFor();
      await tab("航行中 5").waitFor();
      await tab("待应答 1").waitFor();
      await tab("已靠港 0").waitFor();
      await parent.getByText("执行中", { exact: true }).waitFor();
      if (mobile) {
        await checkTarget(parent);
        await page.setViewportSize({ width: 667, height: 375 });
        const more = button(aside, "更多操作 课程素材整理");
        await more.scrollIntoViewIfNeeded();
        await checkTarget(more);
        await more.tap();
        const dialog = page.getByRole("dialog");
        const bottom = button(dialog, "打开工作区");
        await bottom.scrollIntoViewIfNeeded();
        await checkTarget(bottom);
        await tap(dialog, "关闭会话详情");
        await dialog.waitFor({ state: "detached" });
        await tap(aside, "塔台");
      }
      await tower(5);
      await advance();
      await tower(5);
      await advance();
      await tower(4);
      await advance();
      await tower(3);
      if (mobile) {
        await page.setViewportSize({ width: 320, height: 640 });
        await tap(page, "侧边栏");
        await tab("已靠港 2").tap();
      } else {
        assert.equal(await parent.count(), 0);
        await tab("航行中 3").focus();
        await page.keyboard.press("End");
        await page.keyboard.press("ArrowLeft");
      }
      await parent.getByText("本轮结束", { exact: true }).waitFor();
      assert.equal(await tab("已靠港 2").getAttribute("aria-selected"), "true");
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      assert.deepEqual(errors, []);
    },
  );
}

for (const engine of [chromium, webkit]) {
  test(
    engine.name() +
      " 异步提问期间即使继续执行也只计入待应答，最后一题回答后返回航行中",
    async (step) => {
      const browser = await engine.launch();
      step.after(() => browser.close());
      const phone = engine === webkit;
      const page = await browser.newPage({
        viewport: phone
          ? { width: 320, height: 640 }
          : { width: 1440, height: 950 },
        isMobile: phone,
        hasTouch: phone,
        reducedMotion: "reduce",
      });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.setDefaultTimeout(5000);
      await page.context().setOffline(true);
      const side = page.locator("aside");
      const main = page.locator("main");
      const tab = (name) => side.getByRole("tab", { name, exact: true });
      const advance = () =>
        phone ? tap(page, "模拟进度") : button(page, "模拟进度").click();
      const row = button(side, /^会话 看一下 PR 进度并评审/);
      await openProjects(page);
      await page.goto(preview + "?fleet=small&questions=events");
      await towerTotals(page, { waiting: 1 });
      if (phone) {
        await tap(page, "切换主题");
        await tap(page, "侧边栏");
      }
      await tab("航行中 3").waitFor();
      if (phone) {
        await checkTarget(tab("待应答 1"));
        await tab("待应答 1").tap();
      } else {
        await tab("全舰队 6").focus();
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("ArrowRight");
      }
      assert.equal(await row.count(), 0);
      await advance();
      await tab("航行中 2").waitFor();
      await tab("已靠港 2").waitFor();
      assert.equal(await tab("待应答 2").getAttribute("aria-selected"), "true");
      await row.getByText("待回答", { exact: true }).waitFor();
      await side.getByLabel("2 个会话等你处理").waitFor();
      if (phone) {
        await checkTarget(row);
        await page.setViewportSize({ width: 667, height: 375 });
        await tap(side, "更多操作 看一下 PR 进度并评审");
        const dialog = page.getByRole("dialog");
        const bottom = button(dialog, "打开工作区");
        await bottom.scrollIntoViewIfNeeded();
        await checkTarget(bottom);
        await tap(dialog, "关闭会话详情");
        await dialog.waitFor({ state: "detached" });
        await tap(side, "塔台");
      }
      await towerTotals(page, { waiting: 2, running: 2 });
      await advance();
      await towerTotals(page, { waiting: 2, running: 2 });
      await advance();
      await towerTotals(page, { waiting: 1, running: 3 });
      if (phone) {
        await page.setViewportSize({ width: 320, height: 640 });
        await tap(page, "侧边栏");
        await tab("待应答 1").tap();
      }
      await tab("航行中 3").waitFor();
      assert.equal(await row.count(), 0);
      await tab("航行中 3").click();
      await row.getByText("执行中", { exact: true }).waitFor();
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      assert.deepEqual(errors, []);
    },
  );
}

for (const engine of [chromium, webkit]) {
  test(
    engine.name() + " 旧列表仍显示休眠时，航行中和已靠港跟随真实轮次切换",
    async (step) => {
      const browser = await engine.launch();
      step.after(() => browser.close());
      const mobile = engine === webkit;
      const page = await browser.newPage({
        viewport: mobile
          ? { width: 320, height: 640 }
          : { width: 1440, height: 950 },
        hasTouch: mobile,
        isMobile: mobile,
        reducedMotion: "reduce",
      });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.setDefaultTimeout(5000);
      await page.context().setOffline(true);
      const side = page.locator("aside");
      const main = page.locator("main");
      const tab = (name) => side.getByRole("tab", { name, exact: true });
      const advance = () =>
        mobile ? tap(page, "模拟进度") : button(page, "模拟进度").click();
      const row = button(side, /^会话 看一下 PR 进度并评审/);
      const tower = (running) => towerTotals(page, { running, total: 6 });
      await openProjects(page);
      await page.goto(preview + "?fleet=small&turns=lag");
      await tower(2);
      if (mobile) {
        await tap(page, "侧边栏");
        await checkTarget(tab("航行中 2"));
        await tab("航行中 2").tap();
      } else {
        await tab("全舰队 6").focus();
        await page.keyboard.press("ArrowRight");
      }
      assert.equal(await row.count(), 0);
      await advance();
      await row.getByText("执行中", { exact: true }).waitFor();
      assert.equal(await tab("航行中 3").getAttribute("aria-selected"), "true");
      await tab("已靠港 2").waitFor();
      await tab("待应答 1").waitFor();
      await tab("全舰队 6").waitFor();
      assert.equal(await button(side, /^会话 侧栏视觉优化/).count(), 0);
      if (mobile) {
        await checkTarget(row);
        await page.setViewportSize({ width: 667, height: 375 });
        const more = button(side, "更多操作 看一下 PR 进度并评审");
        await more.scrollIntoViewIfNeeded();
        await checkTarget(more);
        await more.tap();
        const dialog = page.getByRole("dialog");
        const last = button(dialog, "打开工作区");
        await last.scrollIntoViewIfNeeded();
        await checkTarget(last);
        await tap(dialog, "关闭会话详情");
        await dialog.waitFor({ state: "detached" });
        await tap(side, "塔台");
      }
      await tower(3);
      await advance();
      await tower(2);
      if (mobile) {
        await page.setViewportSize({ width: 320, height: 640 });
        await tap(page, "侧边栏");
        await tab("已靠港 3").tap();
      } else {
        assert.equal(await row.count(), 0);
        await tab("航行中 2").focus();
        await page.keyboard.press("End");
        await page.keyboard.press("ArrowLeft");
      }
      await row.getByText("本轮结束", { exact: true }).waitFor();
      await advance();
      await tab("航行中 3").waitFor();
      assert.equal(await row.count(), 0);
      await tab("航行中 3").click();
      await row.getByText("执行中", { exact: true }).waitFor();
      await advance();
      await tab("已靠港 3").waitFor();
      assert.equal(await row.count(), 0);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      // Simulate the app returning with a still-open connection. Neither
      // the compact list nor the workspace receives a change event.
      await page.goto(preview + "?fleet=small&turns=resume");
      await tower(2);
      const visibility = (value) =>
        page.evaluate((value) => {
          Object.defineProperty(document, "visibilityState", {
            value,
            configurable: true,
          });
          document.dispatchEvent(new Event("visibilitychange"));
        }, value);
      await visibility("hidden");
      await advance();
      await tower(2);
      await visibility("visible");
      await tower(3);
      await visibility("hidden");
      await advance();
      await visibility("visible");
      await tower(2);
      assert.deepEqual(errors, []);
    },
  );
}

for (const engine of [chromium, webkit]) {
  test(
    engine.name() + " 常驻预览靠港、构建仍等待，详情可纠正且归档保留提醒",
    async (step) => {
      const browser = await engine.launch();
      step.after(() => browser.close());
      const phone = engine === webkit;
      const page = await browser.newPage({
        viewport: phone
          ? { width: 320, height: 640 }
          : { width: 1400, height: 900 },
        isMobile: phone,
        hasTouch: phone,
        reducedMotion: "reduce",
      });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.context().setOffline(true);
      page.setDefaultTimeout(6000);
      const aside = page.locator("aside");
      const panel = phone ? page.getByRole("dialog") : aside;
      const tab = (name) => aside.getByRole("tab", { name, exact: true });
      const use = async (item) => {
        await item.scrollIntoViewIfNeeded();
        if (phone) {
          await checkTarget(item);
          await item.tap();
        } else await item.press("Enter");
      };
      const change = () => use(button(page, "模拟进度"));
      const side = () => use(button(page, "侧边栏"));
      const row = button(aside, /^会话 演示站点预览/);
      const more = async (name) => {
        if (!phone) await button(aside, new RegExp("^会话 " + name)).hover();
        await use(button(aside, "更多操作 " + name));
      };
      await openProjects(page);
      await page.goto(preview + "?fleet=small&services=1&silent=1");
      await towerTotals(page, { running: 3, waiting: 1, total: 6 });
      if (phone) {
        await use(button(page, "切换主题"));
        await side();
      }
      await more("演示站点预览");
      await use(button(panel, /^等待此作业完成/));
      await tab("航行中 4").waitFor();
      await use(button(panel, /^恢复自动识别/));
      await tab("航行中 3").waitFor();
      await use(button(panel, "关闭会话详情"));
      await use(tab("已靠港 2"));
      await row.getByText("本轮结束", { exact: true }).waitFor();
      await row.getByText("预览运行中", { exact: true }).waitFor();
      await row.getByText("未读", { exact: true }).waitFor();
      await change();
      await tab("航行中 4").waitFor();
      await tab("已靠港 1").waitFor();
      assert.equal(await row.count(), 0);
      if (!phone) await towerTotals(page, { running: 4 });
      await change();
      await tab("已靠港 2").waitFor();
      await more("演示站点预览");
      await panel.getByText("preview_gallery.py", { exact: true }).waitFor();
      await use(button(panel, "归档 演示站点预览"));
      await panel.getByText(/预览运行中，归档可能中断服务/).waitFor();
      await use(button(panel, "取消"));
      await use(row);
      await use(button(page, /^模拟跳转/));
      await use(button(page, "星港 · 工作线"));
      const line = page.getByRole("main", { name: "标签页 工作线" });
      await line
        .getByRole("group", { name: "航行中 0，待应答 0，已靠港 1，全部 1" })
        .waitFor();
      await button(line, /演示站点预览 · 本轮结束 · 预览运行中/).waitFor();
      await change();
      await button(line, /演示站点预览 · 本轮结束$/).waitFor();
      await side();
      await tab("已靠港 2").waitFor();
      assert.equal(await button(aside, "只看未读").count(), 0);

      await page.goto(preview + "?fleet=small&services=retry&silent=1");
      if (phone) await side();
      await use(button(aside, /^项目 nova-course-studio /));
      await more("自定义后台作业");
      await use(button(panel, "重新核对"));
      const mark = button(panel, /^标记为常驻服务 local.js/);
      await use(mark);
      await panel.getByText("未能保存标记，请重试").waitFor();
      await tab("航行中 3").waitFor();
      await use(mark);
      await tab("已靠港 3").waitFor();
      await panel.getByText(/常驻服务运行中 · /).waitFor();
      if (phone) await page.setViewportSize({ width: 667, height: 375 });
      await use(button(panel, /^取消常驻标记/));
      await tab("已靠港 2").waitFor();
      const bottom = button(panel, "打开工作区");
      await bottom.scrollIntoViewIfNeeded();
      await inView(page, bottom);
      if (phone) await checkTarget(bottom);
      await use(button(panel, "关闭会话详情"));
      if (phone) await panel.waitFor({ state: "detached" });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await use(button(aside, "塔台"));
      await towerTotals(page, { running: 3, waiting: 1, total: 6 });
      assert.deepEqual(errors, []);
    },
  );
}

test("漏收提问事件时按工作区提示补查，只将实际有问题的会话放入待应答", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const page = await browser.newPage();
  await page.context().setOffline(true);
  page.setDefaultTimeout(4000);
  await openProjects(page);
  await page.goto(preview + "?fleet=small&questions=gap");
  const aside = page.locator("aside");
  await towerTotals(page, { running: 3 });
  await button(page, "模拟进度").click();
  await towerTotals(page, { waiting: 2 });
  await aside.getByRole("tab", { name: "待应答 2" }).click();
  await button(aside, /^会话 看一下 PR 进度并评审/)
    .getByText("待回答", { exact: true })
    .waitFor();
  assert.equal(await button(aside, /^会话 侧栏视觉优化/).count(), 0);
  await button(page, "模拟进度").click();
  await towerTotals(page, { waiting: 1, running: 3 });
});

test("工作区可能有终端在忙，或无法排除终端时，不把已结束会话标为执行中", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const page = await browser.newPage();
  await page.context().setOffline(true);
  page.setDefaultTimeout(4000);
  await openProjects(page);
  for (const mode of ["terminal", "unknown"]) {
    await page.goto(preview + "?fleet=small&children=" + mode);
    const aside = page.locator("aside");
    await aside.getByRole("tab", { name: "已靠港 2" }).click();
    await button(aside, /^会话 课程素材整理/)
      .getByText("本轮结束", { exact: true })
      .waitFor();
    await towerTotals(page, { running: 3 });
  }
});

test("手机横屏的塔台能滚到底，提醒的操作和燃料舱都能到达", async (step) => {
  const browser = await webkit.launch();
  step.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 667, height: 375 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(4000);
  await page.goto(preview);
  const main = page.locator("main");
  const quota = button(main, /^看燃料舱 · Claude Max 20x/);
  await quota.scrollIntoViewIfNeeded();
  await checkTarget(quota);
  await quota.tap();
  await inView(page, main.getByText("燃料舱", { exact: true }));
  const end = main.getByRole("button", { name: /查看提出已满 7 天/ });
  await end.scrollIntoViewIfNeeded();
  await inView(page, end);
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
});

test("超宽窗口的塔台保持并排，项目逐行可读，不出现横向滚动", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 2560, height: 1440 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(3500);
  await page.goto(preview);
  const main = page.locator("main");
  const leads = main.getByRole("region", { name: "先机" });
  const projects = main.getByRole("region", { name: "项目动向" });
  await leads.waitFor();
  const [a, b] = [await leads.boundingBox(), await projects.boundingBox()];
  assert.ok(Math.abs(a.y - b.y) < 1 && b.x >= a.x + a.width);
  await towerTotals(page, { running: 22, waiting: 9, total: 49 });
  // With room to spare each project reads on a single line.
  const tall = await projects
    .getByRole("button", { name: / · 查看会话$/ })
    .evaluateAll((nodes) =>
      Math.max(...nodes.map((node) => node.getBoundingClientRect().height)),
    );
  assert.ok(tall >= 44 && tall < 50, String(tall));
  assert.ok(
    await main.evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
  );
});
for (const engine of [chromium, webkit]) {
  test(
    engine.name() + " 航行中和待应答有任务才动，减弱动态效果时仍能点数字筛选",
    async (step) => {
      const browser = await engine.launch();
      step.after(() => browser.close());
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
        reducedMotion: "no-preference",
      });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.setDefaultTimeout(5000);
      await page.goto(preview);
      await tap(page, "侧边栏");
      const sidebar = page.locator("aside");
      const strip = sidebar.getByRole("tablist", { name: "按状态筛选会话" });
      const tabs = strip.getByRole("tab");
      await tabs.nth(3).waitFor();
      const metric = (index) => tabs.nth(index).getByText(/^\d+$/);
      const waitForMotion = (active, previous) =>
        page.waitForFunction(
          ({ active, previous }) => {
            const frames = [
              ...document.querySelectorAll('aside [role="tab"]'),
            ].map((tab) =>
              [...tab.querySelectorAll("div")]
                .map((node) => node.style.transform)
                .filter(Boolean)
                .join("|"),
            );
            if (frames.length !== 4 || frames[2] || frames[3]) return false;
            if (!active) return !frames[0] && !frames[1];
            return frames[0] &&
              frames[1] &&
              (!previous ||
                (frames[0] !== previous[0] && frames[1] !== previous[1]))
              ? frames
              : false;
          },
          { active, previous },
        );
      const labels = () =>
        strip.getByText(/^(航行中|待应答|22|9)$/).evaluateAll((nodes) =>
          nodes.map((node) => {
            const { x, y } = node.getBoundingClientRect();
            return [node.textContent, x, y];
          }),
        );
      const first = await waitForMotion(true);
      const stable = await labels();
      assert.equal(stable.length, 4);
      await waitForMotion(true, await first.jsonValue());
      assert.deepEqual(await labels(), stable);

      await page.emulateMedia({ reducedMotion: "reduce" });
      await waitForMotion(false);
      assert.deepEqual(await labels(), stable);
      for (const [index, status] of [
        [0, "执行中"],
        [1, "待回答"],
      ]) {
        await tapMark(page, metric(index));
        assert.equal(
          await tabs.nth(index).getAttribute("aria-selected"),
          "true",
        );
        await sidebar.getByText(status, { exact: true }).first().waitFor();
      }
      await tapMark(page, metric(3));
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await waitForMotion(true);
      await tap(sidebar, /^切换和管理主机/);
      await page
        .getByRole("dialog")
        .getByRole("checkbox", { name: /^Mac mini · office/ })
        .tap();
      await tap(page.getByRole("dialog"), "关闭切换主机");
      await strip.getByRole("tab", { name: "全舰队 0" }).waitFor();
      await waitForMotion(false);
      for (const index of [0, 1]) {
        assert.equal(await metric(index).textContent(), "0");
        assert.ok(await metric(index).isVisible());
      }
      assert.deepEqual(errors, []);
    },
  );
}

test("会话按创建时间排列，拖动状态灯可调整顺序，手指先按住，单击仍打开会话", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const handles = (page) =>
    page
      .locator("aside")
      .locator('[aria-label^="拖拽排序 "]')
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("aria-label").slice(5)),
      );
  const workspace = ["发布前检查", "任务回放", "体验优化"];
  const center = async (page, name) => {
    const handle = page
      .locator("aside")
      .getByLabel("拖拽排序 " + name, { exact: true });
    await handle.scrollIntoViewIfNeeded();
    const box = await handle.boundingBox();
    return { x: box.x + box.width / 2, y: box.y + 16 };
  };

  // A mouse drags at once and a click without movement opens the session.
  const desk = await browser.newPage({
    viewport: { width: 1280, height: 900 },
  });
  await seed(desk, {
    groupBy: "project",
    fold: openOne("linux", "folder4"),
  });
  await desk.goto(preview);
  await button(desk, "侧边栏").click();
  assert.deepEqual((await handles(desk)).slice(1, 4), workspace);
  const from = await center(desk, "发布前检查");
  const below = await center(desk, "体验优化");
  await desk.mouse.move(from.x, from.y);
  await desk.mouse.down();
  await desk.mouse.move(from.x, below.y + 30, { steps: 12 });
  await desk.locator("aside").getByText("放到最后", { exact: true }).waitFor();
  await desk.mouse.up();
  await desk.waitForTimeout(300);
  assert.deepEqual((await handles(desk)).slice(1, 4), [
    "任务回放",
    "体验优化",
    "发布前检查",
  ]);
  assert.equal(await desk.locator("#target").count(), 0);
  // Status changes from the host leave the order alone.
  await button(desk, "模拟进度").click();
  assert.deepEqual((await handles(desk)).slice(1, 4), [
    "任务回放",
    "体验优化",
    "发布前检查",
  ]);
  const click = await center(desk, "任务回放");
  await desk.mouse.click(click.x, click.y);
  await desk.locator("#target").waitFor();
  await button(desk, /^模拟跳转/).click();

  // A finger holds the lamp before the row lifts, then drags it.
  const phone = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  phone.setDefaultTimeout(4000);
  const input = await phone.context().newCDPSession(phone);
  await seed(phone, {
    groupBy: "project",
    fold: openOne("linux", "folder4"),
  });
  await phone.goto(preview);
  await tap(phone, "侧边栏");
  assert.deepEqual((await handles(phone)).slice(1, 4), workspace);
  const start = await center(phone, "发布前检查");
  const end = await center(phone, "体验优化");
  const touch = (type, points) =>
    input.send("Input.dispatchTouchEvent", { type, touchPoints: points });
  await touch("touchStart", [start]);
  await phone.waitForTimeout(450);
  for (let y = start.y; y <= end.y + 30; y += 12)
    await touch("touchMove", [{ x: start.x, y }]);
  await touch("touchEnd", []);
  await phone.waitForTimeout(300);
  assert.deepEqual((await handles(phone)).slice(1, 4), [
    "任务回放",
    "体验优化",
    "发布前检查",
  ]);
  assert.equal(await phone.getByRole("dialog").count(), 0);
  assert.equal(await phone.locator("#target").count(), 0);
});

for (const engine of [chromium, webkit]) {
  test(
    engine.name() + " 项目拖动跨过已展开的会话，键盘仍按项目移动",
    async (step) => {
      const browser = await engine.launch();
      step.after(() => browser.close());
      const page = await browser.newPage({
        viewport: { width: 1400, height: 1200 },
      });
      page.setDefaultTimeout(4000);
      await seed(page, {
        groupBy: "project",
        fold: openOne("linux", "folder4"),
      });
      await page.goto(preview);
      await button(page, "侧边栏").click();
      const aside = page.locator("aside");
      const grip = (name) =>
        aside.getByLabel("拖拽排序 " + name, { exact: true });
      const first = aside.locator('[aria-label^="拖拽排序 "]').first();
      await first.and(grip("设计系统")).waitFor();
      await grip("发布前检查").waitFor();
      const from = await grip("星桥").boundingBox();
      const to = await grip("设计系统").boundingBox();
      const x = from.x + from.width / 2;
      await page.mouse.move(x, from.y + 12);
      await page.mouse.down();
      await page.mouse.move(x, to.y + 4, { steps: 15 });
      await page.mouse.up();
      await first.and(grip("星桥")).waitFor();
      await grip("星桥").focus();
      await page.keyboard.press("ArrowDown");
      await first.and(grip("设计系统")).waitFor();
    },
  );
}

// Paseo edits a project's name and icon on its own settings page. The demo
// page loads from a file, so the link falls back to Settings → Hosts.
test("项目设置按主机打开 Paseo 的项目页，手机在项目菜单中提供同一入口", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 1400, height: 900 },
  });
  page.setDefaultTimeout(4000);
  await seed(page, { groupBy: "project" });
  await page.goto(preview);
  await button(page, "侧边栏").click();
  const aside = page.locator("aside");
  const target = page.locator("#target");
  const project = button(aside, /^项目 Aurora/);
  await project.hover();
  await button(aside, "项目操作 Aurora").click();
  // Same-named projects on several hosts are edited one host at a time.
  const places = aside.getByRole("button", {
    name: /^项目设置 .+ · \/Projects\/Aurora\//,
  });
  assert.deepEqual(
    await places.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("aria-label")),
    ),
    [
      "项目设置 构建机 · /Projects/Aurora/1",
      "项目设置 设计工作站 · /Projects/Aurora/2",
      "项目设置 Mac mini · mini · /Projects/Aurora/0",
    ],
  );
  // Its workspaces already have rows, so the menu does not repeat them.
  assert.equal(
    await aside.getByRole("button", { name: /^打开工作区 / }).count(),
    0,
  );
  assert.equal(await target.count(), 0);
  await places.nth(1).click();
  await target.getByText("模拟跳转 paseo://settings/hosts").waitFor();
  assert.equal(await places.count(), 0);
  await target.click();
  // With one workspace in view its actions join the project's menu.
  await button(aside, /^切换和管理主机/).click();
  await page.getByRole("checkbox", { name: /^Mac mini · mini/ }).click();
  await button(aside, "关闭主机管理").click();
  await project.hover();
  await button(aside, "项目操作 Aurora").click();
  for (const name of [/^打开工作区 /, /^重命名工作区 /, /^归档工作区 /])
    assert.equal(await aside.getByRole("button", { name }).count(), 1);
  await button(aside, "项目设置 · Aurora").click();
  await target.getByText("模拟跳转 paseo://settings/hosts").waitFor();
  assert.equal(await places.count(), 0);

  const phone = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 375, height: 812 },
  });
  phone.setDefaultTimeout(4000);
  const input = await phone.context().newCDPSession(phone);
  await seed(phone, { groupBy: "project" });
  await phone.goto(preview);
  await tap(phone, "侧边栏");
  const row = button(phone.locator("aside"), /^项目 Nebula /);
  assert.equal(
    await phone
      .locator("aside")
      .getByRole("button", { name: "项目设置 · Nebula" })
      .count(),
    0,
  );
  await row.scrollIntoViewIfNeeded();
  const box = await row.boundingBox();
  await input.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: box.x + 30, y: box.y + 20 }],
  });
  await phone.waitForTimeout(600);
  await input.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  const dialog = phone.getByRole("dialog", {
    name: "项目 · Nebula",
    exact: true,
  });
  await dialog.waitFor();
  const owners = dialog.getByRole("button", { name: /^项目设置 / });
  assert.deepEqual(
    await owners.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("aria-label")),
    ),
    [
      "项目设置 构建机 · /Projects/Nebula/1",
      "项目设置 设计工作站 · /Projects/Nebula/2",
      "项目设置 Mac mini · mini · /Projects/Nebula/0",
    ],
  );
  await checkTarget(owners.first());
  await owners.first().tap();
  await dialog.waitFor({ state: "detached" });
  await phone
    .locator("#target")
    .getByText("模拟跳转 paseo://settings/hosts")
    .waitFor();
});

test("状态分页下项目行仍能新建会话，并列出项目的全部工作区", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 1400, height: 900 },
  });
  page.setDefaultTimeout(4000);
  await page.goto(preview);
  await button(page, "侧边栏").click();
  const aside = page.locator("aside");
  const project = button(aside, /^项目 设计系统/);
  const add = button(aside, "新建 · 设计系统");
  const places = aside.getByRole("button", { name: /^新建会话 .+ · / });
  await project.hover();
  await add.click();
  await places.first().waitFor();
  const all = await places.count();
  assert.ok(all >= 3);
  await button(aside, "关闭新建菜单").click();

  // Only one of this project's workspaces has a session at work.
  await aside.getByRole("tab", { name: "航行中 22" }).click();
  await project.hover();
  await add.waitFor();
  // Triage keeps the button that starts work and drops the ones that
  // rearrange the list.
  assert.equal(await button(aside, "项目操作 设计系统").count(), 0);
  await add.click();
  await places.first().waitFor();
  assert.equal(await places.count(), all);
  await places.first().click();
  await aside.getByText("新建会话", { exact: true }).waitFor();
  await button(aside, /^权限 · /).press("Enter");
  await button(aside, "选择 完全访问").press("Space");
  await button(aside, "权限 · 完全访问").waitFor();
  await aside.getByPlaceholder("会话名称（选填）").fill("离线测试");
  await page.keyboard.press("Tab");
  await page.keyboard.type("offline");
  await button(aside, "创建并发送").waitFor();
  await button(aside, "关闭新建会话").click();
  // Back in the same tab, still narrowed.
  assert.equal(
    await aside
      .getByRole("tab", { name: "航行中 22" })
      .getAttribute("aria-selected"),
    "true",
  );
});

test("状态栏下的新建会话直达当前工作区，也能换到其他工作区或项目", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 1400, height: 900 },
  });
  page.setDefaultTimeout(4000);
  await page.goto(preview);
  await button(page, "侧边栏").click();
  const aside = page.locator("aside");
  const title = aside.getByText("新建会话", { exact: true });
  const start = button(aside, /^(在当前工作区|选择位置)新建会话/);
  // It stays put under every status tab.
  for (const name of [/^待应答 /, /^已靠港 /, /^航行中 /, /^全舰队 /]) {
    await aside.getByRole("tab", { name }).click();
    await start.waitFor();
  }
  // Open a session, so the sidebar has a current workspace.
  await button(aside, /^选择(其他)?位置新建会话/).click();
  await aside.getByText("选择位置", { exact: true }).waitFor();
  const recent = aside.getByRole("button", { name: /^新建会话 .+ · / });
  assert.equal(await recent.count(), 5);
  await recent.first().click();
  await title.waitFor();
  await aside.getByPlaceholder("会话名称（选填）").fill("快速启动");
  await button(aside, /^创建/).click();
  await page.locator("#target").waitFor();

  const here = button(aside, /^在当前工作区新建会话 · /);
  await here.waitFor();
  const name = (await here.getAttribute("aria-label")).split(" · ")[1];
  await here.focus();
  await page.keyboard.press("Enter");
  await aside.getByPlaceholder("会话名称（选填）").waitFor();
  await aside.getByText(name, { exact: false }).first().waitFor();
  await button(aside, "关闭新建会话").click();

  // Another project, and back again.
  await button(aside, "选择其他位置新建会话").click();
  await button(aside, "选择项目 设计系统").click();
  await button(aside, /^新建工作区 设计工作站 · /).waitFor();
  await button(aside, "返回选择位置").click();
  await button(aside, "关闭新建菜单").click();
  await here.waitFor();
});

test("手机竖屏和横屏可以快速新建会话，项目列表能滚到底并返回", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 320, height: 640 },
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(4000);
  const aside = page.locator("aside");
  await page.goto(preview);
  await tap(page, "侧边栏");
  for (const viewport of [
    { width: 320, height: 640 },
    { width: 667, height: 375 },
  ]) {
    await page.setViewportSize(viewport);
    // Turning the phone moves the button into or out of the list.
    await page.waitForTimeout(200);
    const choose = button(aside, /^选择(其他)?位置新建会话/);
    await choose.scrollIntoViewIfNeeded();
    await checkTarget(choose);
    await inView(page, choose);
    await choose.tap();
    await checkTarget(button(aside, "关闭新建菜单"));
    const last = aside.getByRole("button", { name: /^选择项目 / }).last();
    await last.scrollIntoViewIfNeeded();
    await checkTarget(last);
    await inView(page, last);
    await last.tap();
    await checkTarget(button(aside, "返回选择位置"));
    await tap(aside, "返回选择位置");
    await tap(aside, /^新建会话 .+ · /);
    await aside.getByPlaceholder("会话名称（选填）").waitFor();
    await tap(aside, "关闭新建会话");
    await choose.waitFor();
  }
});

test("从头开始：不选项目直接新建会话，可换主机，归在无项目下", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 1400, height: 900 },
  });
  page.setDefaultTimeout(4000);
  await seed(page, { groupBy: "project" });
  await page.goto(preview);
  await button(page, "侧边栏").click();
  const aside = page.locator("aside");
  await button(aside, /^选择(其他)?位置新建会话/).click();
  await button(aside, "从头开始 · 不选项目").focus();
  await page.keyboard.press("Enter");
  await aside.getByText("从头开始", { exact: true }).waitFor();
  // An older host says what it needs, and the draft survives the move.
  await button(aside, /^主机 · /).click();
  await button(aside, "选择 构建机").click();
  await button(aside, "主机 · 构建机").waitFor();
  await aside.getByPlaceholder("首条消息（选填）").fill("随手查个问题");
  await button(aside, "创建并发送").click();
  await aside.getByText(/需要 Paseo 0\.22/).waitFor();
  await button(aside, "主机 · 构建机").click();
  await button(aside, /^选择 Mac mini/).click();
  assert.equal(
    await aside.getByPlaceholder("首条消息（选填）").inputValue(),
    "随手查个问题",
  );
  await button(aside, "创建并发送").click();
  await page.locator("#target").getByText(/demo-/).waitFor();
  // Folding the projects brings the end of the list onto the screen.
  for (const name of ["设计系统", "数据平台", "Atlas", "Aurora", "Nebula"])
    await button(aside, new RegExp("^(当前)?项目 " + name + " ")).click();
  const group = button(aside, /^(当前)?项目 无项目/);
  await group.waitFor();
  await aside.getByText("随手查个问题").first().waitFor();
  // Its own + starts another one the same way.
  await group.hover();
  await button(aside, "项目操作 无项目").click();
  await button(aside, /^归档工作区 /).waitFor();
  assert.equal(await button(aside, "项目设置 · 无项目").count(), 0);
  await button(aside, "项目操作 无项目").click();
  await button(aside, "新建 · 无项目").click();
  await button(aside, /^主机 · Mac mini/).waitFor();
  await button(aside, "关闭新建会话").click();
});

test("手机竖屏和横屏可以从头开始会话", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 320, height: 640 },
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(4000);
  const aside = page.locator("aside");
  await page.goto(preview);
  await tap(page, "侧边栏");
  await tap(aside, /^选择(其他)?位置新建会话/);
  const scratch = button(aside, "从头开始 · 不选项目");
  await checkTarget(scratch);
  await scratch.tap();
  await checkTarget(button(aside, /^主机 · /));
  await page.setViewportSize({ width: 667, height: 375 });
  await inView(page, button(aside, "创建会话"));
  const prompt = aside.getByPlaceholder("首条消息（选填）");
  await prompt.scrollIntoViewIfNeeded();
  await inView(page, prompt);
  await tap(aside, /^主机 · /);
  await tap(aside, /^选择 Mac mini/);
  await tap(aside, "创建会话");
  await page.locator("#target").getByText(/demo-/).waitFor();
});

test("在面板内新建工作区：自己命名、选分支，建好后接着新建会话", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 1400, height: 900 },
  });
  page.setDefaultTimeout(4000);
  await page.goto(preview);
  await button(page, "侧边栏").click();
  const aside = page.locator("aside");
  await button(aside, /^项目 设计系统/).hover();
  await button(aside, "新建 · 设计系统").click();
  await button(aside, /^新建工作区 设计工作站 · /).click();
  // The form stays in the panel instead of leaving for Paseo's screen.
  await aside.getByText("新建工作区", { exact: true }).waitFor();
  assert.equal(await page.locator("#target").count(), 0);
  const create = button(aside, "创建工作区");
  assert.equal(await create.isDisabled(), true);
  const name = aside.getByLabel("工作区名称");
  const branch = aside.getByLabel("新分支名");
  // A name in Chinese suggests no branch, and the form says so.
  await name.fill("点点发版");
  assert.equal(await branch.inputValue(), "");
  await aside.getByText("请填写新分支名").waitFor();
  assert.equal(await create.isDisabled(), true);
  await name.fill("2.0");
  assert.equal(await branch.inputValue(), "2.0");
  await branch.fill("release 2.0");
  await aside.getByText(/分支名不能含空格/).waitFor();
  await branch.fill("release/2.0");
  // Editing the branch stops it following the name.
  await name.fill("2.0 发版");
  assert.equal(await branch.inputValue(), "release/2.0");
  await name.fill("2.0");
  // Directory mode hides the branch fields; worktree brings them back.
  await radio(aside, "位置 · 项目目录").click();
  assert.equal(await branch.count(), 0);
  await radio(aside, "位置 · 独立工作树").click();
  assert.equal(await branch.inputValue(), "release/2.0");
  await create.click();
  // The workspace arrives under its own name and opens a session form.
  await aside.getByText("新建会话", { exact: true }).waitFor();
  await aside.getByText(/^2\.0 · #/).waitFor();
  await aside.getByText(/release\/2\.0 · /).waitFor();
  await aside.getByPlaceholder("首条消息（选填）").fill("把版本号改到 2.0");
  await button(aside, "创建并发送").click();
  await page.locator("#target").getByText(/demo-/).waitFor();
  await aside.getByText("2.0", { exact: true }).first().waitFor();

  // A project that is not a git repository offers only its own folder.
  await button(aside, /^项目 数据平台/).hover();
  await button(aside, "新建 · 数据平台").click();
  await button(aside, /^新建工作区 /)
    .first()
    .click();
  assert.equal(await radio(aside, "位置 · 独立工作树").count(), 0);
  assert.equal(
    await radio(aside, "位置 · 项目目录").getAttribute("aria-checked"),
    "true",
  );
  // The keyboard alone finishes the form: type the name, press Enter.
  await aside.getByLabel("工作区名称").fill("数据整理");
  await page.keyboard.press("Enter");
  await aside.getByText("新建会话", { exact: true }).waitFor();
  await aside.getByText(/^数据整理 · #/).waitFor();
  await button(aside, "关闭新建会话").click();
  await button(aside, /^项目 数据平台/).waitFor();
});

test("手机竖屏和横屏可以完成新建工作区，触控目标足够大", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 320, height: 640 },
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(4000);
  const aside = page.locator("aside");
  await seed(page, { groupBy: "project" });
  await page.goto(preview);
  await tap(page, "侧边栏");
  await tap(aside, "新建 · 设计系统");
  const place = button(aside, /^新建工作区 设计工作站 · /);
  await checkTarget(place);
  await place.tap();
  for (const label of ["位置 · 独立工作树", "位置 · 项目目录"])
    await checkTarget(radio(aside, label));
  for (const label of ["关闭新建工作区", "取消", "创建工作区"])
    await checkTarget(button(aside, label));
  await aside.getByLabel("工作区名称").fill("Mobile 2");
  await page.setViewportSize({ width: 667, height: 375 });
  // The create button stays on screen in landscape, and the form scrolls
  // to its last option.
  await inView(page, button(aside, "创建工作区"));
  const more = button(aside, /在 Paseo 中打开$/);
  await more.scrollIntoViewIfNeeded();
  await inView(page, more);
  await tap(aside, "创建工作区");
  await aside.getByText("新建会话", { exact: true }).waitFor();
  await aside.getByText(/mobile-2 · /).waitFor();
  // Back out: closing returns to the sidebar list.
  await tap(aside, "关闭新建会话");
  await button(aside, "新建 · 设计系统").waitFor();

  // Paseo's own screen is still one tap away for a pull request checkout.
  await tap(aside, "新建 · 设计系统");
  await tap(aside, /^新建工作区 设计工作站 · /);
  await tap(aside, /在 Paseo 中打开$/);
  await page
    .locator("#target")
    .getByText(/"kind":"project"/)
    .waitFor();
});

test("新建会话按主机和提供方保存权限，支持单次切换和恢复", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 320, height: 640 },
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(4000);
  const aside = page.locator("aside");
  const open = async (host = /^新建会话 设计工作站 · /) => {
    await tap(aside, "新建 · 设计系统");
    await tap(aside, host);
  };
  const initial = "权限 · 跟随主机 · 自动审查";
  const full = "权限 · 完全访问";
  const choose = async (label) => {
    await checkTarget(button(aside, label));
    await tap(aside, label);
  };
  await seed(page, { groupBy: "project" });
  await page.goto(preview);
  await tap(page, "侧边栏");
  await open();
  await choose(initial);
  await choose("选择 完全访问");
  await aside.getByText("无需确认 · 修改文件、执行命令、联网").waitFor();
  await choose("设为默认权限");
  await aside.getByText(/本设备默认 · 设计工作站/).waitFor();
  await choose("取消");
  await page.reload();
  await tap(page, "侧边栏");
  await open(/^新建会话 构建机 · /);
  await button(aside, initial).waitFor();
  await choose("取消");
  await open();
  await button(aside, full).waitFor();
  await choose("提供方 · Codex");
  await choose("选择 Claude");
  await button(aside, "权限 · 跟随主机").waitFor();
  await choose("提供方 · Claude");
  await choose("选择 Codex");
  await choose(full);
  await choose("选择 默认权限");
  await choose("取消");
  await open();
  await page.setViewportSize({ width: 667, height: 375 });
  await choose(full);
  await choose("选择 跟随主机 · 自动审查");
  await choose("恢复主机默认");
  await button(aside, "恢复主机默认").waitFor({ state: "detached" });
  await choose("取消");
  await open();
  await choose(initial);
  await choose("选择 完全访问");
  await choose("开发");
  await choose("创建并发送");
  await page.locator("#target").getByText(/demo-/).waitFor();
  await button(aside, "关闭新建会话").waitFor({ state: "detached" });
});

test("桌面项目行和工作区行只有新建与更多，菜单一次只开一个，平铺时才列出工作区", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 1400, height: 900 },
  });
  page.setDefaultTimeout(4000);
  await seed(page, { groupBy: "project" });
  await page.goto(preview);
  await button(page, "侧边栏").click();
  const aside = page.locator("aside");
  const project = button(aside, /^项目 设计系统/);
  const workspace = button(aside, /^工作区 服务/);
  const buttons = (row) =>
    row.evaluate((node) =>
      [...node.parentElement.querySelectorAll('[role="button"]')]
        .map((item) => item.getAttribute("aria-label"))
        .filter((label) =>
          /^(新建|项目操作|工作区操作|打开|重命名|归档)/.test(label),
        ),
    );
  await project.hover();
  assert.deepEqual(await buttons(project), [
    "新建 · 设计系统",
    "项目操作 设计系统",
  ]);
  await workspace.hover();
  assert.deepEqual(await buttons(workspace), [
    "新建会话 · 服务 · 设计系统",
    "工作区操作 服务 · 设计系统",
  ]);

  // The keyboard reaches the menu and its forms.
  const more = button(aside, /^工作区操作 服务/);
  await more.focus();
  await page.keyboard.press("Enter");
  assert.equal(await more.getAttribute("aria-expanded"), "true");
  // The button that lists its sessions comes first, then the menu.
  for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await aside.getByPlaceholder("工作区名称").press("Escape");
  assert.equal(await more.getAttribute("aria-expanded"), "false");

  await more.click();
  await button(aside, /^打开工作区 服务/).waitFor();
  await project.hover();
  await button(aside, "项目操作 设计系统").click();
  await aside
    .getByRole("button", { name: /^项目设置 / })
    .first()
    .waitFor();
  assert.equal(
    await aside.getByRole("button", { name: /^打开工作区 / }).count(),
    0,
  );
  await button(aside, "项目操作 设计系统").click();

  // A flat list has no workspace rows, so the project's menu lists them.
  await button(aside, "视图设置").click();
  await aside.getByRole("tab", { name: "平铺", exact: true }).click();
  await button(aside, "视图设置").click();
  await workspace.waitFor({ state: "detached" });
  await project.hover();
  await button(aside, "项目操作 设计系统").click();
  const links = aside.getByRole("button", { name: /^打开工作区 / });
  assert.equal(await links.count(), 3);
  await button(aside, /^工作区操作 服务/).click();
  await button(aside, /^归档工作区 服务/).click();
  await button(aside, "确认归档").waitFor();
  await button(aside, "取消").click();
  await links.first().click();
  await page.locator("#target").waitFor();
  assert.equal(await links.count(), 0);
});

test("塔台入口的待应答数跟随侧栏所选主机，塔台读数仍算全部主机", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  for (const mobile of [false, true]) {
    const page = await browser.newPage({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1400, height: 900 },
      isMobile: mobile,
      hasTouch: mobile,
    });
    page.setDefaultTimeout(4000);
    await page.goto(preview);
    await button(page, "侧边栏").click();
    const aside = page.locator("aside");
    const badge = page.getByLabel(/个会话等你处理$/);
    assert.equal(await badge.innerText(), "9 待应答");
    await button(aside, /^切换和管理主机/).click();
    await page.getByRole("checkbox", { name: /^构建机 · / }).click();
    await button(page, mobile ? "关闭切换主机" : "关闭主机管理").click();
    const tab = aside.getByRole("tab", { name: /^待应答 / });
    const count = Number((await tab.getAttribute("aria-label")).split(" ")[1]);
    assert.ok(count > 0 && count < 9);
    assert.equal(await badge.innerText(), count + " 待应答");
    await button(page, "塔台").click();
    await towerTotals(page, { running: 22, waiting: 9, total: 49 });
    await page.close();
  }
});

test("平铺时，项目的展开与收起在状态标签、分组、主机范围和重新进入之间保持一致", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  for (const mobile of [false, true]) {
    const page = await browser.newPage({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1400, height: 900 },
      isMobile: mobile,
      hasTouch: mobile,
    });
    page.setDefaultTimeout(4000);
    await seed(page, { groupBy: "project", workspaceView: "flat" });
    await page.goto(preview);
    await button(page, "侧边栏").click();
    const aside = page.locator("aside");
    const row = (name) => button(aside, new RegExp("^(当前)?项目 " + name));
    const check = async (where) => {
      for (const [name, open] of [
        ["设计系统", "false"],
        ["数据平台", "true"],
        ["星桥", "false"],
      ])
        assert.equal(
          await row(name).getAttribute("aria-expanded"),
          open,
          where + " " + name,
        );
    };
    // The project on screen opens by itself. Close it and open another.
    assert.equal(await row("设计系统").getAttribute("aria-expanded"), "true");
    await row("设计系统").click();
    await row("数据平台").click();
    await check("全舰队");
    const tab = (name) =>
      aside.getByRole("tab", { name: new RegExp("^" + name) });
    for (const name of ["航行中", "已靠港", "全舰队"]) {
      await tab(name).click();
      await check(name);
    }
    // A fold made inside a tab is the same fold everywhere.
    await tab("已靠港").click();
    await row("数据平台").click();
    await tab("全舰队").click();
    assert.equal(await row("数据平台").getAttribute("aria-expanded"), "false");
    await row("数据平台").click();
    await check("改回");

    await button(aside, /^切换和管理主机/).click();
    await page.getByRole("checkbox", { name: /^Mac mini · mini/ }).click();
    await button(page, mobile ? "关闭切换主机" : "关闭主机管理").click();
    await check("单台主机");
    await page.reload();
    await button(page, "侧边栏").click();
    await check("重新进入");
    await page.close();
  }
});
