import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium, webkit } from "playwright";

// Only the bundled offline fixture is used. Changes to workspaces and
// sessions are scoped to a fresh browser context, never to a paired host.
const preview = new URL("../dist/demo.html", import.meta.url).href;
const button = (root, name) =>
  root.getByRole("button", { name, exact: typeof name === "string" }).first();
const tap = (root, name) => button(root, name).tap();

async function checkTarget(locator) {
  const box = await locator.boundingBox();
  assert.ok(box && box.width >= 44 && box.height >= 44, String(locator));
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

async function checkRadar(page, width) {
  const main = page.locator("main");
  const heading = (name) => main.getByText(name, { exact: true }).waitFor();
  await heading("全部主机 · 49");
  const stages = [
    "只看航行中 · 22",
    "只看待应答 · 9",
    "只看已靠港 · 18",
    "全舰队 · 49",
  ];
  assert.deepEqual(
    await main
      .getByRole("button", {
        name: /^(只看航行中|只看待应答|只看已靠港|全舰队) · /,
      })
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("aria-label")),
      ),
    stages,
  );
  for (const label of stages) await checkTarget(button(main, label));
  await tap(main, "只看已靠港 · 18");
  await heading("全部主机 · 18");
  await heading("本轮结束 14  ·  已休眠 2  ·  空闲 2");
  await tap(main, "全舰队 · 49");
  await heading("全部主机 · 49");
  const previewCard = button(main, /^展开会话统计/);
  const sheet = await previewCard.isVisible();
  if (width < 750) assert.ok(sheet);
  if (sheet) {
    const first = await button(main, /^打开会话 /).boundingBox();
    assert.ok(first && first.y + 30 <= page.viewportSize().height);
    await checkTarget(previewCard);
    await previewCard.tap();
  }
  const chart = sheet ? page.getByRole("dialog", { name: "会话统计" }) : main;
  const mode = (name) => chart.getByRole("tab", { name, exact: true }).tap();
  const result = async (count, project = "全部主机") => {
    if (sheet) await button(chart, "查看 " + count + " 个会话").waitFor();
    else await heading(project + " · " + count);
  };
  const radarTab = chart.getByRole("tab", { name: "会话雷达" });
  await radarTab.waitFor();
  if (sheet) {
    // The phone sheet must exercise the host outside the screen providers.
    assert.equal(await main.getByRole("dialog").count(), 0);
    await checkTarget(radarTab);
  }
  for (const label of [
    /^筛选项目 Aurora /,
    /^最后活跃 1 小时内 /,
    /^筛选状态 待回答 /,
    /^筛选状态 待确认 /,
  ])
    await checkTarget(button(chart, label));
  // Touch the actual dial, not the equivalent accessible list control.
  await tapMark(page, chart.getByText("01", { exact: true }).first());
  await result(9, "设计系统");
  await tapMark(page, chart.getByText("个会话", { exact: true }).first());
  await result(49);
  await tap(chart, "最后活跃 1 小时内 · 13");
  await result(13);
  await tap(chart, "清除筛选");
  await tap(chart, "筛选状态 待回答 · 1");
  await result(1);
  await tap(chart, "清除筛选");
  await tap(chart, "筛选状态 待确认 · 3");
  await result(3);
  await tap(chart, "清除筛选");
  await mode("项目连线");
  await checkTarget(button(chart, /^筛选主机 构建机 /));
  await tap(chart, "筛选主机 构建机 · 18 会话");
  await result(18, "构建机");
  await tap(chart, "清除筛选");
  await result(49);
  await tap(chart, "按提供方连线");
  const codex = button(chart, /^筛选提供方 Codex /);
  const amount = Number(
    (await codex.getAttribute("aria-label")).match(/· (\d+)/)[1],
  );
  assert.ok(amount > 0 && amount < 49);
  await codex.tap();
  await result(amount);
  await tap(chart, "清除筛选");
  await mode("立体图");
  for (const name of [
    "向左旋转",
    "向右旋转",
    "缩小",
    "放大",
    "复位",
    /^筛选项目 设计系统 /,
  ])
    await checkTarget(button(chart, name));
  const camera = (label) => chart.getByText(label, { exact: true }).waitFor();
  await camera("37° · 100%");
  await tap(chart, "向左旋转");
  await tap(chart, "放大");
  await camera("17° · 110%");
  await tap(chart, "放大");
  await camera("17° · 120%");
  assert.ok(await button(chart, "放大").isDisabled());
  for (const label of ["17° · 120%", "本组 27 个会话"]) {
    const text = chart.getByText(label, { exact: true });
    assert.ok(
      await text.evaluate((node) => node.scrollWidth <= node.clientWidth),
      label,
    );
  }
  await tapMark(page, chart.getByText("01", { exact: true }).first());
  await result(9, "设计系统");
  await camera("已选 9 个会话");
  await tap(chart, /^筛选项目 设计系统 /);
  await result(49);
  await tap(chart, "复位");
  await camera("37° · 100%");
  if (await button(chart, "下一组").count()) {
    await camera("本组 27 个会话");
    await tap(chart, "下一组");
    await camera("本组 22 个会话");
    await tapMark(page, chart.getByText("01", { exact: true }).first());
    await result(12, "Aurora");
    await tap(chart, "上一组");
    await result(49);
  }
  await mode("会话雷达");
  await tap(chart, /^筛选项目 Aurora /);
  await result(12, "Aurora");
  await tap(chart, "最后活跃 1 小时内 · 2");
  await result(2, "Aurora");
  if (sheet) await tap(chart, "查看 2 个会话");
  await heading("Aurora · 2");
  await tap(main, "清除时间 1 小时内");
  await heading("Aurora · 12");
  await tap(main, "清除项目筛选");
  await heading("全部主机 · 49");
  await tap(main, /^只看主机 构建机/);
  await tap(main, /^只看待应答 /);
  await main.getByText("构建机 · 4", { exact: true }).waitFor();
  await tap(main, "清除状态 待处理");
  await tap(page, "构建机离线");
  await main.getByText("构建机 · 0", { exact: true }).waitFor();
  await tap(page, "构建机上线");
  await main.getByText("构建机 · 18", { exact: true }).waitFor();
  await tap(main, /^只看主机 全部主机/);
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
  await tap(dialog, /^只看 构建机/);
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
  await tabs.nth(2).tap();
  assert.equal(await tabs.last().getAttribute("aria-selected"), "true");
  await checkSettings(page, sidebar, dialog);
  await tap(sidebar, /^工作区操作 服务/);
  await tap(dialog, /^重命名工作区 服务/);
  // A saved title equal to the project must survive even on a worktree.
  await dialog.getByPlaceholder("工作区名称").fill("设计系统");
  await tap(dialog, "保存");
  await tap(sidebar, /^工作区操作 设计系统/);
  await tap(dialog, /^归档工作区 设计系统/);
  await dialog.getByText(/这是 Paseo 建的 worktree/).waitFor();
  await tap(dialog, "取消");
  await tap(sidebar, /^更多操作 导出进度/);
  await tap(dialog, "归档 导出进度");
  await tap(dialog, "取消");
  await tap(sidebar, /^工作区操作 设计系统/);
  await tap(dialog, /^归档工作区 设计系统/);
  await tap(dialog, "确认归档");
  await sidebar.getByRole("tab", { name: "全舰队 46" }).waitFor();
  await tap(sidebar, "塔台");
  await page
    .locator("main")
    .getByText("全部主机 · 46", { exact: true })
    .waitFor();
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
        await page.goto(preview);
        if (width !== 430) await tap(page, "切换主题");
        await checkRadar(page, width);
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
      await main.getByText("全部主机 · 49", { exact: true }).waitFor();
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
      await main.getByText("全部主机 · 49", { exact: true }).waitFor();
      assert.deepEqual(errors, []);
    },
  );
}

