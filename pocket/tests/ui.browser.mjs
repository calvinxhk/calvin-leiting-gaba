import test from "node:test";
import assert from "node:assert/strict";
import { byButton, screen, fits, atBottom, search } from "./screen.mjs";

const exact = (p, name) => p.getByText(name, { exact: true });
async function start(t, options) {
  const p = await screen(t, options);
  await fits(p);
  await byButton(p, "先体验离线演示").click();
  await exact(p, "星港移动端布局走查").waitFor();
  await fits(p);
  return p;
}

for (const engine of ["chromium", "webkit"]) {
  test(engine + " · 320 窄屏配对异常、筛选、应答、滑到底、返回与退出", async (t) => {
    const p = await screen(t, { engine, width: 320, height: 568 });
    await fits(p);
    assert.equal(await p.locator('input[type="file"]').isVisible(), false);
    await p.getByLabel("配对链接", { exact: true }).fill("ws://192.168.0.10:6767");
    await byButton(p, "连接主机").click();
    await p.getByRole("alert").filter({ hasText: "TLS" }).waitFor();
    await byButton(p, "主机别名与密码").click();
    const password = p.getByPlaceholder("主机设置了密码时填写");
    await password.fill("fixture-only");
    await p.getByLabel("配对链接", { exact: true }).fill("wss://other.invalid");
    assert.equal(await password.inputValue(), "");
    await fits(p);
    await p
      .locator('input[type="file"]')
      .setInputFiles({ name: "sample.txt", mimeType: "text/plain", buffer: Buffer.from("sample") });
    await p.getByRole("alert").filter({ hasText: "PNG" }).waitFor();
    await byButton(p, "先体验离线演示").click();
    await exact(p, "星港移动端布局走查").waitFor();
    await fits(p);
    assert.equal(await p.locator(".entry").count(), 12);
    await p.getByLabel("选择主机").selectOption("mini");
    assert.equal(await p.locator(".entry").count(), 4);
    await p.getByLabel("选择主机").selectOption("");
    await p.locator(".tabs .attention").tap();
    assert.equal(await p.locator(".entry").count(), 2);
    await exact(p, "星港移动端布局走查").tap();
    await p.getByText("去应答").tap();
    await fits(p);
    await byButton(p, "允许本次").tap();
    await byButton(p, "确认允许本次").tap();
    await exact(p, "已同意本次操作").waitFor();
    await atBottom(p);
    await fits(p);
    await byButton(p, "返回").tap();
    assert.equal(await p.locator(".entry").count(), 1);
    await exact(p, "确认导出的文件范围").tap();
    await p.getByText("去应答").tap();
    assert.ok(await byButton(p, "提交回答").isDisabled());
    await exact(p, "只导出目录").tap();
    await byButton(p, "提交回答").tap();
    await exact(p, "已提交回答").waitFor();
    await p.goBack();
    await p.locator(".hub").waitFor();
    await p.locator(".tabs .all").tap();
    const last = exact(p, "准备发布说明");
    await last.scrollIntoViewIfNeeded();
    const before = await p.locator(".directory").evaluate((el) => el.scrollTop);
    assert.ok(before > 0);
    await last.tap();
    await byButton(p, "返回").tap();
    await p.waitForFunction(
      (y) => Math.abs(document.querySelector(".directory").scrollTop - y) < 4,
      before,
    );
    await byButton(p, "主机与设置").tap();
    await fits(p);
    await p.getByText("开源许可").tap();
    await p.locator(".licenses").filter({ hasText: "@getpaseo/client" }).waitFor();
    await fits(p);
    await byButton(p, "关闭").tap();
    await byButton(p, "退出演示").tap();
    await byButton(p, "先体验离线演示").waitFor();
    assert.equal(await p.getByLabel("配对链接", { exact: true }).inputValue(), "");
  });

  test(engine + " · 横竖屏切换、逐页读取 71 条消息、滚到底部与多会话草稿", async (t) => {
    const p = await start(t, { engine, width: 393, height: 852 });
    await exact(p, "回归长会话分页").click();
    await p.getByText("这条消息位于最新一页。").waitFor();
    await atBottom(p);
    assert.equal(await p.locator("article").count(), 24);
    await p.setViewportSize({ width: 667, height: 320 });
    await fits(p);
    await atBottom(p);
    await byButton(p, "更早的消息").click();
    await exact(p, "第 24 条记录").waitFor();
    assert.equal(await p.locator("article").count(), 24);
    await byButton(p, "更早的消息").click();
    await exact(p, "第 1 条记录").waitFor();
    assert.equal(await p.locator("article").count(), 23);
    await byButton(p, "更新的消息").click();
    await exact(p, "第 24 条记录").waitFor();
    await byButton(p, "最新消息").click();
    await p.getByText("这条消息位于最新一页。").waitFor();
    await atBottom(p);
    const box = p.getByLabel("消息", { exact: true });
    await box.fill("横屏草稿");
    await p.setViewportSize({ width: 667, height: 194 });
    await fits(p);
    assert.equal(await box.inputValue(), "横屏草稿");
    await p.setViewportSize({ width: 320, height: 640 });
    await byButton(p, "返回").click();
    await exact(p, "整理深色主题色板").click();
    assert.equal(await box.inputValue(), "");
    await byButton(p, "返回").click();
    await exact(p, "回归长会话分页").click();
    assert.equal(await box.inputValue(), "横屏草稿");
    await box.press("Enter");
    assert.ok((await box.inputValue()).includes("\n"));
    await byButton(p, "发送消息").click();
    await exact(p, "横屏草稿").waitFor();
    await p.getByText("已在本地演示中收到", { exact: false }).waitFor();
    await atBottom(p);
    await fits(p);
  });
}

