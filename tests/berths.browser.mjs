import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { seed } from "./open-projects.mjs";

// The workspaces of one project are a group of buttons under its name. Only
// the bundled offline fixture is used.
const preview = new URL("../dist/demo.html", import.meta.url).href;
const button = (root, name) =>
  root.getByRole("button", { name, exact: typeof name === "string" }).first();

async function open(step, engine, width, height, query, config) {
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
  await page.goto(preview + query);
  const hit = (item) => (touch ? item.tap() : item.click());
  await hit(button(page, "侧边栏"));
  const aside = page.locator("aside");
  const group = (project) =>
    aside.getByRole("group", { name: "工作区 · " + project, exact: true });
  const names = (project) =>
    group(project)
      .getByRole("button", { name: /^(当前)?工作区 / })
      .evaluateAll((nodes) =>
        nodes.map((node) =>
          node.getAttribute("aria-label").replace(/^当前/, ""),
        ),
      );
  const back = () => hit(button(page, /^模拟跳转/));
  return { page, aside, errors, hit, group, names, back };
}

for (const [engine, width, height] of [
  [chromium, 1280, 900],
  [webkit, 320, 640],
  [chromium, 390, 844],
  [chromium, 812, 375],
])
  test(`${engine.name()} ${width}×${height} 工作区并排成按钮，点一下就打开，下面不列会话`, async (step) => {
    const { page, aside, errors, hit, group, back } = await open(
      step,
      engine,
      width,
      height,
      "?fleet=zones",
    );
    const touch = width < 1000;
    const berths = group("nova-companion");
    const first = button(berths, /^工作区 1\.0\.9 /);
    const second = button(berths, /^工作区 2\.0 /);
    await first.scrollIntoViewIfNeeded();
    const [a, b] = [await first.boundingBox(), await second.boundingBox()];
    assert.ok(Math.abs(a.y - b.y) < 1 && b.x > a.x + a.width);
    if (touch)
      for (const box of [a, b])
        assert.ok(box.width >= 44 && box.height >= 43.99, JSON.stringify(box));
    await hit(second);
    await page
      .locator("#target")
      .getByText(/"kind":"workspace"/)
      .waitFor();
    await back();
    // The tap must not reach the project's row above and fold the group.
    const active = button(berths, /^当前工作区 2\.0 /);
    await active.waitFor();
    assert.equal(
      await aside.getByRole("button", { name: /^(当前)?会话 / }).count(),
      0,
    );
    // Folding the project puts its buttons away.
    const project = button(aside, /^(当前)?项目 nova-companion 3 会话/);
    await hit(project);
    await berths.waitFor({ state: "detached" });
    await hit(project);
    await active.waitFor();
    // A status lists the sessions; every other view leaves them to the tabs.
    await hit(aside.getByRole("tab", { name: /^待应答/ }));
    await button(aside, /^会话 应用商店回归检查/).waitFor();
    if (touch) {
      await hit(aside.getByRole("tab", { name: /^全舰队/ }));
      const more = button(berths, "工作区操作 2.0");
      await more.scrollIntoViewIfNeeded();
      const box = await more.boundingBox();
      assert.ok(box.width >= 44 && box.height >= 43.99, JSON.stringify(box));
      await more.tap();
      await button(page.getByRole("dialog"), "新建会话 · 2.0").tap();
      await page.getByRole("button", { name: "创建会话" }).first().waitFor();
    }
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.deepEqual(errors, []);
  });

test("右键和更多按钮打开同一个工作区菜单，双击改名，键盘可以打开和排序", async (step) => {
  const { page, aside, errors, group, names, back } = await open(
    step,
    chromium,
    1280,
    900,
    "?fleet=zones",
  );
  const berths = group("nova-companion");
  const old = button(berths, /^工作区 1\.0\.9 /);
  const rename = button(aside, "重命名工作区 1.0.9");
  await old.click({ button: "right" });
  await rename.waitFor();
  const more = button(berths, "工作区操作 1.0.9");
  await more.click();
  await rename.waitFor({ state: "detached" });
  await more.click();
  await rename.waitFor();
  await more.click();
  // The dots take a place kept for them, so nothing moves.
  await page.mouse.move(900, 600);
  const before = await old.boundingBox();
  await old.hover();
  assert.deepEqual(await old.boundingBox(), before);

  // The first click opens the workspace, which moves the list, so the second
  // one lands elsewhere. The button aimed at is still the one renamed.
  assert.equal(await page.locator("#target").count(), 0);
  await old.getByText("1.0.9", { exact: true }).dblclick();
  await berths.getByLabel("工作区名称 1.0.9").fill("1.1.0");
  await page.keyboard.press("Enter");
  const renamed = button(berths, /^(当前)?工作区 1\.1\.0 /);
  await renamed.waitFor();
  await back();

  const order = await names("nova-companion");
  await renamed.focus();
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(200);
  assert.deepEqual(await names("nova-companion"), order.toReversed());
  await renamed.focus();
  await page.keyboard.press("Enter");
  await page
    .locator("#target")
    .getByText(/"kind":"workspace"/)
    .waitFor();
  await back();
  assert.deepEqual(errors, []);
});

test("手指按住工作区按钮再拖动可换行排序，按住松手打开菜单", async (step) => {
  const { page, errors, group, names } = await open(
    step,
    chromium,
    390,
    844,
    "",
    { groupBy: "project" },
  );
  const project = "设计系统";
  const before = await names(project);
  assert.equal(before.length, 3);
  const input = await page.context().newCDPSession(page);
  const send = (type, touchPoints) =>
    input.send("Input.dispatchTouchEvent", { type, touchPoints });
  // The one on screen carries a word more in its label.
  const berth = (name) => group(project).getByRole("button", { name }).first();
  const middle = async (name) => {
    const box = await berth(name).boundingBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
  };
  await berth(before[2]).scrollIntoViewIfNeeded();
  const from = await middle(before[0]);
  const last = await middle(before[2]);
  const to = { x: last.box.x + last.box.width - 4, y: last.y };
  await send("touchStart", [{ x: from.x, y: from.y }]);
  await page.waitForTimeout(450);
  for (let i = 1; i <= 12; i++)
    await send("touchMove", [
      {
        x: from.x + ((to.x - from.x) * i) / 12,
        y: from.y + ((to.y - from.y) * i) / 12,
      },
    ]);
  await send("touchEnd", []);
  await page.waitForTimeout(300);
  const after = await names(project);
  assert.deepEqual(after, [before[1], before[2], before[0]]);
  assert.equal(await page.locator("#target").count(), 0);
  assert.equal(await page.getByRole("dialog").count(), 0);

  const held = await middle(after[1]);
  await send("touchStart", [{ x: held.x, y: held.y }]);
  await page.waitForTimeout(600);
  await send("touchEnd", []);
  const dialog = page.getByRole("dialog", { name: "工作区", exact: true });
  await button(dialog, /^重命名工作区 /).waitFor();
  assert.equal(await page.locator("#target").count(), 0);
  assert.deepEqual(errors, []);
});
