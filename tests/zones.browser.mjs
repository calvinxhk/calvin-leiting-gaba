import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { seed } from "./open-projects.mjs";

// Two machines whose workspaces have names of their own, with most projects
// at rest. Only the bundled offline fixture is used.
const preview = new URL("../dist/demo.html", import.meta.url).href;
const button = (root, name) =>
  root.getByRole("button", { name, exact: typeof name === "string" }).first();

async function open(step, engine, width, height, query = "?fleet=zones") {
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
  const sidebar = page.locator("aside");
  const config = () =>
    page.evaluate(() =>
      JSON.parse(localStorage.getItem("calvin-demo") || "{}"),
    );
  // Touch on a phone, the keyboard on a desktop.
  async function hit(item) {
    await item.scrollIntoViewIfNeeded();
    if (!touch) return item.press("Enter");
    const box = await item.boundingBox();
    assert.ok(
      box.width >= 44 && box.height >= 44 && box.x + box.width <= width + 1,
      JSON.stringify([String(item), box]),
    );
    await item.tap();
  }
  const enter = async () => {
    await page.goto(preview + query);
    await hit(button(page, "侧边栏"));
  };
  return { page, sidebar, errors, config, hit, touch, enter };
}

const laptop = /^工作 MacBook Pro · 3 会话$/;
const mini = /^工作室 Mac mini · 3 会话$/;

for (const [engine, width, height] of [
  [chromium, 1440, 900],
  [webkit, 320, 640],
  [chromium, 812, 375],
])
  test(`${engine.name()} ${width}×${height} 主机各成一区：工作区直接打开，会话收起，空闲项目合并`, async (step) => {
    const { page, sidebar, errors, config, hit, touch, enter } = await open(
      step,
      engine,
      width,
      height,
    );
    await enter();
    const session = (name) => button(sidebar, new RegExp("^会话 " + name));
    const row = button(sidebar, /^项目 nova-companion · 1\.1\.0 /);
    await row.waitFor();
    // The row opens the workspace and leaves its sessions folded.
    await hit(row);
    const target = page.locator("#target");
    await target.getByText(/small-nova-companion-1\.1\.0/).waitFor();
    await button(page, /^模拟跳转/).click();
    assert.equal(await session("多音字校对").count(), 0);
    const toggle = button(sidebar, /会话 · nova-companion · 1 会话$/);
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    await hit(toggle);
    await session("多音字校对").waitFor();
    assert.equal(await toggle.getAttribute("aria-expanded"), "true");
    await hit(toggle);
    await session("多音字校对").waitFor({ state: "detached" });

    // Four projects at rest share one row.
    const shelf = button(sidebar, "空闲项目 4");
    const idle = button(sidebar, /^项目 nova-user · 登录测试/);
    assert.equal(await idle.count(), 0);
    await hit(shelf);
    await idle.scrollIntoViewIfNeeded();
    await hit(shelf);
    await idle.waitFor({ state: "detached" });

    // Folding a host leaves its plate, and remembers it.
    const plate = button(sidebar, laptop);
    await hit(plate);
    await row.waitFor({ state: "detached" });
    assert.equal((await config()).fold["host:laptop"], true);

    // The other host's question shows itself; the session at work does not.
    const question = session("应用商店回归检查");
    await question.scrollIntoViewIfNeeded();
    assert.equal(await session("崩溃日志归类").count(), 0);
    await hit(question);
    await target.getByText(/"kind":"agent"/).waitFor();
    await button(page, /^模拟跳转/).click();

    // A folded host still says how many sessions wait.
    const other = button(sidebar, mini);
    await hit(other);
    await other.getByLabel("1 待应答").waitFor();
    await page.reload();
    await hit(button(page, "侧边栏"));
    assert.equal(await other.getAttribute("aria-expanded"), "false");
    assert.equal(await plate.getAttribute("aria-expanded"), "false");

    // A tab lists the sessions themselves, inside the hosts left open.
    await hit(plate);
    await sidebar.getByRole("tab", { name: /^航行中/ }).click();
    await session("侧栏区域设计").waitFor();
    // The workspace keeps its place between the project and its sessions.
    const port = button(sidebar, /^(当前)?项目 nova-port · 视图优化/);
    await port.getByText("视图优化", { exact: true }).waitFor();
    await sidebar.getByRole("tab", { name: /^全舰队/ }).click();
    await session("侧栏区域设计").waitFor({ state: "detached" });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (touch) await hit(button(page, "塔台"));
    assert.deepEqual(errors, []);
  });