test("立体图横拖不误选，转动后点柱仍对应正确项目，关闭再打开可恢复", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const page = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
    viewport: { width: 373, height: 830 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.setDefaultTimeout(4000);
  const input = await page.context().newCDPSession(page);
  await page.goto(preview);
  const dialog = page.getByRole("dialog", { name: "会话统计" });
  await tap(page, /^展开会话统计/);
  await dialog.getByRole("tab", { name: "立体图" }).tap();
  const mark = dialog.getByText("03", { exact: true }).first();
  await mark.waitFor();
  const box = await mark.boundingBox();
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  const dispatch = (type, touchPoints) =>
    input.send("Input.dispatchTouchEvent", { type, touchPoints });
  await dispatch("touchStart", [{ x, y }]);
  for (let delta = 8; delta <= 120; delta += 8)
    await dispatch("touchMove", [{ x: x + delta, y }]);
  await dispatch("touchEnd", []);
  await dialog
    .getByText("37° · 100%", { exact: true })
    .waitFor({ state: "detached" });
  await button(dialog, "查看 49 个会话").waitFor();
  await tapMark(page, mark);
  await button(dialog, "查看 6 个会话").waitFor();
  await tap(dialog, "关闭会话统计");
  await dialog.waitFor({ state: "detached" });
  await tap(page, /^展开会话统计/);
  await button(dialog, "查看 6 个会话").waitFor();
  await tap(dialog, "清除筛选");
  await tap(dialog, "查看 49 个会话");
  await dialog.waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
});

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
  await page.goto(preview);
  await tap(page, "侧边栏");
  for (const [label, title] of [
    [/^项目 设计系统 /, "工作区 · 设计系统"],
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
  test(engine.name() + " 桌面热力图、键盘筛选和窗口变化", async (step) => {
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
    const title = (value) => main.getByText(value, { exact: true }).waitFor();
    const cell = button(main, "Aurora · 1 小时内 · 2 会话");
    await cell.waitFor();
    const first = main.getByText("01", { exact: true }).first();
    const start = await first.boundingBox();
    await page.mouse.move(start.x + 3, start.y + 4);
    await title("个会话");
    await page.mouse.move(1, 1);
    await main
      .getByText("个会话", { exact: true })
      .waitFor({ state: "detached" });
    await cell.click();
    await title("Aurora · 2");
    assert.equal(
      await main.getByRole("button", { name: /^打开会话 / }).count(),
      2,
    );
    // Adjacent periods stay available, even while one is active.
    await button(main, "Aurora · 1–6 小时 · 4 会话").click();
    await title("Aurora · 4");
    await button(main, "清除筛选").click();
    await title("全部主机 · 49");
    await page.keyboard.press("Tab");
    const project = button(main, /^筛选项目 Aurora /);
    await project.focus();
    await title("个会话");
    await page.keyboard.press("Enter");
    await title("Aurora · 12");
    assert.ok(Math.abs((await first.boundingBox()).y - start.y) < 1);
    await page.keyboard.press("Space");
    await title("全部主机 · 49");
    await page.setViewportSize({ width: 1080, height: 864 });
    await cell.waitFor({ state: "detached" });
    await button(main, "后面的主机").click();
    await page.waitForFunction(
      () =>
        document
          .querySelector('[aria-label="前面的主机"]')
          ?.getAttribute("aria-disabled") !== "true",
    );
    await button(main, "前面的主机").click();
    await page.getByRole("tab", { name: "项目连线" }).click();
    await button(main, /^筛选主机 构建机 /).click();
    await title("构建机 · 18");
    await page.getByRole("tab", { name: "会话雷达" }).click();
    await button(main, "清除筛选").click();
    await title("全部主机 · 49");
    await page.setViewportSize({ width: 1600, height: 950 });
    await cell.waitFor();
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
    await page.keyboard.press("Space");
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
      assert.equal(await activeTab(name).getAttribute("aria-selected"), "true");
      assert.ok(
        await activeTab(name).evaluate((tab) => tab === document.activeElement),
      );
    }
    // A question while running, an answer, a read finish and a restart.
    for (const [running, waiting, finished, questions] of [
      [21, 10, 14, 2],
      [22, 9, 14, 1],
      [21, 9, 15, 1],
      [22, 9, 14, 1],
    ]) {
      await button(page, "模拟进度").click();
      await button(main, "筛选状态 执行中 · " + running).waitFor();
      await button(main, "筛选状态 待回答 · " + questions).waitFor();
      await button(main, "筛选状态 本轮结束 · " + finished).waitFor();
      await activeTab("航行中 " + running).waitFor();
      await activeTab("待应答 " + waiting).waitFor();
      await activeTab("已靠港 " + (finished + 4)).waitFor();
    }
    assert.deepEqual(errors, []);
  });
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
      const tower = (count) => button(main, "只看航行中 · " + count).waitFor();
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
      await button(main, /^打开会话 侧栏视觉优化/)
        .getByText("执行中", { exact: true })
        .waitFor();
      await advance();
      await tower(4);
      await button(main, /^打开会话 侧栏视觉优化/)
        .getByText("本轮结束", { exact: true })
        .waitFor();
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
      const card = button(main, /^打开会话 看一下 PR 进度并评审/);
      await page.goto(preview + "?fleet=small&questions=events");
      await button(main, "只看待应答 · 1").waitFor();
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
      await card.getByText("待回答", { exact: true }).waitFor();
      await advance();
      await button(main, "只看待应答 · 2").waitFor();
      await card.getByText("待回答", { exact: true }).waitFor();
      await advance();
      await button(main, "只看待应答 · 1").waitFor();
      await card.getByText("执行中", { exact: true }).waitFor();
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
      const card = button(main, /^打开会话 看一下 PR 进度并评审/);
      const tower = async (running, status) => {
        await button(main, "只看航行中 · " + running).waitFor();
        await button(main, "只看已靠港 · " + (5 - running)).waitFor();
        await card.getByText(status, { exact: true }).waitFor();
        await button(main, /^打开会话 侧栏视觉优化/)
          .getByText("本轮结束", { exact: true })
          .waitFor();
      };
      await page.goto(preview + "?fleet=small&turns=lag");
      await tower(2, "已休眠");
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
      await tower(3, "执行中");
      await advance();
      await tower(2, "本轮结束");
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
      await tower(2, "已休眠");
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
      await tower(2, "已休眠");
      await visibility("visible");
      await tower(3, "执行中");
      await visibility("hidden");
      await advance();
      await visibility("visible");
      await tower(2, "本轮结束");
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
  await page.goto(preview + "?fleet=small&questions=gap");
  const main = page.locator("main");
  await button(main, "只看航行中 · 3").waitFor();
  await button(page, "模拟进度").click();
  await button(main, "只看待应答 · 2").waitFor();
  await button(main, /^打开会话 看一下 PR 进度并评审/)
    .getByText("待回答", { exact: true })
    .waitFor();
  await button(main, /^打开会话 侧栏视觉优化/)
    .getByText("本轮结束", { exact: true })
    .waitFor();
  await button(page, "模拟进度").click();
  await button(main, "只看待应答 · 1").waitFor();
  await button(main, "只看航行中 · 3").waitFor();
});

