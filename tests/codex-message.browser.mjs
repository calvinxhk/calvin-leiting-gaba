import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium, webkit } from "playwright";

const sample = new URL(
  "../dist/demo.html?timeline=1&fleet=small",
  import.meta.url,
);
const headline = "Uploaded and verified preview images";

for (const engine of [chromium, webkit]) {
  const phone = engine === webkit;
  test(`浏览器完成提示 · ${engine.name()} · 标题换行、流式更新、切换主题与返回`, async (t) => {
    const browser = await engine.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({
      viewport: phone
        ? { width: 320, height: 640 }
        : { width: 1360, height: 800 },
      isMobile: phone,
      hasTouch: phone,
    });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(sample.href);
    const timeline = page.getByRole("region", { name: "会话时间线" });
    const status = timeline.getByText("浏览器操作完成", { exact: true });
    const title = timeline.getByText(headline, { exact: true });
    const last = timeline.getByText("已核对手机横屏下的预览效果");
    const press = async (name) => {
      const button = page
        .locator("header")
        .getByRole("button", { name, exact: true });
      if (!phone) return button.click();
      const box = await button.boundingBox();
      assert.ok(box.width >= 44 && box.height >= 44, name);
      await button.tap();
    };

    await title.waitFor();
    assert.equal(await status.count(), 2);
    assert.equal(await last.count(), 0);
    assert.doesNotMatch(
      await timeline.innerText(),
      /::browser|title=|已核对手机/,
    );
    const labelBox = await status.first().boundingBox();
    const titleBox = await title.boundingBox();
    if (phone) {
      assert.ok(titleBox.y >= labelBox.y + labelBox.height);
      assert.ok(titleBox.height > labelBox.height);
    } else {
      assert.ok(titleBox.x > labelBox.x + labelBox.width);
      assert.ok(Math.abs(titleBox.y - labelBox.y) < 2);
    }
    const ink = () => title.evaluate((node) => getComputedStyle(node).color);
    const dark = await ink();
    await press("切换主题");
    assert.notEqual(await ink(), dark);
    await press("模拟进度");
    await last.waitFor();
    assert.equal(await status.count(), 3);
    assert.doesNotMatch(await timeline.innerText(), /::browser|title=/);
    const fits = () =>
      timeline.evaluate((node) => node.scrollWidth <= node.clientWidth);
    assert.ok(await fits());
    if (phone) {
      await page.setViewportSize({ width: 667, height: 375 });
      await last.scrollIntoViewIfNeeded();
      const box = await last.boundingBox();
      assert.ok(box.y >= 0 && box.y + box.height <= 375);
      assert.ok(await timeline.evaluate((node) => node.scrollTop > 0));
      assert.ok(await fits());
    }
    await press("侧边栏");
    await page.locator("aside").waitFor();
    assert.equal(await timeline.count(), 0);
    await press("会话样例");
    await title.waitFor();
    assert.deepEqual(errors, []);
  });
}
