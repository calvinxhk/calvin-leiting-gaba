import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { seed } from "./open-projects.mjs";

// From the launch button to a running session. Only the bundled offline
// fixture is used, so nothing here reaches a real host.
const preview = new URL("../dist/demo.html", import.meta.url).href;
const button = (root, name) =>
  root.getByRole("button", { name, exact: typeof name === "string" }).first();

async function open(step, engine, viewport, query = "?fleet=zones", config) {
  const browser = await engine.launch();
  step.after(() => browser.close());
  const touch = viewport.width < 1000;
  const page = await browser.newPage({
    viewport,
    hasTouch: touch,
    isMobile: touch,
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  if (config) await seed(page, config);
  await page.goto(preview + query);
  const side = button(page, "侧边栏");
  await (touch ? side.tap() : side.click());
  return { page, aside: page.locator("aside"), errors };
}

const message = (aside) => aside.getByLabel("首条消息（选填）");
const start = (aside) => button(aside, /^在 .+ 新建会话$/);
const launched = (page) => page.locator("#target").getByText(/demo-/).waitFor();

test("按钮写明去处，键盘能一路换位置、发送，草稿不丢，下次沿用这台主机的设置", async (step) => {
  const { page, aside, errors } = await open(step, chromium, {
    width: 1400,
    height: 900,
  });
  const laptop = "nova-port · 视图优化 · 工作 MacBook Pro";
  // With nothing on screen it points at the last workspace used, and it stays
  // put under every status tab.
  for (const name of [/^待应答 /, /^已靠港 /, /^航行中 /, /^全舰队 /]) {
    await aside.getByRole("tab", { name }).click();
    await button(aside, "在 " + laptop + " 新建会话").waitFor();
  }
  await start(aside).focus();
  await page.keyboard.press("Enter");
  // The message comes first and is ready to type in.
  await button(aside, "更换位置 · " + laptop).waitFor();
  await page.keyboard.type("补一版引导页文案");
  assert.equal(await message(aside).inputValue(), "补一版引导页文案");
  await button(aside, "提供方 · Codex").waitFor();

  // Looking for another place and coming back leaves the draft alone.
  await button(aside, "更换位置 · " + laptop).press("Enter");
  const search = aside.getByLabel("查找位置");
  await search.waitFor();
  assert.equal(await message(aside).isVisible(), false);
  await page.keyboard.press("Escape");
  assert.equal(await message(aside).inputValue(), "补一版引导页文案");

  // Typing narrows the list, and Enter takes the first match.
  await button(aside, "更换位置 · " + laptop).press("Enter");
  await search.fill("mini 2.0");
  const places = aside.getByRole("button", { name: /^放到 / });
  assert.deepEqual(
    await places.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("aria-label")),
    ),
    ["放到 工作室 Mac mini · nova-companion · 2.0"],
  );
  await search.press("Enter");
  const mini = "nova-companion · 2.0 · 工作室 Mac mini";
  await button(aside, "更换位置 · " + mini).waitFor();
  assert.equal(await message(aside).inputValue(), "补一版引导页文案");
  await button(aside, "提供方 · Codex").press("Enter");
  await button(aside, "选择 Claude").press("Enter");
  await button(aside, "提供方 · Claude").waitFor();
  await message(aside).press("ControlOrMeta+Enter");
  await launched(page);
  assert.match(await page.locator("#target").textContent(), /mini/);

  // The button now points at the workspace on screen, with the same setup.
  await button(aside, "在 " + mini + " 新建会话").click();
  await button(aside, "提供方 · Claude").waitFor();
  // The other host has had no session from here, so it keeps its own.
  await button(aside, "更换位置 · " + mini).click();
  await button(aside, /^放到 工作 MacBook Pro · nova-port/).click();
  await button(aside, "提供方 · Codex").waitFor();
  await button(aside, "关闭新建会话").click();
  await start(aside).waitFor();
  assert.deepEqual(errors, []);
});

