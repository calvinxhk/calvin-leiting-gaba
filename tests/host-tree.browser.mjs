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
      " 侧栏按主机分组、折叠主机段并切回",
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
          box.height >= 44 && box.x >= -1 && box.x + box.width <= width + 1,
          JSON.stringify([String(action), box]),
        );
        return action.tap();
      }
      const button = (root, name) =>
        root
          .getByRole("button", { name, exact: typeof name === "string" })
          .first();
      async function setGroup(label) {
        await hit(button(sidebar, "视图设置"));
        await hit(panel.getByRole("tab", { name: label }));
        await hit(
          touch ? button(page, "关闭视图设置") : button(sidebar, "视图设置"),
        );
      }
      await hit(button(page, "侧边栏"));
      // Hosts lead from the start when there are several.
      const head = sidebar.getByRole("button", { name: /^构建机 · \d+ 会话$/ });
      await head.waitFor();
      assert.equal(await head.getAttribute("aria-expanded"), "true");
      await hit(head);
      await page.waitForFunction(() =>
        Object.entries(
          JSON.parse(localStorage.getItem("calvin-demo") || "{}").fold || {},
        ).some(([key, value]) => key.startsWith("host:") && value),
      );
      assert.equal(await head.getAttribute("aria-expanded"), "false");
      await hit(head);
      assert.ok(
        await sidebar.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      await setGroup("按项目");
      assert.equal((await config()).groupBy, "project");
      await head.waitFor({ state: "detached" });
      await setGroup("按主机");
      assert.equal((await config()).groupBy, "host");
      await head.waitFor();
      assert.deepEqual(errors, []);
    },
  );
}
