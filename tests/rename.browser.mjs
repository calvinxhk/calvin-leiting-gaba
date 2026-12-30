import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium, webkit } from "playwright";
import { flat, seed } from "./open-projects.mjs";

const preview = new URL("../dist/demo.html", import.meta.url).href;
const button = (root, name) =>
  root.getByRole("button", { name, exact: typeof name === "string" }).first();

async function open(step, engine, options, query = "") {
  const browser = await engine.launch();
  step.after(() => browser.close());
  const page = await browser.newPage({
    reducedMotion: "reduce",
    ...options,
  });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await seed(page, flat("设计系统"));
  await page.context().setOffline(true);
  await page.goto(preview + query);
  return { page, errors, sidebar: page.locator("aside") };
}

for (const engine of [chromium, webkit])
  test(
    engine.name() + " 双击侧栏标题改名：会话、工作区、项目和主机",
    async (step) => {
      const { page, errors, sidebar } = await open(step, engine, {
        viewport: { width: 1280, height: 2600 },
      });
      await button(page, "侧边栏").click();

      // Enter saves. The name is selected, so typing replaces it.
      await sidebar.getByText("导出进度", { exact: true }).first().dblclick();
      const session = sidebar.getByLabel(/^会话名称 /);
      await session.waitFor();
      assert.equal(await session.inputValue(), "导出进度");
      await page.keyboard.type("导出 2.0 进度");
      await page.keyboard.press("Enter");
      await sidebar.getByText("导出 2.0 进度", { exact: true }).waitFor();
      assert.equal(await session.count(), 0);

      // Escape keeps the name; so does an empty field.
      for (const text of ["不要保存", ""]) {
        await sidebar.getByText("导出 2.0 进度", { exact: true }).dblclick();
        await session.fill(text);
        await session.press(text ? "Escape" : "Enter");
        await session.waitFor({ state: "detached" });
        await sidebar.getByText("导出 2.0 进度", { exact: true }).waitFor();
      }

      // Leaving the field saves too.
      await sidebar.getByText("导出 2.0 进度", { exact: true }).dblclick();
      await session.fill("移开就保存");
      await page.waitForTimeout(850);
      await sidebar.getByRole("tab").first().click();
      await sidebar.getByText("移开就保存", { exact: true }).waitFor();
      await sidebar.getByRole("tab").last().click();

      // A row that folds ends up as it was before the double-click.
      const project = button(sidebar, /项目 Nebula/);
      const before = await project.getAttribute("aria-expanded");
      await project.getByText("Nebula", { exact: true }).dblclick();
      const field = sidebar.getByLabel("项目名称 Nebula");
      await field.fill("星云");
      await field.press("Enter");
      const renamed = button(sidebar, /项目 星云/);
      await renamed.waitFor();
      assert.equal(await renamed.getAttribute("aria-expanded"), before);
      assert.equal(await button(sidebar, /项目 Nebula/).count(), 0);

      // The buttons of a project with several workspaces rename the same way.
      await button(sidebar, "视图设置").click();
      await sidebar.getByRole("tab", { name: "分层", exact: true }).click();
      await button(sidebar, "视图设置").click();
      const folder = button(sidebar, /工作区 整理产品需求与设计稿/);
      await folder.getByText("整理产品需求与设计稿").dblclick();
      await sidebar.getByLabel(/^工作区名称 /).fill("2.0");
      await page.keyboard.press("Enter");
      await button(sidebar, /工作区 2\.0/).waitFor();

      // Hosts take the alias this device shows.
      await button(sidebar, "视图设置").click();
      await sidebar.getByRole("tab", { name: "按主机" }).click();
      await button(sidebar, "视图设置").click();
      await sidebar.getByText("构建机", { exact: true }).last().dblclick();
      await sidebar.getByLabel("主机名称 构建机").fill("机房");
      await page.keyboard.press("Enter");
      const head = button(sidebar, /^机房 · \d+ 会话$/);
      await head.waitFor();
      assert.equal(await head.getAttribute("aria-expanded"), "true");
      assert.deepEqual(errors, []);
    },
  );

test("键盘从会话详情改名，单击仍直接打开会话", async (step) => {
  const { page, errors, sidebar } = await open(step, chromium, {
    viewport: { width: 1280, height: 2600 },
  });
  await button(page, "侧边栏").click();
  await sidebar.getByText("导出进度", { exact: true }).first().click();
  await page.locator("#target", { hasText: /"kind":"agent"/ }).waitFor();
  assert.equal(await sidebar.getByLabel(/^会话名称 /).count(), 0);
  await button(sidebar, "更多操作 导出进度").press("Enter");
  await button(sidebar, "重命名会话 导出进度").press("Enter");
  const field = sidebar.getByLabel("会话名称");
  await field.fill("键盘改名");
  await field.press("Enter");
  await sidebar.getByText("键盘改名", { exact: true }).waitFor();
  assert.deepEqual(errors, []);
});

