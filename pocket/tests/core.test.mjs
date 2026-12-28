import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as step } from "node:timers/promises";
import { serializeRelayConnectionUri } from "@getpaseo/protocol/daemon-endpoints";
import { buildConnectionOffer, encodeConnectionOffer } from "@getpaseo/protocol/connection-offer-wire";
import { exportPublicKey, generateKeyPair } from "@getpaseo/relay/e2ee";
import { parseTarget } from "../src/target.ts";
import { Fleet } from "../src/fleet.ts";
import { composerFor } from "../src/drafts.ts";
import {
  answerQuestions,
  questions,
  keyOf,
  toRows,
  toChat,
  MAX_PAGE_TEXT,
  MAX_TEXT,
  PAGE_SIZE,
} from "../src/model.ts";
import { demo, sampleProfiles } from "../src/demo.ts";

test("两代配对码、连接链接、密码和中继路由都按官方格式解析", () => {
  const daemonPublicKeyB64 = exportPublicKey(generateKeyPair().publicKey);
  for (const routeId of [undefined, "rt-" + "a".repeat(52)]) {
    const offer = buildConnectionOffer({
      daemonPublicKeyB64,
      serverId: "lab",
      endpoint: "lab.invalid:443",
      useTls: true,
      minimumSecurityMode: "protected",
      routeId,
    });
    const uri = serializeRelayConnectionUri({ offer, password: "example" });
    const target = parseTarget("https://app.paseo.sh/#offer=" + encodeConnectionOffer(offer));
    assert.equal(target.offer.v, routeId ? 3 : 2);
    assert.equal(target.offer.daemonPublicKeyB64, daemonPublicKeyB64);
    assert.equal(target.offer.serverId, "lab");
    assert.equal(target.offer.relay.routeId, routeId);
    assert.equal(new URL(target.url).protocol, "wss:");
    for (const value of [uri, "https://app.paseo.sh/#connect=" + encodeURIComponent(uri)]) {
      const paired = parseTarget(value);
      assert.equal(paired.password, "example");
      assert.equal(paired.url, target.url);
      assert.equal(paired.url.includes("example"), false);
    }
  }
});
test("拒绝无公钥的中继 socket、远程明文、损坏的配对和非网络地址", () => {
  for (const s of [
    "ws://192.168.1.20:6767",
    "http://example.com/",
    "file:///etc/hosts",
    "unix:///tmp/test.sock",
    "ssh://lab.invalid",
    "wss://user:example@lab.invalid",
    "wss://relay.paseo.sh/ws?serverId=foo&role=client&v=2",
    "relay://lab.invalid:443/abc?key=not-a-key&ssl=true",
    "https://app.paseo.sh/#offer=no",
    "wss://lab.invalid\n#test",
    "wss://lab.invalid/" + "x".repeat(8192),
  ]) {
    assert.throws(
      () => parseTarget(s),
      (e) => !e.message.includes("example") && !e.message.includes("not-a-key"),
    );
  }
  const target = parseTarget("wss://host.invalid?password=example");
  assert.equal(target.password, "example");
  assert.equal(target.url, "wss://host.invalid/ws");
  assert.equal(parseTarget("ws://127.0.0.1:4700").url, "ws://127.0.0.1:4700/ws");
});
test("含超长文本、大图和工具输出的页面只保留有上限的文本预览", () => {
  const preview = "不可内嵌".repeat(50000);
  const row = (seq, item) => ({ seqStart: seq, seqEnd: seq, timestamp: "", item });
  const input = Array.from({ length: 120 }, (_, i) =>
    row(i, { type: "assistant_message", text: "X".repeat(42000) }),
  );
  const rows = toRows(input);
  assert.equal(rows.length, PAGE_SIZE);
  assert.ok(rows.every((r) => r.clipped && r.text.length <= MAX_TEXT));
  assert.ok(rows.reduce((n, r) => n + r.text.length, 0) <= MAX_PAGE_TEXT);
  assert.equal(rows.at(-1).key, "119-119");
  const stripped = toRows([
    row(1, { type: "tool_call", name: "echo", status: "completed", output: preview }),
    row(2, { type: "user_message", text: "截图", images: [{ data: preview }] }),
    row(3, { type: "reasoning", text: preview }),
    row(4, { type: "plugin", content: preview }),
  ]);
  assert.deepEqual(
    stripped.map((r) => r.text),
    ["echo · 已完成", "截图\n[图片 × 1]"],
  );
  assert.ok(JSON.stringify(stripped).length < 200);
});
test("活跃轮次、等待、异常、应答和完成有独立优先级", () => {
  const item = {
    id: "x",
    provider: "codex",
    cwd: "C:\\work\\example",
    title: " ",
    pendingPermissions: [],
    status: "idle",
  };
  assert.equal(toChat(item).project, "example");
  assert.equal(toChat(item).stage, "done");
  for (const partial of [
    { activeTurn: {} },
    { status: "running" },
    { nextTurnPending: true },
    { backgroundWork: { runningCount: 1 } },
  ]) {
    assert.equal(toChat({ ...item, ...partial }).stage, "running");
    assert.equal(toChat({ ...item, ...partial, pendingPermissions: [{}] }).stage, "attention");
  }
  assert.equal(toChat({ ...item, status: "error", lastError: "demo" }).stage, "attention");
});
test("问题使用标题和题目双键，空回答、畸形请求不会发送", () => {
  const req = {
    input: {
      questions: [
        {
          header: "__proto__",
          question: "选什么",
          multiSelect: true,
          options: [{ label: "A" }, { label: "B" }],
        },
        { header: "备注", question: "还有什么" },
      ],
    },
  };
  const data = answerQuestions(req, [["A", "B"], [" 样例 "]]);
  assert.equal(data.updatedInput.answers.__proto__, "A, B");
  assert.equal(data.updatedInput.answers["选什么"], "A, B");
  assert.equal(data.updatedInput.answers["备注"], "样例");
  assert.throws(() => answerQuestions(req, [[" A"], []]));
  assert.equal(questions({ input: { questions: [{ question: "ok", options: [null] }] } }), null);
  assert.equal(questions({ input: { questions: new Array(13).fill({ question: "question" }) } }), null);
});
test("并发点击、跨主机同名会话、未确认后重试保留正确的消息编号", async () => {
  const attempts = [];
  let release;
  const first = new Promise((_, reject) => {
    release = reject;
  });
  const host = {
    send: async (agent, text, id) => {
      attempts.push(id);
      if (attempts.length === 1) return first;
      return "queued";
    },
  };
  const composer = composerFor(host, "same");
  assert.notEqual(keyOf("a", "b/c"), keyOf("a/b", "c"));
  composer.edit("  你好  ");
  const pending = composer.send(host, "same");
  assert.equal(await composer.send(host, "same"), false);
  assert.equal(composerFor(host, "same").read().busy, true);
  assert.equal(composerFor({}, "same").read().text, "");
  assert.equal(composerFor(host, "other").read().text, "");
  assert.equal(attempts.length, 1);
  release(new Error("dropped"));
  assert.equal(await pending, false);
  assert.equal(composer.read().text, "  你好  ");
  assert.ok(composer.read().error);
  assert.equal(await composer.send(host, "same"), true);
  assert.equal(attempts[1], attempts[0]);
  assert.equal(composer.read().text, "");
  assert.match(composer.read().receipt, /已排队/);
  composer.edit("你好");
  await composer.send(host, "same");
  assert.notEqual(attempts[1], attempts[2]);
});

