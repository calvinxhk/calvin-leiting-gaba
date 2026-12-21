import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

const preview = new URL("../dist/demo.html", import.meta.url).href;
const targets = [
  [chromium, 1440, 900],
  [webkit, 320, 568],
  [chromium, 812, 375],
];

for (const [engine, width, height] of targets) {
  test(
    engine.name() +
      " " +
      width +
      "×" +
      height +
      " 设置分层返回、键盘提交、触控编辑和取消",
    async (step) => {
      const browser = await engine.launch();
      step.after(() => browser.close());
      const touch = width < 1000;
      const page = await browser.newPage({
        viewport: { width, height },
        reducedMotion: "reduce",
        hasTouch: touch,
        isMobile: touch,
      });
      page.setDefaultTimeout(3400);
      const errors = [];
      page.on("pageerror", (err) => errors.push(err.message));
      await page.context().setOffline(true);
      await page.goto(preview);
      const button = (root, name) =>
        root
          .getByRole("button", { name, exact: typeof name === "string" })
          .first();
      const sidebar = page.locator("aside");
      const panel = touch ? page.getByRole("dialog") : sidebar;
      const config = () =>
        page.evaluate(() =>
          JSON.parse(localStorage.getItem("calvin-demo") || "{}"),
        );
      async function hit(action) {
        await action.waitFor();
        await action.scrollIntoViewIfNeeded();
        if (!touch) return action.press("Enter");
        const box = await action.boundingBox();
        assert.ok(
          box.height >= 44 &&
            box.width >= 44 &&
            box.x >= -1 &&
            box.x + box.width <= width + 1,
          JSON.stringify([String(action), box]),
        );
        return action.tap();
      }
      const press = (name) => hit(button(panel, name));
      const fits = async () => {
        assert.ok(
          await panel.evaluate(
            (el) =>
              el.scrollWidth <= el.clientWidth + 1 &&
              document.documentElement.scrollWidth <= innerWidth + 1,
          ),
        );
      };
      await hit(button(page, "侧边栏"));
      await hit(button(sidebar, "视图设置"));
      await press(/^排序 · /);
      await press("名称倒序");
      assert.equal((await config()).sort.product, "名称倒序");
      await fits();
      await press("返回");
      await press(/^字段 · /);
      const field = panel.getByRole("checkbox", { name: "模型", exact: true });
      await hit(field);
      assert.equal(await field.getAttribute("aria-checked"), "true");
      assert.ok((await config()).fields.agent.includes("模型"));
      await hit(panel.getByRole("checkbox", { name: "目录", exact: true }));
      await fits();
      await press("返回");
      await press(/^归组 · /);
      // Rows sit under their current project; the first checkbox is a header.
      const rows = () => panel.getByRole("checkbox");
      await hit(rows().nth(1));
      assert.equal(await rows().nth(1).getAttribute("aria-checked"), "true");
      assert.equal(await rows().first().getAttribute("aria-checked"), "mixed");
      const name = panel.getByPlaceholder("新项目名");
      await name.fill("星际漫游");
      await name.press("Enter");
      await panel.getByText("已选 0 / 15", { exact: true }).waitFor();
      assert.deepEqual(Object.values((await config()).mapping), ["星际漫游"]);
      await press(/^恢复到 /);
      assert.deepEqual((await config()).mapping, {});
      await hit(rows().nth(1));
      await press(/^移入 /);
      assert.equal(Object.keys((await config()).mapping).length, 1);
      await hit(panel.getByRole("tab", { name: "合并工作区" }));
      await hit(rows().last());
      await panel.getByPlaceholder("新文件夹名").fill("模拟轨道");
      await press("移入 模拟轨道");
      assert.deepEqual(Object.values((await config()).collections), [
        "模拟轨道",
      ]);
      await fits();
      await press("返回");
      await press(/^项目显隐 · /);
      const visibility = panel.getByRole("switch", {
        name: "显示项目 设计系统",
      });
      await hit(visibility);
      assert.equal(await visibility.getAttribute("aria-checked"), "false");
      await hit(visibility);
      await press("编辑创建者 设计系统");
      const author = panel.getByPlaceholder("输入姓名或昵称");
      await author.fill("未保存");
      await author.press("Escape");
      await author.waitFor({ state: "detached" });
      await press("编辑创建者 设计系统");
      assert.equal(await author.inputValue(), "");
      await author.fill("飞行员");
      await author.press("Enter");
      await panel.getByText("创建者 · 飞行员", { exact: true }).waitFor();
      await fits();
      await press("完成");

      await hit(button(sidebar, /^切换和管理主机/));
      const alias = panel.getByPlaceholder("主机别名");
      await press("编辑主机 构建机");
      await alias.fill("临时别名");
      await alias.press("Escape");
      await alias.waitFor({ state: "detached" });
      await press("编辑主机 构建机");
      assert.equal(await alias.inputValue(), "");
      await alias.fill("模拟构建舱");
      await alias.press("Enter");
      await press("编辑主机 模拟构建舱");
      await press("恢复原名");
      assert.equal(await alias.inputValue(), "");
      await press("保存");
      await button(panel, "编辑主机 构建机").waitFor();
      await fits();
      // Hosts add up while the picker stays open. Every host clears them.
      const host = (name) => panel.getByRole("checkbox", { name });
      const lab = host(/^构建机 · /);
      const mini = host(/^Mac mini · mini · /);
      await hit(lab);
      assert.equal(await lab.getAttribute("aria-checked"), "true");
      assert.equal(await mini.getAttribute("aria-checked"), "false");
      await hit(mini);
      assert.equal(await mini.getAttribute("aria-checked"), "true");
      assert.deepEqual((await config()).hostScopes.sort(), ["linux", "mini"]);
      // An offline host can't be added, the edit pencil still opens.
      assert.equal(
        await host(/^离线 归档机 · /).getAttribute("aria-disabled"),
        "true",
      );
      if (!touch) {
        // Space toggles without moving focus away from the row.
        await mini.press(" ");
        assert.equal(await mini.getAttribute("aria-checked"), "false");
        await mini.press(" ");
        assert.equal(await mini.getAttribute("aria-checked"), "true");
        assert.ok(await mini.evaluate((el) => el === document.activeElement));
      }
      await fits();
      await press(touch ? "关闭切换主机" : "关闭主机管理");
      const scope = button(sidebar, "切换和管理主机 · 构建机、Mac mini · mini");
      await scope.getByText("+1", { exact: true }).waitFor();
      await sidebar.getByRole("tab", { name: /^全舰队 39$/ }).waitFor();
      await hit(scope);
      await hit(lab);
      assert.deepEqual((await config()).hostScopes, ["mini"]);
      await press(touch ? "关闭切换主机" : "关闭主机管理");
      await button(sidebar, "切换和管理主机 · Mac mini · mini").waitFor();
      await hit(button(sidebar, /^切换和管理主机/));
      await press("查看全部主机");
      assert.deepEqual((await config()).hostScopes, []);
      await button(sidebar, "切换和管理主机 · 全部主机").waitFor();
      await button(sidebar, "视图设置").waitFor();
      assert.deepEqual(errors, []);
    },
  );
}
