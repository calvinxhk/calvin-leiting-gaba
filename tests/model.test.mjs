import { build as bundle } from "esbuild";
import { test } from "node:test";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
const { outputFiles } = await bundle({
  stdin: {
    contents:
      'export * from "./client/model"; export * from "./client/sidebar"; export * from "./client/project-preferences"; export * from "./client/workspace-info"; export * from "./client/project-order";',
    resolveDir: process.cwd(),
  },
  write: false,
  bundle: true,
  platform: "node",
  format: "esm",
});
const {
  build,
  narrowRoot,
  sessionMatcher,
  stageCounts,
  sidebarRows,
  berthName,
  projectWorkspaces,
  expandProject,
  selectedProject,
  projectVisible,
  visibleRoot,
  setProjectVisible,
  setProjectCreator,
  toggleEmptyProjects,
  showAllProjects,
  schema,
  classify,
  unreadDock,
  unreadDocks,
  loneIdleParents,
  tasks,
  hostLabel,
  folderTitle,
  workspaceCount,
  workspaceGroups,
  sessionLocation,
  reorderRows,
  dragGroups,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);
const defaults = schema.parse({});
// Only a status tab lists sessions under their workspaces.
const tab = { narrowed: true };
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
  // task0 is the oldest session and task3 the newest.
  createdAt: "2026-01-0" + (i + 1) + "T08:00:00Z",
  lastActivityAt: "2026-01-01",
}));
const run = (c = {}, as = agents) =>
  build(hosts, ws, as, { ...defaults, ...c });
test("靠港未读按最新有效状态、主机和项目范围统计，按靠港时间找最近一条", () => {
  const finished = {
    status: "idle",
    attentionReason: "finished",
    requiresAttention: true,
  };
  const list = agents.map((agent, i) => ({
    ...agent,
    ...finished,
    activity: {
      ...finished,
      attentionTimestamp: "2026-01-0" + (6 - i) + "T08:00:00Z",
    },
  }));
  list[1].activity.status = "closed";
  const root = run({}, list);
  const unread = unreadDocks(root);
  assert.equal(unread.count, 3);
  assert.equal(unread.latest.a.ref.key, "a:one");
  const project = root.children.find((item) => item.name === "alpha");
  const visible = visibleRoot(
    root,
    setProjectVisible(defaults, project, false),
  );
  assert.equal(unreadDocks(visible).count, 1);
  assert.equal(unreadDocks(visible).latest.a.ref.key, "a:two");
  for (const state of [
    { requiresAttention: false },
    { attentionReason: null },
    { status: "running" },
    { request: "question" },
    { childWorking: true },
    { working: true },
    { attentionReason: "error" },
    { status: "error" },
  ])
    assert.equal(
      unreadDock({ ...list[0], activity: { ...finished, ...state } }),
      false,
    );
  assert.equal(
    unreadDock({
      ...list[0],
      updatedAt: "2026-02-02",
      requiresAttention: false,
      activity: { ...finished, updatedAt: "2026-02-01" },
    }),
    false,
  );
  assert.equal(unreadDock({ ...list[0], activity: undefined }), true);
  assert.deepEqual(unreadDocks(run({}, [])), { count: 0, latest: undefined });
});

test("不同主机同名同 ID、离线缓存、重复快照", () => {
  const root = run({}, [...agents, ...agents]);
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
    ).total,
    4,
  );
});
test("保留子会话，隐藏后台助手和后台工作区，忽略重复工作区", () => {
  const extra = [
    { ...agents[0], background: true },
    { ...agents[1], parentAgentId: "parent" },
  ];
  assert.equal(run({}, extra).total, 1);
  assert.equal(
    build(hosts, [{ ...ws[1], background: true }], extra, defaults).total,
    0,
  );
  assert.equal(build(hosts, [...ws, ...ws], agents, defaults).total, 3);
});
test("运行中的子会话逐层带动父会话，后台助手不增总数，也不串到同 ID 的另一台主机", () => {
  const parent = { ...agents[0], status: "idle", attentionReason: "finished" };
  const remote = {
    ...parent,
    ref: agents[1].ref,
    workspace: agents[1].workspace,
  };
  const child = {
    ...parent,
    ref: ref("a", "child"),
    parentAgentId: parent.ref.id,
  };
  const helper = {
    ...agents[0],
    ref: ref("a", "helper"),
    parentAgentId: "child",
    background: true,
  };
  const state = (...list) =>
    Object.fromEntries(
      tasks(run({}, list)).map(({ a }) => [a.ref.key, classify(a)]),
    );
  const input = [parent, remote, child, helper];
  assert.deepEqual(state(...input), {
    "a:one": "running",
    "a:child": "running",
    "b:one": "finished",
  });
  assert.deepEqual(stageCounts(run({}, input)), {
    all: 3,
    running: 2,
    need: 0,
    finished: 1,
  });
  assert.equal(classify(parent), "finished");
  assert.equal(state(parent, child)["a:one"], "finished");
  const crossHost = {
    ...helper,
    parentAgentId: remote.ref.id,
    parentAgent: remote.ref,
  };
  assert.deepEqual(state(parent, remote, crossHost), {
    "a:one": "finished",
    "b:one": "running",
  });
  assert.equal(
    state(parent, child, { ...helper, workspace: ws[1].ref })["a:one"],
    "finished",
  );
  assert.equal(
    state({ ...parent, attentionReason: "permission" }, child, helper)["a:one"],
    "permission",
  );
  assert.equal(
    state({ ...parent, status: "closed" }, child, helper)["a:one"],
    "closed",
  );
  assert.equal(
    state({ ...parent, parentAgentId: "child" }, child, helper)["a:one"],
    "running",
  );
});

