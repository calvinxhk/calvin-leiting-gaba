import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { seed } from "./open-projects.mjs";

// Arranging hosts, projects and workspaces by hand in the default layout.
// Only the bundled offline fixture is used.
const preview = new URL("../dist/demo.html", import.meta.url).href;
const button = (root, name) =>
  root.getByRole("button", { name, exact: typeof name === "string" }).first();

async function open(step, engine, width, height, query = "", config) {
  const browser = await engine.launch();
  step.after(() => browser.close());
  const touch = width < 1000;
  const page = await browser.newPage({
    viewport: { width, height },
    reducedMotion: "reduce",
    hasTouch: touch,
    isMobile: touch,
  });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.context().setOffline(true);
  if (config) await seed(page, config);
  const aside = page.locator("aside");
  const hit = (item) => (touch ? item.tap() : item.click());
  const enter = async () => {
    await page.goto(preview + query);
    await hit(button(page, "侧边栏"));
    await button(aside, "视图设置").waitFor();
  };
  await enter();
  const saved = () =>
    page.evaluate(() =>
      JSON.parse(localStorage.getItem("calvin-demo") || "{}"),
    );
  const grip = (root, name) =>
    root.getByLabel("拖拽排序 " + name, { exact: true });
  const handles = (root) =>
    root
      .locator('[aria-label^="拖拽排序 "]')
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("aria-label").slice(5)),
      );
  // A mouse drags at once. A finger holds the handle first.
  async function drag(from, to, shift) {
    const start = await from.boundingBox();
    const end = await to.boundingBox();
    const x = start.x + start.width / 2;
    const y = start.y + start.height / 2;
    const target = end.y + end.height / 2 + shift;
    if (!touch) {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, target, { steps: 12 });
      return () => page.mouse.up();
    }
    const input = await page.context().newCDPSession(page);
    const send = (type, touchPoints) =>
      input.send("Input.dispatchTouchEvent", { type, touchPoints });
    await send("touchStart", [{ x, y }]);
    await page.waitForTimeout(450);
    for (let i = 1; i <= 12; i++)
      await send("touchMove", [{ x, y: y + ((target - y) * i) / 12 }]);
    return () => send("touchEnd", []);
  }
  return { page, aside, errors, hit, enter, saved, grip, handles, drag, touch };
}

for (const [width, height] of [
  [1280, 900],
  [390, 844],
])
  test(`${width}×${height} 按主机分组时，项目在本机内拖动排序，重新进入后保留`, async (step) => {
    const { page, aside, errors, enter, saved, grip, handles, drag } =
      await open(step, chromium, width, height, "?fleet=small");
    const first = ["个人笔记", "nova-companion", "nova-course-studio", "周报"];
    const before = await handles(aside);
    const names = before.filter((name) => first.includes(name)).slice(0, 4);
    assert.equal(names.length, 4, String(before));
    const drop = await drag(grip(aside, names[0]), grip(aside, names[2]), 12);
    await aside
      .getByText("放到「" + names[3] + "」前", { exact: true })
      .waitFor();
    await drop();
    const expected = [names[1], names[2], names[0], names[3]];
    await page.waitForFunction(
      () =>
        JSON.parse(localStorage.getItem("calvin-demo") || "{}").sort
          ?.product === "自定义",
    );
    assert.deepEqual((await handles(aside)).slice(0, 4), expected);
    assert.deepEqual(
      Object.keys((await saved()).manual).filter((key) =>
        key.startsWith("host:"),
      ),
      ["host:laptop"],
    );
    // A press without movement still opens the workspace.
    assert.equal(await page.locator("#target").count(), 0);
    await enter();
    assert.deepEqual((await handles(aside)).slice(0, 4), expected);
    await grip(aside, names[1]).focus();
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(200);
    assert.deepEqual((await handles(aside)).slice(0, 2), [names[2], names[1]]);
    assert.deepEqual(errors, []);
  });

test("同一项目的工作区可以拖动，放到最后时排在末尾", async (step) => {
  const { page, aside, errors, grip, handles, drag, saved } = await open(
    step,
    chromium,
    1280,
    900,
    "",
    { groupBy: "project" },
  );
  const rows = () =>
    aside
      .getByRole("button", { name: /^工作区 / })
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("aria-label")),
      );
  const before = await rows();
  const all = await handles(aside);
  const at = all.findIndex((name) => before[0].startsWith("工作区 " + name));
  assert.ok(at > 0, String(all));
  const second = all[at + 1];
  assert.ok(before[1].startsWith("工作区 " + second), String(before));
  const drop = await drag(grip(aside, all[at]), grip(aside, second), 14);
  await drop();
  await page.waitForTimeout(200);
  const after = await rows();
  assert.deepEqual(after.slice(0, 2), [before[1], before[0]]);
  assert.equal((await saved()).sort.folder, "自定义");
  assert.equal(await page.locator("#target").count(), 0);
  assert.deepEqual(errors, []);
});

