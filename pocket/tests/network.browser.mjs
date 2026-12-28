import test from "node:test";
import assert from "node:assert/strict";
import { byButton, screen, fits, atBottom } from "./screen.mjs";
import { testHost } from "./host.mjs";

async function pair(t, options = {}) {
  const host = await testHost(options);
  t.after(async () => {
    await host.close();
    assert.deepEqual(
      host.errors.map((e) => e.message.slice(0, 120)),
      [],
    );
  });
  const p = await screen(t, { engine: options.engine });
  if (options.image) {
    await p
      .locator('input[type="file"]')
      .setInputFiles({ name: "sample.png", mimeType: "image/png", buffer: await host.qr() });
  } else await p.getByLabel("配对链接", { exact: true }).fill(host.link);
  await byButton(p, "连接主机").click();
  return { host, p };
}
test("识别离线二维码，官方 SDK 加密订阅、收发、审批、取消、新建和读取额度", async (t) => {
  const { host, p } = await pair(t, { image: true });
  await p.getByText("本地连接检查", { exact: true }).click();
  await p.getByText("安全连接已建立").waitFor();
  assert.deepEqual(host.modes, ["protected"]);
  assert.equal(host.events.filter((e) => e.type === "fetch_agents_request").length, 1);
  assert.equal(host.events[0].clientType, "browser");
  const query = host.events.find((e) => e.type === "fetch_agent_timeline_request");
  assert.equal(query.limit, 24);
  assert.equal(query.wholeTurns, false);
  assert.equal(query.projection, "projected");
  await p.getByLabel("消息", { exact: true }).fill("只发一次");
  await byButton(p, "发送消息").click();
  await p.getByText("回执已送达").waitFor();
  assert.equal(host.sent.length, 1);
  host.append("alpha", { type: "assistant_message", text: "来自主机的新片段" });
  await p.getByText("来自主机的新片段").waitFor();
  await byButton(p, "返回").click();
  await p.getByText("模拟应答", { exact: true }).click();
  await p.getByText("去应答").click();
  await byButton(p, "允许本次").click();
  assert.ok(!host.events.some((e) => e.type === "agent_permission_response"));
  await byButton(p, "确认允许本次").click();
  await p.getByText("模拟操作已处理").waitFor();
  assert.equal(host.events.find((e) => e.type === "agent_permission_response").requestId, "one");
  await byButton(p, "返回").click();
  await p.getByText("模拟任务", { exact: true }).click();
  await p.getByLabel("消息", { exact: true }).fill("稍后执行");
  await byButton(p, "发送消息").click();
  await p.getByText("已排队", { exact: false }).waitFor();
  assert.equal(
    host.events.filter((e) => e.type === "send_agent_message_request").at(-1).activeTurnBehavior,
    "queue",
  );
  await byButton(p, "停止当前任务").click();
  await byButton(p, "确认停止").click();
  await p.locator(".chatHead").getByText("已靠港").waitFor();
  await byButton(p, "返回").click();
  await byButton(p, "剩余燃料").click();
  await p.getByText("81%").waitFor();
  await byButton(p, "关闭").click();
  await byButton(p, "新建会话").click();
  await p.getByLabel("第一条消息").fill("只使用示例");
  await byButton(p, "创建并发送").click();
  await p.locator(".chat h2").getByText("模拟新会话", { exact: true }).waitFor();
  await p.locator(".user").getByText("只使用示例").waitFor();
  const request = host.events.find((e) => e.type === "agent.create.request");
  assert.equal(request.config.cwd, "/examples/orbit");
  assert.equal(request.workspaceId, "orbit");
  assert.equal(request.initialPrompt, "只使用示例");
  assert.ok(request.idempotencyKey);
  assert.equal(request.clientMessageId, request.idempotencyKey);
  await fits(p);
  assert.ok(
    await p.evaluate(() => Object.keys(localStorage).length === 0 && sessionStorage.length === 0),
  );
  await p.reload();
  await byButton(p, "先体验离线演示").waitFor();
});
test("WebKit 使用含密码的 V3 路由，断开重连、草稿保留和订阅恢复", async (t) => {
  const { host, p } = await pair(t, { v3: true, engine: "webkit" });
  await p.getByText("本地连接检查", { exact: true }).click();
  await p.getByText("安全连接已建立").waitFor();
  const input = p.getByLabel("消息", { exact: true });
  await input.fill("仍在本机");
  host.disconnect();
  await p.locator(".chat").getByText("连接中断", { exact: false }).waitFor();
  assert.equal(await byButton(p, "发送消息").isDisabled(), true);
  await byButton(p, "发送消息").evaluate((el) => el.click());
  await p
    .locator(".chat")
    .getByText("连接中断", { exact: false })
    .waitFor({ state: "hidden", timeout: 12000 });
  assert.equal(await input.inputValue(), "仍在本机");
  assert.equal(host.sent.length, 0);
  assert.ok(host.modes.length >= 2 && host.modes.every((m) => m === "protected"));
  host.append("alpha", { type: "assistant_message", text: "订阅重新生效" });
  await p.getByText("订阅重新生效").waitFor();
  await byButton(p, "发送消息").click();
  await p.getByText("回执已送达").waitFor();
  assert.equal(host.sent.length, 1);
});
test("阅读历史时保留位置，手动滚到底时补齐错过的消息", async (t) => {
  const { host, p } = await pair(t);
  for (let i = 0; i < 17; i++)
    host.rows.get("alpha").push({ type: "assistant_message", text: "进度记录 " + i });
  await p.getByText("本地连接检查", { exact: true }).click();
  const log = p.getByRole("log", { name: "消息记录" });
  await log.getByText("进度记录 16").waitFor();
  await atBottom(p);
  await log.evaluate((el) => {
    el.scrollTop = 0;
  });
  await byButton(p, "最新消息").waitFor();
  host.append("alpha", { type: "assistant_message", text: "回到底部才会看到我" });
  // Leave time for a full incoming timeline refresh interval while the reader is away.
  await p.waitForTimeout(950);
  assert.equal(await log.getByText("回到底部才会看到我").count(), 0);
  assert.equal(await log.evaluate((el) => el.scrollTop), 0);
  await log.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await log.getByText("回到底部才会看到我").waitFor();
  await atBottom(p);
});
test("身份不符和错误密码不会进入目录，也不会无限重试敏感操作", async (t) => {
  for (const options of [{ mismatch: true }, { deny: true }]) {
    const { host, p } = await pair(t, options);
    await p
      .locator(".connection")
      .filter({ hasText: options.deny ? /密码|拒绝/ : /身份/ })
      .waitFor();
    assert.deepEqual(
      host.events.map((e) => e.type),
      ["hello"],
    );
    assert.equal(await p.locator(".entry").count(), 0);
    assert.equal(await byButton(p, "新建会话").isDisabled(), true);
    await byButton(p, "主机与设置").click();
    await p.locator('[aria-label^="移除 "]').click();
    await byButton(p, "确认移除").click();
    await byButton(p, "先体验离线演示").waitFor();
  }
});
test("临时直连的长消息和恶意标记只显示文字，审批过期时不提交", async (t) => {
  const { host, p } = await pair(t, { secured: false });
  const rows = host.rows.get("alpha");
  rows.push({
    type: "assistant_message",
    text: "<img src=x onerror='alert(1)'/>\n\n[示例](https://example.invalid)\n\n![不加载](https://example.invalid/photo.jpg)",
  });
  rows.push({ type: "assistant_message", text: "预览文字：" + "A".repeat(200000) });
  await p.getByText("本地连接检查", { exact: true }).click();
  await p.getByText("内容过长", { exact: false }).waitFor();
  assert.equal(await p.locator(".rich img,.rich a,.rich script,.rich iframe").count(), 0);
  await atBottom(p);
  await byButton(p, "展开长消息").click();
  await fits(p);
  await byButton(p, "返回").click();
  await p.getByText("模拟应答", { exact: true }).click();
  await p.getByText("去应答").click();
  await byButton(p, "拒绝").click();
  const old = host.agents.find((a) => a.id === "review");
  old.pendingPermissions = [];
  await byButton(p, "确认拒绝").click();
  await p.getByRole("dialog").waitFor({ state: "hidden" });
  assert.ok(host.events.some((e) => e.type === "fetch_agent_request"));
  assert.ok(!host.events.some((e) => e.type === "agent_permission_response"));
});

test("主机未确认新建请求也能返回，晚到的确认不会切走正在阅读的会话", async (t) => {
  const { promise, resolve } = Promise.withResolvers();
  const { p, host } = await pair(t, { holdCreation: promise });
  await p.getByText("本地连接检查", { exact: true }).waitFor();
  await byButton(p, "新建会话").click();
  await p.getByLabel("第一条消息").fill("延迟确认");
  await byButton(p, "创建并发送").click();
  await p.getByText("关闭窗口不会取消请求", { exact: false }).waitFor();
  await byButton(p, "关闭").click();
  await p.getByText("本地连接检查", { exact: true }).click();
  await p.getByText("安全连接已建立").waitFor();
  const sent = host.events.filter((e) => e.type === "agent.create.request");
  assert.equal(sent.length, 1);
  resolve();
  await p.locator(".entry").filter({ hasText: "模拟新会话" }).waitFor({ state: "attached" });
  assert.equal(await p.locator(".chatHead h2").innerText(), "本地连接检查");
  await byButton(p, "返回").click();
  await p.getByText("模拟新会话", { exact: true }).click();
  await p.locator(".user").getByText("延迟确认").waitFor();
});