test("中途接入只补查运行中工作区内唯一已结束本轮的会话", () => {
  const current = { ...ws[0], status: "running" };
  const done = { ...agents[0], status: "idle", attentionReason: "finished" };
  const sibling = { ...done, ref: ref("a", "second") };
  const candidates = (...list) => [...loneIdleParents([current], list).keys()];
  assert.deepEqual(candidates(done, { ...sibling, status: "closed" }), [
    done.ref.key,
  ]);
  assert.deepEqual(candidates(done, { ...sibling, background: true }), [
    done.ref.key,
  ]);
  assert.deepEqual(candidates(done, sibling), []);
  assert.deepEqual(candidates(done, { ...sibling, status: "running" }), []);
  for (const change of [
    { status: "closed" },
    { status: "running" },
    { attentionReason: null },
    { attentionReason: "permission" },
    { status: "error" },
    { activity: { working: true, request: null, hasPrompt: true } },
  ])
    assert.deepEqual(candidates({ ...done, ...change }), []);
  for (const change of [{ status: "done" }, { background: true }])
    assert.equal(loneIdleParents([{ ...current, ...change }], [done]).size, 0);
});
test("本机只保留当前视图配置，旧版预设在读取时丢弃且不影响列表", () => {
  const presets = [
    {
      name: "只看一台",
      filter: { q: "不存在", hosts: ["a"], states: ["permission"] },
    },
  ];
  const saved = schema.parse({ presets, hostScope: "a", 旧字段: true });
  assert.equal("presets" in saved, false);
  assert.equal("旧字段" in saved, false);
  // The single host of earlier versions becomes a one-host list.
  assert.equal("hostScope" in saved, false);
  assert.deepEqual(Object.keys(saved).sort(), Object.keys(defaults).sort());
  assert.deepEqual(saved.hostScopes, ["a"]);
  assert.deepEqual(schema.parse({ hostScope: "" }).hostScopes, []);
  assert.deepEqual(defaults.hostScopes, []);
  // A saved list wins over a leftover single host, without repeats or blanks.
  assert.deepEqual(
    schema.parse({ hostScope: "a", hostScopes: ["b", "", "b", 3, "c"] })
      .hostScopes,
    ["b", "c"],
  );
  assert.deepEqual(schema.parse({ hostScopes: "b" }).hostScopes, []);
  assert.deepEqual(schema.parse(saved), saved);
  assert.equal(run(schema.parse({ presets })).total, 3);
  assert.equal(run(schema.parse({ presets })).children[0].children.length, 2);
});
test("跨项目归组，集合在主机内合并，不改变源数据", () => {
  const c = {
    mapping: { "a:dir2": "alpha" },
    collections: { "a:dir": "one", "a:dir2": "one", "b:dir": "one" },
  };
  const root = run(c);
  assert.equal(root.children.length, 1);
  const [a, b] = root.children[0].children;
  assert.equal(a.children.length, 1);
  assert.equal(a.children[0].folders.length, 2);
  assert.equal(a.total, 2);
  assert.equal(b.total, 1);
  assert.equal(ws[3].projectDisplayName, "other");
  assert.equal(root.total, 3);
});
test("保留尚未取得工作区的会话，拒绝错主机", () => {
  assert.equal(build(hosts, [], agents, defaults).total, 3);
  assert.equal(run({}, [{ ...agents[0], workspace: ws[1].ref }]).total, 0);
});
test("待回答优先于运行，已读不会代答，休眠清除旧请求但保留待处理异常", () => {
  const idle = { ...agents[3], backgroundWork: { count: 0 } };
  const settled = { hasPrompt: true, working: false, request: null };
  const question = { ...settled, working: true, request: "question" };
  const cases = [
    [{}, "idle"],
    [
      { status: "closed", attentionReason: "error", requiresAttention: true },
      "error",
    ],
    [
      { status: "closed", attentionReason: "error", requiresAttention: false },
      "closed",
    ],
    [
      { status: "closed", attentionReason: "permission", activity: question },
      "closed",
    ],
    [{ activity: { ...settled, hasPrompt: false } }, "idle"],
    [{ attentionReason: "finished", requiresAttention: true }, "finished"],
    [{ activity: settled }, "finished"],
    [{ activity: question, status: "running" }, "input"],
    [{ activity: question, attentionReason: "permission" }, "input"],
    [
      { activity: { ...settled, request: "tool" }, status: "running" },
      "permission",
    ],
    [{ activity: { ...settled, request: "confirm" } }, "permission"],
    [{ attentionReason: "permission", requiresAttention: false }, "permission"],
    [{ status: "error", activity: settled }, "error"],
    [
      { attentionReason: "error", requiresAttention: true, activity: settled },
      "error",
    ],
    [{ status: "initializing", activity: settled }, "running"],
    [
      { status: "running", activity: settled, attentionReason: "finished" },
      "running",
    ],
    [
      { activity: { ...settled, working: true }, attentionReason: "finished" },
      "running",
    ],
    [{ backgroundWork: { count: 1 }, attentionReason: "finished" }, "running"],
    [
      { status: "closed", attentionReason: "finished", activity: question },
      "closed",
    ],
  ];
  for (const [change, target] of cases) {
    assert.equal(
      classify({ ...idle, ...change }),
      target,
      JSON.stringify(change),
    );
  }
  const list = cases.map(([change], index) => ({
    ...idle,
    ...change,
    ref: ref("a", "flow" + index),
  }));
  const tree = run({}, list);
  const count = (focus) => narrowRoot(tree, sessionMatcher(focus)).total;
  assert.equal(count("all"), cases.length);
  assert.equal(count("need"), 8);
  assert.equal(count("need"), tree.need);
  assert.equal(count("running"), 4);
  assert.equal(tree.counts.finished, 2);
  assert.equal(tree.counts.closed, 3);
  assert.equal(tree.counts.idle, 2);
  assert.equal(count("finished"), 7);
  assert.equal(
    count("all"),
    count("need") + count("running") + count("finished"),
  );
});

