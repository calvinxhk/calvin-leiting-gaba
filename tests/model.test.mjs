import { build as bundle } from "esbuild";
import { test } from "node:test";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
const { outputFiles } = await bundle({
  entryPoints: ["client/model.ts"],
  write: false,
  bundle: true,
  platform: "node",
  format: "esm",
});
const { build, blank, schema, move, classify, tasks } = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);
const defaults = schema.parse({});
const hosts = ["a", "b", "c"].map((serverId, i) => ({
  label: "主机",
  serverId,
  status: i === 2 ? "offline" : "online",
}));
const ref = (hostId, id) => ({ key: hostId + ":" + id, hostId, id });
const ws = ["a", "b", "c", "a"].map((h, i) => ({
  ref: ref(h, i === 3 ? "dir2" : "dir"),
  name: "folder" + i,
  projectDisplayName: i === 3 ? "other" : "alpha",
  directory: "/tmp/" + i,
  labels: [i === 1 ? "web" : "api"],
  pinnedAt: i === 1 ? "yes" : null,
}));
const agents = ws.map((w, i) => ({
  ref: ref(w.ref.hostId, i === 3 ? "two" : "one"),
  workspace: w.ref,
  title: "task" + i,
  status: i === 0 ? "running" : "idle",
  attentionReason: i === 1 ? "permission" : null,
  provider: i === 1 ? "Claude" : "Codex",
  requiresAttention: i === 1,
  lastActivityAt: "2026-01-01",
}));
const run = (filter = {}, c = {}, as = agents) =>
  build(hosts, ws, as, { ...defaults, ...c }, { ...blank, ...filter });
test("不同主机同名同 ID、离线缓存、重复快照", () => {
  const root = run({}, {}, [...agents, ...agents]);
  assert.equal(root.total, 3);
  assert.equal(root.need, 1);
  assert.equal(root.children[0].children.length, 2);
  assert.deepEqual(
    tasks(root)
      .map((n) => n.a.ref.key)
      .sort(),
    ["a:one", "a:two", "b:one"],
  );
  assert.equal(
    build(
      hosts.map((x) => ({ ...x, status: "online" })),
      ws,
      agents,
      defaults,
      blank,
    ).total,
    4,
  );
});
test("组合条件、子任务和后台任务", () => {
  assert.equal(
    run({
      q: "task",
      tag: "we",
      roots: true,
      pinned: true,
      provider: "cla",
      states: ["permission"],
      hosts: ["b"],
    }).total,
    1,
  );
  assert.equal(run({ hosts: ["c"] }).total, 0);
  assert.equal(run({ q: "alpha", provider: "CODEX" }).total, 1);
  const extra = [
    { ...agents[0], background: true },
    { ...agents[1], parentAgentId: "parent" },
  ];
  assert.equal(run({ roots: true }, {}, extra).total, 0);
  assert.equal(run({ background: true }, {}, extra).total, 2);
});
test("跨项目归组，集合在主机内合并，不改变源数据", () => {
  const c = {
    mapping: { "a:dir2": "alpha" },
    collections: { "a:dir": "one", "a:dir2": "one", "b:dir": "one" },
  };
  const root = run({}, c);
  assert.equal(root.children.length, 1);
  const [a, b] = root.children[0].children;
  assert.equal(a.children.length, 1);
  assert.equal(a.children[0].folders.length, 2);
  assert.equal(a.total, 2);
  assert.equal(b.total, 1);
  assert.equal(ws[3].projectDisplayName, "other");
  assert.equal(run({ q: "one" }, c).total, 3);
});
test("保留尚未取得工作区的会话，拒绝错主机", () => {
  assert.equal(build(hosts, [], agents, defaults, blank).total, 3);
  assert.equal(run({}, {}, [{ ...agents[0], workspace: ws[1].ref }]).total, 0);
});
test("状态与筛选持久化", () => {
  for (const s of [
    "permission",
    "error",
    "running",
    "finished",
    "idle",
    "closed",
  ]) {
    const cfg = { presets: [{ name: s, filter: { ...blank, states: [s] } }] };
    assert.deepEqual(schema.parse(cfg).presets, cfg.presets);
  }
  assert.equal(
    classify({ ...agents[1], attentionReason: "finished" }),
    "finished",
  );
  assert.equal(classify({ ...agents[1], requiresAttention: false }), "idle");
});
test("自定义排序和筛选下移动，隐藏项位置不变", () => {
  const root = run(),
    [a, b] = root.children;
  const c = move(defaults, root, b, -1);
  assert.equal(run({}, c).children[0].key, b.key);
  const x = { ...c, manual: { root: [b.key, "hidden", a.key] } };
  assert.deepEqual(move(x, run({}, x), a, -1).manual.root, [
    a.key,
    "hidden",
    b.key,
  ]);
});
test("50 台主机、1000 个工作区、10000 个会话汇总", () => {
  const fleet = Array.from({ length: 50 }, (_, i) => ({
    ...hosts[0],
    serverId: String(i),
  }));
  const folders = Array.from({ length: 1000 }, (_, i) => ({
    ...ws[0],
    ref: ref(String(i % 50), String(i)),
    projectDisplayName: "p" + Math.floor(i / 50),
  }));
  const list = folders.flatMap((w) =>
    Array.from({ length: 10 }, (_, j) => ({
      ...agents[0],
      workspace: w.ref,
      ref: ref(w.ref.hostId, w.ref.id + "-" + j),
    })),
  );
  const start = performance.now(),
    root = build(fleet, folders, list, defaults, blank);
  console.log("仅数据汇总毫秒", Math.round(performance.now() - start));
  assert.equal(root.total, 10000);
  assert.equal(root.children.length, 20);
  assert.equal(root.children[0].children.length, 50);
});