for (const [width, height] of [
  [320, 568],
  [812, 375],
])
  test(width + "×" + height + " 触屏从会话菜单改名", async (step) => {
    const { page, errors, sidebar } = await open(step, webkit, {
      viewport: { width, height },
      isMobile: true,
      hasTouch: true,
    });
    await button(page, "侧边栏").tap();
    const dialog = page.getByRole("dialog");
    // Rows below the fold are not mounted until the list scrolls to them.
    const more = button(sidebar, /^更多操作 导出进度/);
    for (let i = 0; i < 20 && !(await more.count()); i++) {
      await sidebar
        .getByRole("button", { name: /^更多操作 / })
        .last()
        .scrollIntoViewIfNeeded();
      await page.waitForTimeout(50);
    }
    await more.tap();
    const entry = button(dialog, "重命名会话 导出进度");
    await entry.scrollIntoViewIfNeeded();
    const box = await entry.boundingBox();
    assert.ok(box.height >= 44 && box.width >= 44, JSON.stringify(box));
    await entry.tap();
    await dialog.getByLabel("会话名称").fill("手机改名");
    const save = button(dialog, "保存");
    await save.scrollIntoViewIfNeeded();
    const target = await save.boundingBox();
    assert.ok(target.height >= 44 && target.y + target.height <= height);
    await save.tap();
    await sidebar.getByText("手机改名", { exact: true }).waitFor();
    await dialog.waitFor({ state: "detached" });
    assert.deepEqual(errors, []);
  });

for (const [engine, width, height, mode] of [
  [chromium, 1440, 900, "denied"],
  [webkit, 320, 568, "save"],
  [chromium, 667, 375, "denied"],
  [webkit, 375, 812, "retry"],
]) {
  test(
    width +
      "×" +
      height +
      " 项目菜单明确同步范围，拒绝后保留输入，部分成功时可重试",
    async (step) => {
      const touch = width < 1000;
      const { page, sidebar, errors } = await open(
        step,
        engine,
        {
          viewport: { width, height },
          isMobile: touch,
          hasTouch: touch,
        },
        "?fleet=small&rename=" + mode,
      );
      const hit = async (target) => {
        if (!touch) return target.press("Enter");
        await target.scrollIntoViewIfNeeded();
        const box = await target.boundingBox();
        assert.ok(
          box.width >= 44 &&
            box.height >= 44 &&
            box.x >= 0 &&
            box.x + box.width <= width + 1 &&
            box.y >= 0 &&
            box.y + box.height <= height + 1,
          JSON.stringify(box),
        );
        await target.tap();
      };
      await button(page, "侧边栏").click();
      const root = touch ? page.getByRole("dialog") : sidebar;
      const menu = button(sidebar, "项目操作 nova-companion");
      const project = button(sidebar, /^项目 nova-companion /);
      if (!touch) await project.hover();
      else if ((await project.getAttribute("aria-expanded")) === "false")
        await project.tap();
      await hit(menu);
      await hit(button(root, "重命名项目 nova-companion"));
      await root.getByText(/将同步修改 2 个项目/).waitFor();
      const field = root.getByLabel("项目名称");
      const settings = () =>
        page.evaluate(() => localStorage.getItem("calvin-demo"));
      const previous = await settings();
      await field.fill("星港工作室");
      if (touch) await hit(button(root, "保存"));
      else await field.press("Enter");
      if (mode === "retry") {
        await root.getByText(/还有 1 个项目未能改名/).waitFor();
        await root.getByText(/将同步修改 1 个项目/).waitFor();
        assert.equal(await field.inputValue(), "星港工作室");
        await hit(button(root, "保存"));
      }
      if (mode === "denied") {
        await root.getByText(/没有项目改名权限/).waitFor();
        assert.equal(await field.inputValue(), "星港工作室");
        assert.equal(await settings(), previous);
        if (touch) await hit(button(root, "取消"));
        else await field.press("Escape");
        await menu.waitFor({ state: "attached" });
        assert.equal(await button(sidebar, /^项目 星港工作室/).count(), 0);
      } else {
        await button(sidebar, /^项目 星港工作室/).waitFor();
        assert.equal(await menu.count(), 0);
      }
      await field.waitFor({ state: "detached" });
      if (touch) await root.waitFor({ state: "detached" });
      assert.deepEqual(errors, []);
    },
  );
}