test("全部八条按阶段分完，休眠后再开工、归档和恢复都不重计", () => {
  const sessions = Array.from({ length: 8 }, (_, index) => ({
    ...agents[0],
    ref: ref("a", "session" + index),
    status: index < 5 ? "running" : "closed",
  }));
  function check(items, expected) {
    const root = run({}, items);
    const counts = stageCounts(root);
    assert.deepEqual(counts, expected);
    const found = ["running", "need", "finished"].flatMap((focus) => {
      const rows = tasks(narrowRoot(root, sessionMatcher(focus)));
      assert.equal(rows.length, counts[focus]);
      return rows.map((row) => row.a.ref.key);
    });
    assert.deepEqual(found.sort(), items.map((agent) => agent.ref.key).sort());
  }
  check(sessions, { all: 8, running: 5, need: 0, finished: 3 });
  sessions[5].status = "running";
  check(sessions, { all: 8, running: 6, need: 0, finished: 2 });
  sessions[5].activity = {
    working: true,
    request: "question",
    hasPrompt: true,
  };
  check(sessions, { all: 8, running: 5, need: 1, finished: 2 });
  // An archive removes the entry from Paseo's active collection.
  const archived = sessions.pop();
  check(sessions, { all: 7, running: 5, need: 1, finished: 1 });
  check([...sessions, archived], { all: 8, running: 5, need: 1, finished: 2 });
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
    root = build(fleet, folders, list, defaults);
  console.log("仅数据汇总毫秒", Math.round(performance.now() - start));
  assert.equal(root.total, 10000);
  assert.equal(root.children.length, 20);
  assert.equal(root.children[0].children.length, 50);
});

test("会话操作区分同名主机，主机不可见时保留原 ID", () => {
  assert.equal(hostLabel(hosts, "a"), "主机 · a");
  assert.equal(hostLabel(hosts, "b"), "主机 · b");
  assert.equal(hostLabel([hosts[0]], "a"), "主机");
  assert.equal(hostLabel(hosts, "unknown"), "unknown");
});

test("工作区标题优先于主机默认名，空标题回退到名称和目录", () => {
  const workspace = {
    ...ws[0],
    title: "  交互设计  ",
    branch: "feature/layout",
  };
  assert.equal(folderTitle(workspace), "交互设计");
  assert.equal(folderTitle({ ...workspace, title: " " }), "folder0");
  assert.equal(
    folderTitle({ ...workspace, title: null, name: "" }),
    workspace.directory,
  );
  assert.equal(workspace.title, "  交互设计  ");
});

test("主机的首个工作区与会话或项目同名时保留标题，切分支不改名", () => {
  const title = "整理课程";
  const folders = [
    {
      ...ws[0],
      name: title,
      title,
      directory: "/repos/alpha",
      branch: "feature/layout",
    },
    {
      ...ws[1],
      name: "alpha",
      title: null,
      directory: "/repos/alpha",
      branch: "release",
    },
  ];
  const session = { ...agents[0], title, status: "closed" };
  for (const branch of ["feature/layout", "main"]) {
    const root = build(
      hosts,
      [{ ...folders[0], branch }, folders[1]],
      [session],
      defaults,
    );
    const project = root.children[0];
    const lines = sidebarRows(root, defaults, {}, tab);
    const [, berths] = sidebarRows(root, defaults, {});
    assert.equal(berths.showHost, true);
    assert.deepEqual(berths.n.children.map(({ name }) => name).sort(), [
      "alpha",
      title,
    ]);
    const rows = lines.filter(({ n }) => n.level === "folder");
    assert.equal(rows.length, 2);
    assert.ok(rows.every((line) => line.showHost));
    assert.equal(rows.find(({ n }) => n.w.ref.hostId === "a").n.name, title);
    assert.equal(rows.find(({ n }) => n.w.ref.hostId === "b").n.name, "alpha");
    const location = sessionLocation(tasks(project)[0], defaults);
    assert.equal(location.workspace, title);
    assert.equal(location.branch, branch);
    assert.equal(
      workspaceGroups(project).find((group) => group.hostId === "a").items[0]
        .label,
      title,
    );
  }
});