for (const [width, height] of [
  [1280, 900],
  [390, 844],
  [812, 375],
])
  test(`${width}×${height} 主机列表可以拖动排序，侧栏分区跟着变`, async (step) => {
    const { page, aside, errors, hit, grip, handles, drag, touch, saved } =
      await open(step, chromium, width, height, "?fleet=small");
    await hit(button(aside, /^切换和管理主机/));
    const panel = touch ? page.getByRole("dialog") : aside;
    await grip(panel, "构建机").waitFor();
    const before = await handles(panel);
    assert.ok(before.length > 2, String(before));
    const [a, b, ...rest] = before;
    if (touch) {
      const box = await grip(panel, a).boundingBox();
      assert.ok(box.width >= 44 && box.height >= 44);
    }
    const drop = await drag(grip(panel, a), grip(panel, b), 14);
    await drop();
    await page.waitForTimeout(250);
    assert.deepEqual(await handles(panel), [b, a, ...rest]);
    assert.equal((await saved()).manual.hosts.length, before.length);
    // Dragging leaves the choice of hosts alone.
    assert.deepEqual((await saved()).hostScopes ?? [], []);
    await grip(panel, a).focus();
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(200);
    const order = await handles(panel);
    assert.deepEqual(order, [b, rest[0], a, ...rest.slice(1)]);
    await hit(button(page, touch ? "关闭切换主机" : "关闭主机管理"));
    const plates = await aside
      .getByRole("button", { name: / · \d+ 会话$/ })
      .evaluateAll((nodes) =>
        nodes
          .map((node) => node.getAttribute("aria-label").split(" · ")[0])
          .filter((name) => !/^(项目|工作区|会话|展开|收起)/.test(name)),
      );
    const shown = order.filter((name) => plates.includes(name));
    assert.ok(shown.length > 0);
    assert.deepEqual(plates, shown);
    assert.deepEqual(errors, []);
  });

for (const [engine, width, height] of [
  [chromium, 1280, 900],
  [webkit, 390, 844],
  [webkit, 320, 568],
  [chromium, 812, 375],
])
  test(`${engine.name()} ${width}×${height} 新建会话和靠港未读在标签上方，切换标签时一直保留`, async (step) => {
    const { page, aside, errors, hit } = await open(
      step,
      engine,
      width,
      height,
      "?fleet=small&docking=1",
    );
    const start = button(aside, /^在 .+ 新建会话$/);
    const unread = button(aside, "只看未读");
    const tab = (name) => aside.getByRole("tab", { name });
    const y = async (item) => (await item.boundingBox()).y;
    assert.ok((await y(start)) < (await y(unread)));
    assert.ok((await y(unread)) < (await y(tab(/^全舰队 /))));
    for (const name of [/^航行中 /, /^待应答 /, /^已靠港 /, /^全舰队 /]) {
      await hit(tab(name));
      assert.equal(await tab(name).getAttribute("aria-selected"), "true");
      assert.equal(await start.count(), 1);
      assert.equal(await unread.count(), 1);
      // The tabs stay in reach, with results right below them.
      const box = await tab(name).boundingBox();
      assert.ok(box.y >= 0 && box.y + box.height < height, String(box.y));
    }
    // Reaching the end of the list and coming back.
    const list = await aside.evaluateHandle((node) =>
      [...node.querySelectorAll("*")].find((item) =>
        /auto|scroll/.test(getComputedStyle(item).overflowY),
      ),
    );
    await list.evaluate((node) => (node.scrollTop = node.scrollHeight));
    await page.waitForTimeout(150);
    const last = aside.getByRole("button", { name: /^项目 / }).last();
    assert.ok(await last.isVisible());
    await hit(tab(/^全舰队 /));
    await start.scrollIntoViewIfNeeded();
    await hit(unread);
    assert.equal(await tab(/^已靠港 /).getAttribute("aria-selected"), "true");
    await aside.getByRole("button", { name: /^会话 .*靠港未读/ }).waitFor();
    assert.deepEqual(errors, []);
  });