function rig() {
  const saved = [],
    warnings = [],
    signals = [];
  const fleet = new Fleet(
    async (ps) => saved.push(ps),
    (m) => warnings.push(m),
    (kind) => signals.push(kind),
  );
  const link = demo(sampleProfiles[0]);
  return { fleet, link, saved, warnings, signals };
}
test("保存只在认证后发生，移除会清除本机记录，临时连接不落盘", async () => {
  const { fleet, link, saved } = rig();
  let state;
  link.start = async (cb) => {
    state = cb;
  };
  fleet.add({ ...sampleProfiles[0], remember: true }, link);
  state({ state: "denied", error: "示例" });
  assert.equal(saved.length, 0);
  state({ state: "online", serverId: "lab", hostname: "Test" });
  await step();
  assert.equal(saved.length, 1);
  assert.equal(saved[0][0].serverId, "lab");
  state({ state: "online", serverId: "lab" });
  assert.equal(saved.length, 1);
  fleet.remove("desk");
  assert.deepEqual(saved.at(-1), []);
  fleet.add(sampleProfiles[1], demo(sampleProfiles[1]));
  await step();
  assert.equal(saved.length, 2);
  fleet.close();
});
test("替换主机后晚到的连接事件与旧分页结果都被丢弃", async () => {
  const { fleet, link, saved } = rig();
  let state, release;
  link.start = async (cb) => {
    state = cb;
    cb({ state: "online", serverId: "A" });
  };
  link.list = () =>
    new Promise((ok) => {
      release = ok;
    });
  fleet.add(sampleProfiles[0], link);
  const updated = { ...sampleProfiles[0], id: "desk", title: "B" };
  const replacement = demo(updated);
  fleet.add(updated, replacement);
  release({ items: [{ id: "late" }] });
  state({ state: "denied" });
  await step();
  const [h] = fleet.snapshot();
  assert.equal(h.state, "online");
  assert.equal(h.profile.title, "B");
  assert.ok(!h.items.some((a) => a.id === "late"));
  assert.equal(saved.length, 0);
  fleet.close();
});
test("分页去重，首次快照不发通知，重复刷新不重复提醒", async () => {
  const { fleet, link, signals } = rig();
  let stage = "running";
  link.list = async (page) =>
    page
      ? {
          items: [
            { id: "one", stage },
            { id: "two", stage: "done" },
          ],
        }
      : { items: [{ id: "one", stage }], next: "cursor" };
  fleet.add(sampleProfiles[0], link);
  await step();
  await fleet.refresh(link, true);
  assert.equal(fleet.snapshot()[0].items.length, 2);
  assert.deepEqual(signals, []);
  stage = "done";
  await fleet.refresh(link);
  await fleet.refresh(link);
  stage = "attention";
  await fleet.refresh(link);
  assert.deepEqual(signals, ["done", "attention"]);
  link.list = async () => {
    throw new Error("sample sensitive detail");
  };
  await fleet.refresh(link);
  assert.equal(fleet.snapshot()[0].items.length, 2);
  assert.doesNotMatch(fleet.snapshot()[0].listError, /sensitive/);
  fleet.close();
});