test("多个工作区合成一组按钮，单个工作区与项目共用一行，会话只在状态标签下列出", () => {
  const root = run();
  const outline = (rows) => rows.map(({ n }) => [n.level, n.name]);
  const rows = sidebarRows(root, defaults, {});
  assert.deepEqual(outline(rows), [
    ["product", "alpha"],
    ["folder", "alpha"],
    ["product", "other"],
  ]);
  const [head, berths, single] = rows;
  assert.deepEqual(
    berths.n.children.map(({ name, need }) => [name, need]),
    [
      ["folder0", 0],
      ["folder1", 1],
    ],
  );
  assert.equal(berths.berths.active, undefined);
  assert.equal(head.opens, undefined);
  assert.equal(single.opens, true);
  assert.equal(single.home.ref.key, "a:dir2");
  // Folds saved while the list still held sessions change nothing.
  const old = { ...defaults, fold: { "s:a:dir": false, "s:a:dir2": false } };
  assert.deepEqual(outline(sidebarRows(root, old, {})), outline(rows));
  assert.deepEqual(outline(sidebarRows(root, defaults, {}, tab)), [
    ["product", "alpha"],
    ["folder", "folder0"],
    ["agent", "task0"],
    ["folder", "folder1"],
    ["agent", "task1"],
    ["product", "other"],
    ["agent", "task3"],
  ]);
  // Arranging and tuning rows one by one needs a row for each.
  assert.deepEqual(
    outline(sidebarRows(root, defaults, {}, { whole: true })).map(
      ([, name]) => name,
    ),
    ["alpha", "folder0", "folder1", "other"],
  );
  // A heading can be folded away, and going to a session inside opens it.
  const key = root.children[0].key;
  const closed = { ...defaults, fold: { [key]: true } };
  assert.deepEqual(outline(sidebarRows(root, closed, {})), [
    ["product", "alpha"],
    ["product", "other"],
  ]);
  const inside = { agentKey: "a:one" };
  assert.equal(sidebarRows(root, closed, inside)[0].current, true);
  const opened = sidebarRows(root, closed, inside, { opened: new Set([key]) });
  assert.equal(opened[1].berths.active, "w:a:dir");
  assert.equal(
    opened.some((line) => line.current),
    false,
  );
});

test("没有会话的项目收成一行，当前项目仍可见，展开后位置不变", () => {
  const spare = ["甲", "乙", "丙"].map((name) => ({
    ...ws[0],
    ref: ref("a", name),
    projectDisplayName: name,
  }));
  const root = build(hosts, [...ws, ...spare], agents, defaults);
  const names = (rows) => rows.map(({ n }) => n.name);
  const rows = sidebarRows(root, defaults, {});
  const shelf = rows.at(-1);
  assert.equal(shelf.marks, "idle");
  assert.equal(shelf.n.children.length, 3);
  assert.equal(shelf.folded, true);
  const here = { workspaceKey: "a:乙" };
  const current = sidebarRows(root, defaults, here);
  assert.deepEqual(names(current).slice(-2), ["空闲项目", "乙"]);
  assert.equal(current.at(-1).current, true);
  const open = { ...defaults, fold: { [shelf.n.key]: false } };
  assert.deepEqual(names(sidebarRows(root, open, here)).slice(-4), [
    "空闲项目",
    ...shelf.n.children.map((project) => project.name),
  ]);
  // Rearranging needs every project in reach, and one idle project is as
  // short as a shelf would be.
  assert.ok(
    sidebarRows(root, defaults, {}, { whole: true }).every((l) => !l.marks),
  );
  const one = build(hosts, [...ws, spare[0]], agents, defaults);
  assert.equal(names(sidebarRows(one, defaults, {})).at(-1), "甲");
  // With nothing in use, the idle projects are the list.
  const quiet = build(hosts, spare, [], defaults);
  assert.equal(sidebarRows(quiet, defaults, {}).length, 4);
});

test("平铺时同 ID 跨主机按完整引用定位，切换会话后只标记新的当前条目", () => {
  const defaults = schema.parse({ workspaceView: "flat" });
  const root = run();
  for (const key of ["a:one", "b:one"]) {
    const lines = sidebarRows(root, defaults, {
      agentKey: key,
      workspaceKey: "a:dir2",
    });
    assert.deepEqual(
      lines.filter((line) => line.current).map((line) => line.n.a.ref.key),
      [key],
    );
    assert.deepEqual(
      lines.map(({ n }) => n.name),
      ["alpha", "task1", "task0", "other"],
    );
    assert.equal(lines[1].showHost, true);
    assert.deepEqual(
      lines.map((line) => line.n.level),
      ["product", "agent", "agent", "product"],
    );
  }
  const lines = sidebarRows(root, defaults, { workspaceKey: "b:dir" });
  assert.equal(lines[0].current, true);
  assert.equal(lines[0].folded, false);
  assert.equal(lines[1].n.name, "task1");
  assert.equal(lines[1].current, false);
  assert.equal(
    sidebarRows(root, defaults, { agentKey: "missing" }).some(
      (line) => line.current,
    ),
    false,
  );
});