test("桌面键盘搜索、输入法 Enter、换行、开新会话、取消停止与切换主题", async (t) => {
  const p = await start(t, { width: 1380, height: 860, touch: false, theme: "light" });
  await byButton(p, "切换深色").click();
  assert.equal(await p.locator("html").getAttribute("data-theme"), "dark");
  await p.keyboard.press("Control+k");
  assert.equal(await p.evaluate(() => document.activeElement.id), "search");
  const field = await search(p, "atlas");
  assert.equal(await p.locator(".entry").count(), 4);
  await field.press("Enter");
  const box = p.getByLabel("消息", { exact: true });
  await box.fill("第一行");
  await box.dispatchEvent("keydown", { key: "Enter", code: "Enter", isComposing: true });
  assert.equal(await box.inputValue(), "第一行");
  await box.press("Shift+Enter");
  await box.pressSequentially("OK");
  assert.equal(await box.inputValue(), "第一行\nOK");
  await box.press("Enter");
  await p.locator(".user").getByText("第一行 OK").waitFor();
  await byButton(p, "停止当前任务").click();
  await p.keyboard.press("Escape");
  await p.getByRole("dialog").waitFor({ state: "hidden" });
  await byButton(p, "返回").click();
  await byButton(p, "清空搜索").click();
  await byButton(p, "剩余燃料").click();
  await exact(p, "82%").waitFor();
  await p.keyboard.press("Escape");
  await p.locator(".new").click();
  await p.getByRole("dialog").getByLabel("主机", { exact: true }).selectOption("mini");
  await p.getByLabel("模型服务").selectOption("claude");
  await p.getByLabel("第一条消息").fill("桌面创建示例");
  await p.getByLabel("第一条消息").press("Control+Enter");
  await p.locator(".chatHead h2").filter({ hasText: "桌面创建示例" }).waitFor();
  assert.match(await p.locator(".chatHead .meta").innerText(), /构建机.*Claude Code/);
  await p.keyboard.press("Escape");
  await p.locator(".welcome").waitFor();
  await fits(p);
});

test("小屏横向列表、底部按钮、新建表单和拒绝确认均可触控", async (t) => {
  const p = await start(t, { width: 667, height: 320, theme: "light" });
  await exact(p, "准备发布说明").tap();
  await fits(p);
  await byButton(p, "返回").tap();
  await exact(p, "星港移动端布局走查").tap();
  await p.getByText("去应答").tap();
  await fits(p);
  await byButton(p, "拒绝").tap();
  await byButton(p, "确认拒绝").tap();
  await exact(p, "已拒绝").waitFor();
  await byButton(p, "返回").tap();
  await p.locator(".new").tap();
  await p.getByLabel("第一条消息").fill("小屏横向新任务");
  await fits(p);
  await byButton(p, "创建并发送").tap();
  await p.locator(".chatHead h2").filter({ hasText: "小屏横向新任务" }).waitFor();
  await atBottom(p);
  await fits(p);
});
