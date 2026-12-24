import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright";
import { openOne, seed } from "./open-projects.mjs";

// Offline sample only. The workline tab, header button, keys and themes run
// against the bundled fixture, never a paired host.
const preview = new URL("../dist/demo.html", import.meta.url).href;
const button = (root, name) =>
  root.getByRole("button", { name, exact: typeof name === "string" }).first();

async function checkTarget(locator) {
  const box = await locator.boundingBox();
  assert.ok(box && box.width >= 44 && box.height >= 44, String(locator));
}

async function inView(page, locator) {
  const box = await locator.boundingBox();
  const { height } = page.viewportSize();
  assert.ok(box && box.y >= 0 && box.y + box.height <= height, String(locator));
}

test("工作线标签页：顶栏按钮和快捷键都能打开，读数、航迹和会话可操作", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 1400, height: 900 },
  });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await seed(page, {
    groupBy: "project",
    fold: openOne("mini", "folder4"),
  });
  await page.goto(preview);
  await button(page, "侧边栏").click();
  await button(page, "星港 · 工作线").click();
  const tab = page.getByRole("main", { name: "标签页 工作线" });
  const hero = tab.getByRole("region", { name: "工作线 应用 · 设计系统" });
  await hero.waitFor();
  assert.equal(await page.title(), "工作线 · 应用 · 设计系统");
  await hero
    .getByRole("group", { name: "航行中 2，待应答 0，已靠港 0，全部 2" })
    .waitFor();
  await hero.getByLabel(/^航迹图：2 个会话，航行中 2，待应答 0$/).waitFor();
  await hero.getByText("main", { exact: true }).waitFor();
  const legs = tab.getByRole("region", { name: "航迹" });
  await legs.getByText("2 个会话").waitFor();
  await button(legs, /^打开会话 导出进度 · /).click();
  await page
    .locator("#target")
    .getByText(/"agentId":"session/)
    .waitFor();

  // Mod+Shift+O goes to the tower; Mod+Shift+L comes back to the workline.
  await page.keyboard.press("ControlOrMeta+Shift+O");
  await page.getByRole("region", { name: "先机" }).waitFor();
  assert.equal(await tab.count(), 0);
  // The tower has no workspace, so the workspace key waits for one.
  await page.keyboard.press("ControlOrMeta+Shift+L");
  assert.equal(await tab.count(), 0);
  await button(page, "侧边栏").click();
  await button(page.locator("aside"), "会话 导出进度").click();
  await page.keyboard.press("ControlOrMeta+Shift+L");
  await hero.waitFor();

  // Start a session from the tab and land in it.
  await button(hero, "新建会话").click();
  await tab.getByText("新建会话", { exact: true }).waitFor();
  await tab.getByPlaceholder("首条消息（选填）").fill("检查 2.0 发版清单");
  await button(tab, "创建并发送").click();
  await page.locator("#target").getByText(/demo-/).waitFor();
  await page.keyboard.press("ControlOrMeta+Shift+L");
  await legs.getByText("3 个会话").waitFor();

  // Rename it in place; the tab and the hero follow the host's title.
  await button(hero, "重命名").click();
  const field = tab.getByLabel("工作区名称");
  await field.fill("2.0 发版");
  await field.press("Enter");
  await tab.getByRole("region", { name: "工作线 2.0 发版" }).waitFor();
  assert.equal(await page.title(), "工作线 · 2.0 发版");
  await button(tab, "打开塔台").click();
  await page.getByRole("region", { name: "先机" }).waitFor();
  assert.deepEqual(errors, []);
});

test("星港主题：深空和晨港跟随明暗切换，并改变宿主配色", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 1200, height: 800 },
  });
  page.setDefaultTimeout(4000);
  await page.goto(preview);
  await button(page, "侧边栏").click();
  const paper = () =>
    page.evaluate(
      () =>
        getComputedStyle(document.body.firstElementChild.firstElementChild)
          .backgroundColor,
    );
  const before = await paper();
  await button(page, "星港 · 深空").click();
  assert.equal(
    await button(page, "星港 · 深空").getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(await paper(), "rgb(8, 15, 24)");
  assert.notEqual(before, await paper());
  await button(page, "切换主题").click();
  await button(page, "星港 · 晨港").waitFor();
  assert.equal(await paper(), "rgb(241, 245, 253)");
});

test("命名设置：在视图设置里切换工作区命名方式，刷新后保留", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 1200, height: 800 },
  });
  page.setDefaultTimeout(4000);
  await page.goto(preview);
  await button(page, "侧边栏").click();
  const aside = page.locator("aside");
  await button(aside, "视图设置").click();
  const group = aside.getByRole("group", { name: "工作区命名" });
  await group.waitFor();
  const own = button(group, "我来命名");
  const paseo = button(group, "按首条消息");
  assert.equal(
    (await own.getAttribute("aria-pressed")) ??
      (await own.getAttribute("aria-selected")),
    "true",
  );
  await paseo.click();
  await page.reload();
  await button(page, "侧边栏").click();
  await button(aside, "视图设置").click();
  const after = aside.getByRole("group", { name: "工作区命名" });
  const chosen = button(after, "按首条消息");
  assert.equal(
    (await chosen.getAttribute("aria-pressed")) ??
      (await chosen.getAttribute("aria-selected")),
    "true",
  );
});

test("手机竖屏与横屏：工作线触控目标足够大，能滚到底并返回侧栏", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(4000);
  await page.goto(preview);
  await button(page, "侧边栏").tap();
  await button(page, "星港 · 工作线").tap();
  const tab = page.getByRole("main", { name: "标签页 工作线" });
  const hero = tab.getByRole("region", { name: /^工作线 / });
  await hero.waitFor();
  // The art fits the phone without spilling out of the card.
  const art = hero.getByLabel(/^航迹图/);
  const [card, sky] = [await hero.boundingBox(), await art.boundingBox()];
  assert.ok(sky.width <= card.width && sky.x >= card.x);
  for (const name of ["新建会话", "重命名", "打开塔台"])
    await checkTarget(button(hero, name));
  const legs = tab.getByRole("region", { name: "航迹" });
  for (const row of await legs.getByRole("button").all())
    await checkTarget(row);
  await page.setViewportSize({ width: 844, height: 390 });
  const last = legs.getByRole("button").last();
  await last.scrollIntoViewIfNeeded();
  await inView(page, last);
  await button(hero, "新建会话").scrollIntoViewIfNeeded();
  await button(hero, "新建会话").tap();
  const create = button(tab, /^创建/);
  await create.scrollIntoViewIfNeeded();
  await inView(page, create);
  await button(tab, "关闭新建会话").tap();
  await button(page, "侧边栏").tap();
  await page.locator("aside").waitFor();
});