test("会话按创建时间排列、新会话在上，状态和活动变化不改变顺序", () => {
  const config = {
    ...defaults,
    workspaceView: "flat",
    mapping: { "a:dir2": "alpha" },
  };
  const names = (root, c = config) =>
    sidebarRows(root, c, { agentKey: "a:two" }).map((line) => line.n.name);
  assert.equal(defaults.sort.agent, "创建时间");
  assert.deepEqual(names(run(config)), ["alpha", "task3", "task1", "task0"]);
  // task0 starts waiting for an answer and becomes the latest activity.
  const busy = agents.map((agent, index) =>
    index === 0
      ? {
          ...agent,
          status: "running",
          requiresAttention: true,
          attentionReason: "permission",
          lastActivityAt: "2026-02-01",
        }
      : agent,
  );
  assert.deepEqual(names(run(config, busy)), [
    "alpha",
    "task3",
    "task1",
    "task0",
  ]);
  // The activity-driven order of earlier versions falls back to creation time.
  const saved = schema.parse({
    sort: {
      product: "名称",
      host: "名称",
      folder: "名称",
      agent: "待处理优先",
    },
  });
  assert.equal(saved.sort.agent, "创建时间");
  assert.equal(saved.sort.product, "名称");
});

test("拖动会话保存顺序，跨主机和工作区保留其他会话位置，之后的新会话出现在最上面", () => {
  const config = {
    ...defaults,
    workspaceView: "flat",
    mapping: { "a:dir2": "alpha" },
  };
  const lines = sidebarRows(run(config), config, { agentKey: "a:two" });
  const groups = dragGroups(lines);
  const sessions = groups.get(lines[1].n.key);
  assert.equal(sessions.level, "agent");
  assert.deepEqual(sessions.names, ["task3", "task1", "task0"]);
  // Every session shown under the project moves within the same group.
  assert.equal(
    groups.get(lines.find((line) => line.n.name === "task0").n.key),
    sessions,
  );
  const last = lines[3];
  const next = reorderRows(
    config,
    "agent",
    sessions.store,
    sessions.keys,
    last.n.key,
    0,
  );
  assert.equal(next.sort.agent, "自定义");
  for (const agentKey of ["a:two", "b:one", "a:one"]) {
    const changed = sidebarRows(run(next), next, { agentKey });
    assert.deepEqual(
      changed.map((line) => line.n.name),
      ["alpha", "task0", "task3", "task1"],
    );
    assert.equal(changed.find((line) => line.current).n.a.ref.key, agentKey);
  }
  // Dropping a session on its own place, or a session no longer shown, saves nothing.
  for (const slot of [0, 1])
    assert.equal(
      reorderRows(
        config,
        "agent",
        sessions.store,
        sessions.keys,
        sessions.keys[0],
        slot,
      ),
      config,
    );
  assert.equal(
    reorderRows(config, "agent", sessions.store, sessions.keys, "a:missing", 0),
    config,
  );
  const fresh = {
    ...agents[0],
    ref: ref("b", "fresh"),
    workspace: ref("b", "dir"),
    title: "task4",
    createdAt: "2026-01-09T08:00:00Z",
  };
  assert.deepEqual(
    sidebarRows(run(next, [...agents, fresh]), next, {
      agentKey: "a:two",
    }).map((line) => line.n.name),
    ["alpha", "task4", "task0", "task3", "task1"],
  );
  // With the host offline, its session keeps its place for when it returns.
  const offline = build(
    hosts.map((host) =>
      host.serverId === "b" ? { ...host, status: "offline" } : host,
    ),
    ws,
    agents,
    next,
  );
  const shown = sidebarRows(offline, next, { agentKey: "a:two" });
  const pair = dragGroups(shown).get(shown[1].n.key);
  const swapped = reorderRows(
    next,
    "agent",
    pair.store,
    pair.keys,
    pair.keys[1],
    0,
  );
  assert.deepEqual(
    sidebarRows(run(swapped), swapped, { agentKey: "a:two" }).map(
      (line) => line.n.name,
    ),
    ["alpha", "task3", "task0", "task1"],
  );
});

test("当前工作区没有会话时标记它所在的行，保留可打开的原始工作区", () => {
  const root = run({}, []);
  const lines = sidebarRows(root, defaults, { workspaceKey: "a:dir2" });
  const current = lines.filter((line) => line.current);
  assert.equal(current.length, 1);
  assert.equal(current[0].home, ws[3]);
  assert.equal(current[0].opens, true);
});

test("旧配置默认全部可见；隐藏跨主机项目后统计与侧栏、概览一致，原始数据可恢复", () => {
  const original = run();
  const [first, second] = original.children;
  assert.equal(visibleRoot(original, defaults), original);
  const next = setProjectVisible(defaults, first, false);
  const visible = visibleRoot(original, next);
  assert.deepEqual(visible.children, [second]);
  assert.equal(visible.need, 0);
  assert.equal(visible.total, 1);
  assert.deepEqual(visible.counts, second.counts);
  assert.equal(visible.time, second.time);
  assert.deepEqual(
    tasks(visible).map((item) => item.a.ref.key),
    ["a:two"],
  );
  assert.equal(original.total, 3);
  assert.deepEqual(defaults.projectVisibility, {});
  const restored = schema.parse(JSON.parse(JSON.stringify(next)));
  assert.equal(projectVisible(first, restored), false);
  assert.equal(visibleRoot(original, showAllProjects(restored)), original);
});