test("工作区可能有终端在忙，或无法排除终端时，不把已结束会话标为执行中", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const page = await browser.newPage();
  await page.context().setOffline(true);
  page.setDefaultTimeout(4000);
  for (const mode of ["terminal", "unknown"]) {
    await page.goto(preview + "?fleet=small&children=" + mode);
    const aside = page.locator("aside");
    await aside.getByRole("tab", { name: "已靠港 2" }).click();
    await button(aside, /^会话 课程素材整理/)
      .getByText("本轮结束", { exact: true })
      .waitFor();
    await button(page.locator("main"), "只看航行中 · 3").waitFor();
  }
});

test("手机横屏的统计内容和底部操作均可滚动到达", async (step) => {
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
  await tap(page.locator("main"), /^展开会话统计/);
  const dialog = page.getByRole("dialog", { name: "会话统计" });
  await tap(dialog, /^筛选项目 Aurora /);
  await tap(dialog, "查看 12 个会话");
  await page
    .locator("main")
    .getByText("Aurora · 12", { exact: true })
    .waitFor();
});

test("超宽窗口的雷达和主机连线共用项目，高亮跨图联动", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 2560, height: 1440 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(3500);
  await page.goto(preview);
  const main = page.locator("main");
  const amounts = () =>
    main
      .getByRole("button", { name: /^筛选主机 / })
      .evaluateAll((elements) =>
        elements
          .map((element) =>
            Number(element.getAttribute("aria-label").match(/· (\d+) 会话/)[1]),
          )
          .reduce((sum, count) => sum + count, 0),
      );
  await button(main, "按主机连线").waitFor();
  const cell = button(main, "Aurora · 1 小时内 · 2 会话");
  await cell.waitFor();
  assert.equal(await amounts(), 49);
  await cell.hover();
  await main.getByText("个会话", { exact: true }).waitFor();
  assert.equal(await amounts(), 12);
  await page.mouse.move(2, 2);
  const endpoint = button(main, "筛选项目 Aurora · 12 会话");
  await endpoint.hover();
  await main.getByText("个会话", { exact: true }).waitFor();
  await endpoint.click();
  await main.getByText("Aurora · 12", { exact: true }).waitFor();
  await main.getByRole("tab", { name: "立体图" }).click();
  await button(main, "向右旋转").click();
  assert.equal(await amounts(), 12);
  await button(main, "清除筛选").click();
  await main.getByRole("tab", { name: "会话雷达" }).click();
  await cell.waitFor();
  assert.equal(await amounts(), 49);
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
      await tap(page.getByRole("dialog"), /^只看 Mac mini · office/);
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
test("项目设置按主机打开 Paseo 的项目页，手机在工作区列表中提供同一入口", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 1400, height: 900 },
  });
  page.setDefaultTimeout(4000);
  await page.goto(preview);
  await button(page, "侧边栏").click();
  const aside = page.locator("aside");
  const target = page.locator("#target");
  const project = button(aside, /^项目 Aurora/);
  await project.hover();
  await button(aside, "项目设置 · Aurora").click();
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
  assert.equal(await target.count(), 0);
  await places.nth(1).click();
  await target.getByText("模拟跳转 paseo://settings/hosts").waitFor();
  assert.equal(await places.count(), 0);
  await target.click();
  // With one host in view the button opens the page at once.
  await button(aside, /^切换和管理主机/).click();
  await button(page, /^只看 Mac mini/).click();
  await project.hover();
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
    name: "工作区 · Nebula",
    exact: true,
  });
  await dialog.waitFor();
  const owners = dialog.getByRole("button", { name: /^项目设置 · / });
  assert.deepEqual(
    await owners.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("aria-label")),
    ),
    [
      "项目设置 · 构建机 · Nebula",
      "项目设置 · 设计工作站 · Nebula",
      "项目设置 · Mac mini · mini · Nebula",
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
  for (const name of ["项目设置 · 设计系统", "查看工作区 设计系统"])
    assert.equal(await button(aside, name).count(), 0);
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
  await page.goto(preview);
  await tap(page, "侧边栏");
  await open();
  await choose(initial);
  await choose("选择 完全访问");
  await aside.getByText(/仅在可信工作区使用/).waitFor();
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