test("选位置只有一页：按主机分区，牌子直达，新工作区单独选项目", async (step) => {
  const { page, aside, errors } = await open(step, chromium, {
    width: 1400,
    height: 900,
  });
  await button(aside, /^更换位置 · /).click();
  await aside.getByText("选择位置", { exact: true }).waitFor();
  const labels = (pattern) =>
    aside
      .getByRole("button", { name: pattern })
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("aria-label")),
      );
  const places = await labels(/^放到 /);
  assert.equal(new Set(places).size, places.length);
  assert.equal(places.filter((name) => name.includes("MacBook")).length, 7);
  assert.equal(places.filter((name) => name.includes("mini")).length, 2);
  assert.deepEqual(await labels(/^从头开始 · /), [
    "从头开始 · 工作 MacBook Pro",
    "从头开始 · 工作室 Mac mini",
  ]);
  await aside.getByLabel("查找位置").fill("没有这个项目");
  await aside.getByText("没有找到", { exact: true }).waitFor();
  await aside.getByLabel("查找位置").fill("");

  await button(aside, "＋ 新工作区").click();
  assert.equal((await labels(/^放到 /)).length, 0);
  await button(aside, "返回选择位置").click();
  await button(aside, "＋ 新工作区").click();
  await button(aside, "新建工作区 工作室 Mac mini · nova-companion").click();
  await button(aside, "返回选择位置").click();
  await aside.getByText("选择位置", { exact: true }).waitFor();
  await button(aside, "关闭选择位置").click();

  // A project with one workspace goes straight to it, and its menu starts
  // another one.
  const project = button(aside, /^(当前)?(项目|工作区) nova-port/);
  await project.hover();
  await button(aside, "新建 · nova-port").click();
  await button(aside, /^更换位置 · nova-port · 视图优化/).waitFor();
  await button(aside, "关闭新建会话").click();
  await project.hover();
  await button(aside, "项目操作 nova-port").click();
  await button(aside, "新建工作区 · nova-port").click();
  await aside.getByLabel("工作区名称").fill("3.0");
  await page.keyboard.press("Enter");
  await button(aside, /^更换位置 · nova-port · 3\.0/).waitFor();
  await button(aside, "关闭新建会话").click();
  assert.deepEqual(errors, []);
});

test("从头开始：旧主机说明原因，换主机后草稿还在，归在无项目下", async (step) => {
  const { page, aside, errors } = await open(
    step,
    chromium,
    { width: 1400, height: 900 },
    "",
    { groupBy: "project" },
  );
  await button(aside, /^更换位置 · /).click();
  await button(aside, "从头开始 · 构建机").focus();
  await page.keyboard.press("Enter");
  await button(aside, "更换位置 · 从头开始 · 构建机").waitFor();
  await message(aside).fill("随手查个问题");
  await button(aside, "创建并发送").click();
  await aside.getByText(/需要 Paseo 0\.22/).waitFor();
  // A host that drops off keeps the draft and says so.
  await button(page, "构建机离线").click();
  await aside.getByText(/主机不可用/).waitFor();
  assert.equal(await button(aside, "创建并发送").isDisabled(), true);
  assert.equal(await message(aside).inputValue(), "随手查个问题");
  await button(aside, "更换位置 · 从头开始 · 构建机").click();
  await button(aside, /^从头开始 · Mac mini/).click();
  await aside.getByText(/需要 Paseo 0\.22/).waitFor({ state: "detached" });
  assert.equal(await message(aside).inputValue(), "随手查个问题");
  await button(aside, "创建并发送").click();
  await launched(page);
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
  assert.equal(await button(aside, "新建工作区 · 无项目").count(), 0);
  await button(aside, /^归档工作区 /).press("Enter");
  await aside.getByText(/归档可能永久删除目录及其中的文件/).waitFor();
  assert.equal(await aside.getByText("保留磁盘目录").count(), 0);
  await button(aside, "确认归档").press("Enter");
  await aside
    .getByText(/仍有 1 个会话在运行.*托管目录中有 3 项内容/s)
    .waitFor();
  await button(aside, "取消").press("Enter");
  await group.hover();
  await button(aside, "新建 · 无项目").click();
  await button(aside, /^更换位置 · 从头开始 · Mac mini/).waitFor();
  await button(aside, "关闭新建会话").click();
  assert.deepEqual(errors, []);
});

test("只有一台主机时不提主机名，窄侧栏里按钮不溢出", async (step) => {
  const { aside, errors } = await open(
    step,
    chromium,
    { width: 1400, height: 900 },
    "?fleet=single",
  );
  const label = await start(aside).getAttribute("aria-label");
  assert.doesNotMatch(label, /设计工作站|Mac mini|构建机/);
  await aside.evaluate((node) => {
    node.style.width = "230px";
    node.style.minWidth = "0";
  });
  const [deck, plate, frame] = await Promise.all([
    start(aside).boundingBox(),
    button(aside, /^更换位置 · /).boundingBox(),
    aside.boundingBox(),
  ]);
  assert.ok(deck.width >= 90, JSON.stringify(deck));
  assert.ok(plate.x >= deck.x + deck.width - 1);
  assert.ok(plate.x + plate.width <= frame.x + frame.width);
  assert.deepEqual(errors, []);
});

