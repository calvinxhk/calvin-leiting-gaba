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

async function checkRadar(page, width) {
  const main = page.locator("main");
  await main.getByText("全部主机 · 49", { exact: true }).waitFor();
  if (width < 750) {
    const first = await button(main, /^打开会话 /).boundingBox();
    assert.ok(first && first.y + 30 <= page.viewportSize().height);
    assert.equal(await main.getByText("会话分布").count(), 0);
    await tap(main, "展开项目分布");
    await tap(main, "向左旋转");
    await tap(main, "收起项目分布");
  }
  await tap(main, /^只看主机 构建机/);
  await tap(main, /^只看等你拍板/);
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
  await sidebar.getByRole("tab", { name: "全部 49" }).waitFor();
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
  await checkSettings(page, sidebar, dialog);
  await tap(sidebar, /^工作区操作 服务/);
  await tap(dialog, /^重命名工作区 服务/);
  await dialog.getByPlaceholder("工作区名称").fill("新的工作区名");
  await tap(dialog, "保存");
  await tap(sidebar, /^工作区操作 新的工作区名/);
  await tap(dialog, /^归档工作区 新的工作区名/);
  await dialog.getByText(/这是 Paseo 建的 worktree/).waitFor();
  await tap(dialog, "取消");
  await tap(sidebar, /^更多操作 导出进度/);
  await tap(dialog, "归档 导出进度");
  await tap(dialog, "取消");
  await tap(sidebar, /^工作区操作 新的工作区名/);
  await tap(dialog, /^归档工作区 新的工作区名/);
  await tap(dialog, "确认归档");
  await sidebar.getByRole("tab", { name: "全部 46" }).waitFor();
  await tap(sidebar, "雷霆嘎巴 · 雷达站");
  await page
    .locator("main")
    .getByText("全部主机 · 46", { exact: true })
    .waitFor();
}

for (const engine of [webkit, chromium]) {
  test(engine.name() + " 触屏侧栏与雷达站", async (suite) => {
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