test("自动隐藏空项目，出现会话时重新显示；单项显隐优先于自动规则", () => {
  const empty = run({}, agents.slice(0, 2));
  const project = empty.children[1];
  assert.equal(project.total, 0);
  const auto = toggleEmptyProjects(defaults);
  assert.equal(visibleRoot(empty, auto).children.length, 1);
  assert.equal(visibleRoot(run(), auto).children.length, 2);
  const shown = setProjectVisible(auto, project, true);
  assert.equal(visibleRoot(empty, shown).children.length, 2);
  assert.deepEqual(toggleEmptyProjects(shown).projectVisibility, {});
  const hidden = setProjectVisible(defaults, project, false);
  assert.equal(visibleRoot(run(), hidden).children.length, 1);
  assert.equal(
    visibleRoot(run(), toggleEmptyProjects(hidden)).children.length,
    1,
  );
  assert.equal(visibleRoot(empty, showAllProjects(auto)), empty);
});

test("隐藏当前项目后可通过完整数据找到并单独恢复，其他项目保持隐藏", () => {
  const root = run();
  const selection = { agentKey: "b:one" };
  const hidden = root.children.reduce(
    (prev, node) => setProjectVisible(prev, node, false),
    defaults,
  );
  const none = visibleRoot(root, hidden);
  assert.equal(none.total, 0);
  assert.equal(none.need, 0);
  assert.ok(Object.values(none.counts).every((count) => count === 0));
  assert.deepEqual(sidebarRows(none, hidden, selection), []);
  const selected = selectedProject(root.children, selection);
  assert.equal(selected.name, "alpha");
  const restored = setProjectVisible(hidden, selected, true);
  const partial = visibleRoot(root, restored);
  assert.equal(partial.children.length, 1);
  assert.equal(
    sidebarRows(partial, restored, selection, tab).find((line) => line.current)
      .n.a.ref.key,
    "b:one",
  );
  assert.equal(visibleRoot(root, showAllProjects(restored)), root);
});

test("创建者由本机按项目名标注，可修改和移除，切换可见性不改标注、排序和归组", () => {
  const project = run().children[0];
  const key = project.key;
  const config = schema.parse({
    fold: { [key]: true },
    manual: { root: [key] },
    mapping: { "b:dir": "alpha" },
  });
  const labeled = setProjectCreator(config, key, "  小林  ");
  const hidden = setProjectVisible(labeled, project, false);
  const restored = showAllProjects(
    schema.parse(JSON.parse(JSON.stringify(hidden))),
  );
  assert.deepEqual(restored.projectCreators, { [key]: "小林" });
  assert.deepEqual(restored.fold, config.fold);
  assert.deepEqual(restored.manual, config.manual);
  assert.deepEqual(restored.mapping, config.mapping);
  assert.equal(
    setProjectCreator(restored, key, "小李").projectCreators[key],
    "小李",
  );
  assert.deepEqual(setProjectCreator(restored, key, " ").projectCreators, {});
  assert.deepEqual(config.projectCreators, {});
});

test("没有项目名时统一放在未分组，工作区名称和首条提问不会变成顶级项目", () => {
  const agent = agents[0];
  for (const projectDisplayName of ["", "   ", undefined]) {
    const workspace = {
      ...ws[0],
      projectDisplayName,
      title: agent.title,
      name: agent.title,
      directory: "/notes/diary",
    };
    const root = build(hosts, [workspace], [agent], defaults);
    const rows = sidebarRows(root, defaults, { agentKey: agent.ref.key }, tab);
    assert.deepEqual(
      rows.map(({ n }) => n.name),
      ["未分组", agent.title],
    );
    assert.equal(rows[1].current, true);
    assert.deepEqual(sessionLocation(rows[1].n, defaults), {
      group: "未分组",
      project: "",
      workspace: agent.title,
      directory: workspace.directory,
      branch: workspace.branch,
    });
    const mapping = { [workspace.ref.key]: "个人笔记" };
    const mapped = build(hosts, [workspace], [agent], { ...defaults, mapping });
    assert.equal(mapped.children[0].name, "个人笔记");
    assert.equal(mapped.total, 1);
  }
});

test("没有项目的工作区归在无项目，与尚未同步的工作区分开", () => {
  const workspace = {
    ...ws[0],
    project: null,
    projectDisplayName: null,
    projectRootPath: null,
  };
  const root = build(hosts, [workspace], [agents[0]], defaults);
  assert.deepEqual(
    root.children.map((node) => node.name),
    ["无项目"],
  );
  // Nobody named this workspace, so its session's title tells it apart.
  assert.equal(berthName(workspace, tasks(root)), "task0");
  assert.equal(berthName(workspace, []), "folder0");
  assert.equal(berthName(ws[0], tasks(root)), "folder0");
  const second = { ...workspace, ref: ref("a", "spare") };
  const pair = build(hosts, [workspace, second], [agents[0]], defaults);
  assert.deepEqual(
    sidebarRows(pair, defaults, {})[1]
      .n.children.map(({ name }) => name)
      .sort(),
    ["folder0", "task0"],
  );
});