for (const [engine, name] of [
  [chromium, "Chromium"],
  [webkit, "WebKit"],
])
  test(
    "手机竖屏和横屏：换位置、滚到底、返回和发送，触控目标足够大 · " + name,
    async (step) => {
      const { page, aside, errors } = await open(step, engine, {
        width: 320,
        height: 640,
      });
      const hit = async (item) => {
        await item.scrollIntoViewIfNeeded();
        const box = await item.boundingBox();
        const { width, height } = page.viewportSize();
        assert.ok(
          box.width >= 43.99 &&
            box.height >= 43.99 &&
            box.x >= 0 &&
            box.x + box.width <= width + 1 &&
            box.y >= 0 &&
            box.y + box.height <= height + 1,
          JSON.stringify([String(item), box]),
        );
        await item.tap();
      };
      for (const viewport of [
        { width: 320, height: 640 },
        { width: 667, height: 375 },
      ]) {
        await page.setViewportSize(viewport);
        // Turning the phone moves the button into or out of the list.
        await page.waitForTimeout(200);
        await hit(start(aside));
        // The keyboard waits until it is asked for.
        await message(aside).waitFor();
        assert.equal(
          await message(aside).evaluate(
            (node) => node === document.activeElement,
          ),
          false,
        );
        await message(aside).fill("手机上写的草稿");
        for (const label of [/^提供方 · /, /^模型 · /, /^权限 · /]) {
          await hit(button(aside, label));
          await hit(button(aside, label));
        }
        await hit(button(aside, /^更换位置 · /));
        await hit(button(aside, "返回新建会话"));
        await hit(button(aside, /^更换位置 · /));
        await hit(button(aside, "从头开始 · 工作室 Mac mini"));
        await button(aside, "更换位置 · 从头开始 · 工作室 Mac mini").waitFor();
        assert.equal(await message(aside).inputValue(), "手机上写的草稿");
        await hit(button(aside, "关闭新建会话"));
        await start(aside).waitFor();
      }
      await hit(button(aside, /^更换位置 · /));
      await hit(button(aside, "关闭选择位置"));
      await hit(button(aside, /^更换位置 · /));
      await hit(button(aside, "放到 工作室 Mac mini · nova-companion · 2.0"));
      await message(aside).fill("检查新引导页");
      await hit(button(aside, "创建并发送"));
      await launched(page);
      assert.deepEqual(errors, []);
    },
  );

test("手机从头开始后核对托管目录警告，横屏能滚到底、看到所有原因并取消", async (step) => {
  const { page, aside, errors } = await open(
    step,
    chromium,
    { width: 320, height: 568 },
    "?fleet=small",
    { groupBy: "project", workspaceView: "flat" },
  );
  await button(aside, /^更换位置 · /).tap();
  await button(aside, /^从头开始 · 工作笔记本/).tap();
  await message(aside).fill("核对目录保留范围");
  await button(aside, "创建并发送").tap();
  await launched(page);
  await page.locator("#target").tap();
  const project = button(aside, /^(当前)?项目 无项目/);
  await project.scrollIntoViewIfNeeded();
  if ((await project.getAttribute("aria-expanded")) === "false")
    await project.tap();
  await button(aside, "项目操作 无项目").tap();
  const sheet = page.getByRole("dialog");
  assert.equal(await button(sheet, /^重命名项目 /).count(), 0);
  await button(sheet, /^归档工作区 /).tap();
  await sheet.getByText(/归档可能永久删除目录及其中的文件/).waitFor();
  assert.equal(await sheet.getByText("保留磁盘目录").count(), 0);
  await page.setViewportSize({ width: 667, height: 375 });
  const hit = async (label) => {
    const target = button(sheet, label);
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    assert.ok(
      box.height >= 44 &&
        box.width >= 44 &&
        box.y >= 0 &&
        box.y + box.height <= 376,
      JSON.stringify(box),
    );
    await target.tap();
  };
  await hit("确认归档");
  const warning = sheet.getByText(
    /仍有 1 个会话在运行.*托管目录中有 3 项内容/s,
  );
  await warning.scrollIntoViewIfNeeded();
  assert.ok(
    await warning.evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
  );
  await hit("取消");
  await sheet.waitFor({ state: "detached" });
  await project.waitFor();
  assert.deepEqual(errors, []);
});