for (const [engine, width, height] of [
  [chromium, 1440, 560],
  [webkit, 390, 700],
  [chromium, 812, 375],
])
  test(`${engine.name()} ${width}×${height} 主机名牌滚动时留在顶部，不挡住要操作的行`, async (step) => {
    const { page, sidebar, errors, enter } = await open(
      step,
      engine,
      width,
      height,
      "",
    );
    await enter();
    const plate = button(sidebar, /^构建机 · \d+ 会话$/);
    await plate.waitFor();
    const row = button(sidebar, /^项目 Nebula · 服务/);
    const top = () =>
      plate.evaluate((node) => {
        let list = node.parentElement;
        while (!/auto|scroll/.test(getComputedStyle(list).overflowY))
          list = list.parentElement;
        return (
          node.getBoundingClientRect().top - list.getBoundingClientRect().top
        );
      });
    await sidebar.evaluate((aside) => {
      const list = [...aside.querySelectorAll("*")].find(
        (node) =>
          /auto|scroll/.test(getComputedStyle(node).overflowY) &&
          node.scrollHeight > node.clientHeight + 100,
      );
      list.scrollTop = 420;
    });
    await page.waitForTimeout(200);
    // A phone on its side has no height to spare for it.
    if (height < 480) assert.ok((await top()) < -40);
    else assert.ok(Math.abs(await top()) <= 4, String(await top()));
    // Scrolling up to a row stops it under the plate, not behind it.
    const first = button(sidebar, /^项目 设计系统 · 服务/);
    await row.scrollIntoViewIfNeeded();
    await first.scrollIntoViewIfNeeded();
    const covered = await first.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const hit = document.elementFromPoint(
        box.x + box.width / 2,
        box.y + box.height / 2,
      );
      return !node.contains(hit);
    });
    assert.equal(covered, false);
    assert.deepEqual(errors, []);
  });

for (const [engine, width, height] of [
  [chromium, 1440, 900],
  [webkit, 320, 640],
])
  test(`${engine.name()} ${width}×${height} 主机颜色和机型可以自选并保留`, async (step) => {
    const { page, sidebar, errors, config, hit, touch, enter } = await open(
      step,
      engine,
      width,
      height,
    );
    await enter();
    const panel = touch ? page.getByRole("dialog") : sidebar;
    await hit(button(sidebar, /^切换和管理主机/));
    await hit(button(panel, /^编辑主机 工作室/));
    const tone = panel.getByRole("radio", { name: "松青", exact: true });
    const glyph = panel.getByRole("radio", { name: "服务器", exact: true });
    for (const radio of [tone, glyph]) {
      await radio.scrollIntoViewIfNeeded();
      const box = await radio.boundingBox();
      assert.ok(!touch || (box.width >= 44 && box.height >= 44));
      if (touch) await radio.tap();
      else await radio.press("Space");
      assert.equal(await radio.getAttribute("aria-checked"), "true");
    }
    await hit(button(panel, "保存"));
    await page.waitForFunction(
      () =>
        JSON.parse(localStorage.getItem("calvin-demo") || "{}").hostProfiles
          ?.mini?.color === "olive",
    );
    assert.equal((await config()).hostProfiles.mini.glyph, "server");
    assert.deepEqual(errors, []);
  });

test("双击工作区名改工作区，双击项目名改项目，单台主机时不分区", async (step) => {
  const { page, sidebar, errors, enter } = await open(
    step,
    chromium,
    1440,
    900,
  );
  await enter();
  await sidebar.getByText("1.1.0", { exact: true }).dblclick();
  await sidebar.getByLabel("工作区名称 1.1.0").fill("1.2.0");
  await page.keyboard.press("Enter");
  await button(sidebar, /^(当前)?项目 nova-companion · 1\.2\.0/).waitFor();
  const row = button(sidebar, /^(当前)?项目 nova-port · /);
  await row.getByText("nova-port", { exact: true }).dblclick();
  await sidebar.getByLabel("项目名称 nova-port").fill("nova-dock");
  await page.keyboard.press("Enter");
  await button(sidebar, /^(当前)?项目 nova-dock · 视图优化/).waitFor();
  assert.deepEqual(errors, []);

  const single = await open(step, chromium, 1440, 900, "?fleet=single");
  await seed(single.page, { groupBy: "host" });
  await single.enter();
  await button(single.sidebar, /^项目 Nebula/).waitFor();
  assert.equal(
    await button(single.sidebar, /^Mac mini · \d+ 会话$/).count(),
    0,
  );
  await button(single.sidebar, "视图设置").click();
  assert.equal(
    await single.sidebar.getByRole("tab", { name: "按主机" }).count(),
    0,
  );
  assert.deepEqual(single.errors, []);
});