test("工作区延迟到达时保留当前会话，恢复后只出现在真实项目中", () => {
  const agent = agents[0];
  const selected = {
    agentKey: agent.ref.key,
    workspaceKey: agent.workspace.key,
  };
  for (const workspaces of [[], [ws[0]]]) {
    const root = build(hosts, workspaces, [agent], defaults);
    const rows = sidebarRows(root, defaults, selected, tab);
    assert.equal(root.total, 1);
    assert.equal(root.children.length, 1);
    assert.equal(rows[1].current, true);
    assert.equal(rows[1].n.a.ref.key, agent.ref.key);
    assert.equal(rows[0].n.name, workspaces.length ? "alpha" : "未分组");
    assert.equal(
      sessionLocation(rows[1].n, defaults).workspace,
      workspaces.length ? "folder0" : "待同步工作区",
    );
  }
});

test("会话先后同步时先标记匹配的工作区所属项目，再切换至准确的会话", () => {
  const selection = { agentKey: "a:new", workspaceKey: "a:dir2" };
  const marked = (rows) =>
    rows.filter((line) => line.current).map(({ n }) => n.a?.ref.key ?? n.name);
  assert.deepEqual(marked(sidebarRows(run(), defaults, selection, tab)), [
    "other",
  ]);
  const incoming = { ...agents[3], ref: ref("a", "new"), title: "新会话" };
  const updated = sidebarRows(
    run({}, [...agents, incoming]),
    defaults,
    selection,
    tab,
  );
  assert.deepEqual(marked(updated), ["a:new"]);
  // Even if a stale workspace belongs to the first project, the exact agent wins.
  assert.equal(
    selectedProject(run().children, {
      agentKey: "a:two",
      workspaceKey: "b:dir",
    }).name,
    "other",
  );
});

test("项目及工作区集合合并后，详情仍保留每条会话的原项目和工作区", () => {
  const config = {
    ...defaults,
    mapping: { "a:dir2": "alpha" },
    collections: { "a:dir": "合并", "a:dir2": "合并" },
  };
  const folder = run(config).children[0].children[0].children[0];
  assert.equal(folder.folders.length, 2);
  const item = folder.children.find((child) => child.a.ref.key === "a:two");
  assert.deepEqual(sessionLocation(item, config), {
    group: "alpha",
    project: "other",
    workspace: "folder3",
    directory: ws[3].directory,
    branch: ws[3].branch,
  });
});

test("进入概览或跨项目切换时列表不变，只移动当前标记，隐藏规则仍然优先", () => {
  const root = run();
  const [first, second] = root.children;
  const opened = expandProject(new Set(), first.key);
  const both = expandProject(opened, second.key);
  assert.equal(expandProject(both, first.key), both);
  assert.deepEqual([...opened], [first.key]);
  const overview = sidebarRows(root, defaults, {}, { ...tab, opened });
  assert.equal(
    overview.some((line) => line.current),
    false,
  );
  for (const agentKey of ["a:two", "b:one", "a:one"]) {
    const next = sidebarRows(
      root,
      defaults,
      { agentKey },
      { ...tab, opened: both },
    );
    assert.deepEqual(
      next.map((line) => line.n.name),
      ["alpha", "folder0", "task0", "folder1", "task1", "other", "task3"],
    );
    assert.deepEqual(
      next.filter((line) => line.current).map((line) => line.n.a.ref.key),
      [agentKey],
    );
  }
  const hidden = setProjectVisible(defaults, first, false);
  assert.deepEqual(
    sidebarRows(visibleRoot(root, hidden), hidden, {}, tab).map(
      (line) => line.n.name,
    ),
    ["other", "task3"],
  );
});

test("切换当前会话不改变任何已选择的项目和会话排序", () => {
  const seed = run();
  const opened = new Set(seed.children.map((project) => project.key));
  for (const sort of [
    "名称",
    "名称倒序",
    "最近活动",
    "待处理优先",
    "会话数",
    "自定义",
  ]) {
    const config = {
      ...defaults,
      sort: { ...defaults.sort, product: sort, agent: sort },
      manual: { root: [...opened].reverse() },
    };
    const root = run(config);
    const order = (agentKey) =>
      sidebarRows(root, config, { agentKey }, { opened }).map(({ n }) => n.key);
    assert.deepEqual(order("a:one"), order("b:one"));
    assert.deepEqual(order("a:two"), order("a:one"));
    assert.deepEqual(order(undefined), order("a:two"));
  }
});

test("同主机同目录两个工作区、零会话，显示一次目录且保留两个入口", () => {
  const folders = [
    { ...ws[0], title: "初始化项目", directory: "/projects/shared" },
    {
      ...ws[3],
      title: "解释插件机制",
      projectDisplayName: "alpha",
      directory: "/projects/shared",
    },
  ];
  const root = build(hosts, [...folders, folders[0]], [], defaults);
  const project = root.children[0];
  assert.equal(project.total, 0);
  assert.equal(workspaceCount(project), 2);
  const locations = workspaceGroups(project);
  assert.equal(locations.length, 1);
  assert.equal(locations[0].directory, "/projects/shared");
  assert.deepEqual(
    locations[0].items
      .map((item) => [item.label, item.workspace.ref.key, item.sessions])
      .sort(),
    [
      ["初始化项目", "a:dir", 0],
      ["解释插件机制", "a:dir2", 0],
    ],
  );
});