test("尚未写入和写入失败的配对不会被标记成已加密保存", async () => {
  const warnings = [];
  const { promise, reject } = Promise.withResolvers();
  const fleet = new Fleet(
    () => promise,
    (err) => warnings.push(err),
    () => {},
  );
  const profile = { ...sampleProfiles[0], remember: true };
  fleet.add(profile, demo(profile));
  await step();
  assert.equal(fleet.snapshot()[0].stored, false);
  reject(new Error("lab example"));
  await step();
  assert.equal(fleet.snapshot()[0].stored, false);
  assert.equal(warnings.length, 1);
  assert.ok(!warnings[0].includes("lab example"));
  fleet.close();
});

test("加载下一页只请求一次，后续刷新合并所有已读页", async () => {
  const { fleet, link } = rig();
  const reads = [];
  link.list = async (cursor) => {
    reads.push(cursor);
    return cursor
      ? { items: [{ id: "b", stage: "done" }] }
      : { items: [{ id: "a", stage: "done" }], next: "page-2" };
  };
  fleet.add(sampleProfiles[0], link);
  await step();
  await fleet.refresh(link, true);
  assert.deepEqual(reads, [undefined, "page-2"]);
  assert.deepEqual(
    fleet.snapshot()[0].items.map((a) => a.id),
    ["a", "b"],
  );
  await fleet.refresh(link);
  assert.deepEqual(reads, [undefined, "page-2", undefined, "page-2"]);
  fleet.close();
});