test("同名工作区集合与相同路径下按主机隔离，每个工作区归属和会话数准确", () => {
  const folders = ws.map((folder) => ({
    ...folder,
    directory: "/repo",
    projectDisplayName: "alpha",
  }));
  const config = {
    ...defaults,
    collections: { "a:dir": "产品", "b:dir": "产品", "a:dir2": "产品" },
  };
  const project = build(
    hosts,
    folders,
    [...agents, { ...agents[0], ref: ref("a", "duplicate-name") }],
    config,
  ).children[0];
  assert.equal(project.total, 4);
  assert.equal(workspaceCount(project), 3);
  const locations = workspaceGroups(project);
  assert.equal(locations.length, 2);
  const selected = locations.find((place) => place.hostId === "a");
  assert.deepEqual(
    selected.items.map((item) => [item.label, item.collection, item.sessions]),
    [
      ["folder0", "产品", 2],
      ["folder3", "产品", 1],
    ],
  );
  assert.equal(
    locations.find((place) => place.hostId === "b").items[0].sessions,
    1,
  );
});

test("同主机重名工作区仅在侧栏附短 ID，跨主机同名保留原名", () => {
  const folders = [ws[0], ws[3], ws[1]].map((workspace) => ({
    ...workspace,
    projectDisplayName: "alpha",
    title: "alpha",
    branch: "feature/changes",
  }));
  const root = build(hosts, folders, [], defaults);
  const project = root.children[0];
  const { children } = sidebarRows(root, defaults, {})[1].n;
  const byRef = new Map(children.map((n) => [n.w.ref.key, n.name]));
  assert.equal(byRef.get("a:dir"), "alpha · #dir");
  assert.equal(byRef.get("a:dir2"), "alpha · #dir2");
  assert.equal(byRef.get("b:dir"), "alpha");
  assert.ok(
    workspaceGroups(project)
      .flatMap((group) => group.items)
      .every((item) => item.label === "alpha"),
  );
});

test("状态分页只留下对应会话并重算数量，结果仍按工作区分组，折叠单独记住", () => {
  const root = run();
  const keep = (focus) => narrowRoot(root, sessionMatcher(focus));
  const titles = (tree) => tasks(tree).map((node) => node.name);
  assert.deepEqual(titles(keep("need")), ["task1"]);
  assert.deepEqual(titles(keep("running")), ["task0"]);
  assert.deepEqual(titles(keep("finished")), ["task3"]);
  assert.equal(keep("all").total, root.total);
  const waiting = keep("need");
  assert.equal(waiting.total, 1);
  assert.equal(waiting.need, 1);
  assert.equal(waiting.counts.running, 0);
  assert.deepEqual(
    waiting.children.map((project) => [project.name, project.total]),
    [["alpha", 1]],
  );
  // The source tree keeps every session for the other tabs.
  assert.equal(root.total, 3);
  assert.equal(root.children.length, 2);

  // Results are open from the start and keep their own folds. The flat
  // layout already lists sessions, so its tabs share the list's folds.
  const { key } = waiting.children[0];
  const workspace = projectWorkspaces(waiting.children[0])[0];
  const store = "s:" + workspace.ref.key;
  const names = (config) =>
    sidebarRows(
      waiting,
      { ...defaults, ...config },
      {},
      { opened: new Set(), narrowed: true },
    ).map((line) => [line.n.level, line.n.name, line.folded]);
  const open = [
    ["product", "alpha", false],
    ["agent", "task1", false],
  ];
  const closed = [["product", "alpha", true]];
  assert.deepEqual(names({}), open);
  assert.deepEqual(names({ fold: { [key]: true, [store]: true } }), open);
  assert.deepEqual(names({ fold: { ["t:" + store]: true } }), closed);
  // The one workspace left still shows its name on the project's row.
  const [head] = sidebarRows(waiting, defaults, {}, { narrowed: true });
  assert.equal(head.home.ref.key, workspace.ref.key);
  assert.equal(head.opens, true);
  const flat = { workspaceView: "flat" };
  assert.deepEqual(names(flat), closed);
  assert.deepEqual(names({ ...flat, fold: { [key]: false } }), open);
});

test("创建时间相同、无效或缺失时按中文数字名称和稳定键排序", () => {
  const list = ["任务10", "任务2", "任务2", "任务1", "任务11"].map(
    (title, i) => ({
      ...agents[0],
      title,
      ref: ref("a", String(5 - i)),
      createdAt: i < 3 ? "2026-01-01" : i === 3 ? "invalid" : undefined,
    }),
  );
  for (const [agent, expected] of [
    ["创建时间", ["3", "4", "5", "2", "1"]],
    ["自定义", ["3", "4", "5", "2", "1"]],
    ["名称", ["2", "3", "4", "5", "1"]],
    ["名称倒序", ["1", "5", "3", "4", "2"]],
  ]) {
    const root = run({ sort: { ...defaults.sort, agent } }, list);
    assert.deepEqual(
      tasks(root).map((row) => row.a.ref.id),
      expected,
      agent,
    );
  }
});
