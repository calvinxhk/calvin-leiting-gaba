import { test } from "node:test";
import assert from "node:assert/strict";
import { setImmediate as flush } from "node:timers/promises";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents:
      'export * from "./client/activity"; export * from "./client/snapshots"; export { classify } from "./client/model";',
    resolveDir: process.cwd(),
  },
  platform: "node",
  bundle: true,
  format: "esm",
  write: false,
});
const {
  createActivityStore,
  activityOf,
  classify,
  sessionSnapshot,
  workspaceSnapshot,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

const agent = (id, kind) => ({
  id,
  lastUserMessageAt: "2026-11-10T15:00:00Z",
  pendingPermissions: kind ? [{ kind }] : [],
});
const page = (agents, nextCursor = null) => ({
  entries: agents.map((agent) => ({ agent })),
  pageInfo: { nextCursor },
});

// The SDK replays the first page when a subscriber attaches, and again after
// reconnect. Subsequent upserts and removals can race with cursor responses.
function directory(initial, loadNext) {
  const calls = [];
  let observer,
    released = 0,
    detached = 0;
  const subscription = {
    subscribe(next) {
      observer = next;
      next.snapshot(initial);
      return () => detached++;
    },
    async release() {
      released++;
    },
  };
  return {
    calls,
    agents: {
      async list(options) {
        calls.push(options);
        if (options.page.cursor) return loadNext(options.page.cursor);
        return { ...initial, subscription };
      },
    },
    cleanup: () => [detached, released],
    replay: (page) => observer.snapshot(page),
    fail: () => observer.error(new Error("offline")),
    remove: (agentId) =>
      observer.update({
        type: "agent_update",
        payload: { kind: "remove", agentId },
      }),
    upsert: (agent) =>
      observer.update({
        type: "agent_update",
        payload: { kind: "upsert", agent },
      }),
  };
}

test("只保留请求类型、提问和在办标志，不从消息文本或空闲时长推断", () => {
  const signal = activityOf({
    ...agent("one"),
    pendingPermissions: [
      { kind: "tool" },
      {
        kind: "question",
        get description() {
          throw new Error("never read");
        },
      },
    ],
    activeTurn: { id: "turn" },
  });
  assert.deepEqual(signal, {
    request: "question",
    hasPrompt: true,
    working: true,
  });
  assert.equal(activityOf(agent("one", "plan")).request, "confirm");
  assert.equal(activityOf(agent("one", "tool")).request, "tool");
  assert.deepEqual(activityOf({ title: "你觉得呢？" }), {
    request: null,
    hasPrompt: false,
    working: false,
  });
  for (const running of [
    { waitingOn: 2 },
    { waitingOn: 0, backgroundWork: { count: 2, runningCount: 1 } },
    { nextTurnPending: true },
    { backgroundWork: { runningCount: 1 } },
    { backgroundWork: { count: 2 } },
  ])
    assert.equal(activityOf(running).working, true);
  assert.equal(
    activityOf({ backgroundWork: { count: 2, runningCount: 0 } }).working,
    false,
  );
});

function withChildren(api) {
  let observer;
  const calls = [];
  return {
    ...api,
    callsToEvents: calls,
    observeEvents(events) {
      calls.push(events);
      return {
        subscribe(next) {
          observer = next;
          next.snapshot({});
          return () => calls.push("detach");
        },
        async release() {
          calls.push("release");
        },
      };
    },
    reconnect: () => observer.snapshot({}),
    unavailable: () => observer.error(new Error("offline")),
    child(parentAgentId, id, status) {
      observer.update({
        type: "agent.provider_subagents.update",
        payload:
          status === "remove" || status === "timeline"
            ? {
                kind: status,
                parentAgentId,
                subagentId: id,
                get item() {
                  throw new Error("do not read the conversation");
                },
              }
            : {
                kind: "upsert",
                subagent: {
                  id,
                  parentAgentId,
                  status,
                  get description() {
                    throw new Error("do not read the task");
                  },
                },
              },
      });
    },
  };
}

test("主轮已结束且等待数为零，两个提供方子任务全部退出后才收工", async () => {
  const parent = {
    ...agent("parent"),
    status: "idle",
    attentionReason: "finished",
    waitingOn: 0,
    backgroundWork: { count: 0 },
  };
  const local = withChildren(directory(page([parent, agent("other")])));
  const remote = withChildren(directory(page([parent])));
  const store = createActivityStore((host) => (host === "a" ? local : remote));
  const stop = store.subscribe(["a", "b"], () => {});
  const stopTower = store.subscribe(["a"], () => {});
  await flush();
  const state = (host = "a", id = "parent") =>
    classify({ ...parent, activity: store.read().get(host).get(id) });
  assert.deepEqual(local.callsToEvents, [["agent.provider_subagents.update"]]);
  assert.equal(state(), "finished");
  const before = store.read();
  local.child("parent", "one", "running");
  local.child("parent", "two", "running");
  assert.equal(state(), "running");
  assert.equal(state("b"), "finished");
  assert.equal(state("a", "other"), "finished");
  assert.equal(before.get("a").get("parent").working, false);
  const busy = store.read();
  local.child("parent", "one", "running");
  local.child("parent", "one", "timeline");
  local.child("other", "one", "completed");
  assert.equal(store.read(), busy);
  local.replay(page([parent, agent("other")]));
  assert.equal(state(), "running");
  local.upsert({ ...parent, activeTurn: { id: "turn" } });
  local.upsert({ ...parent, pendingPermissions: [{ kind: "question" }] });
  assert.equal(state(), "input");
  local.upsert(parent);
  local.child("parent", "one", "completed");
  assert.equal(state(), "running");
  local.child("parent", "two", "completed");
  assert.equal(state(), "finished");
  for (const status of ["failed", "canceled", "remove"]) {
    local.child("parent", "again", "running");
    assert.equal(state(), "running");
    local.child("parent", "again", status);
    local.child("parent", "again", "timeline");
    assert.equal(state(), "finished");
  }
  local.upsert({ ...parent, waitingOn: 1 });
  local.child("parent", "last", "running");
  local.child("parent", "last", "completed");
  assert.equal(state(), "running");
  stop();
  assert.equal(local.callsToEvents.length, 1);
  stopTower();
  assert.deepEqual(local.callsToEvents.slice(1), ["detach", "release"]);
  local.child("parent", "late", "running");
  assert.equal(store.read().size, 0);
});

test("子任务可以先于父会话到达，休眠、移除、重连和订阅失败不会留下假忙", async () => {
  const parent = { ...agent("a"), status: "idle" };
  const api = withChildren(directory(page([])));
  const store = createActivityStore(() => api);
  const stop = store.subscribe(["host"], () => {});
  await flush();
  const state = () =>
    classify({ ...parent, activity: store.read().get("host").get("a") });
  api.child("a", "child", "running");
  assert.equal(state(), "running");
  api.upsert(parent);
  assert.equal(state(), "running");
  for (const reset of [
    () => api.upsert({ ...parent, status: "closed" }),
    () => api.remove("a"),
    () => api.replay(page([])),
    () => api.reconnect(),
    () => api.unavailable(),
  ]) {
    api.child("a", "child", "running");
    assert.equal(state(), "running");
    reset();
    api.upsert(parent);
    assert.equal(state(), "finished");
  }
  api.upsert(agent("a", "tool"));
  assert.equal(state(), "permission");
  stop();
});

test("一台主机只订阅一次，同 ID 跨主机隔离，已读提问、回答、执行、结束、再开工实时切换", async () => {
  const local = directory(page([agent("same", "question")]));
  const remote = directory(page([agent("same", "tool")]));
  const store = createActivityStore((hostId) =>
    hostId === "a" ? local : remote,
  );
  let changes = 0;
  const closeSidebar = store.subscribe(["a", "b"], () => changes++);
  const closeRadar = store.subscribe(["a"], () => {});
  await flush();
  for (const api of [local, remote])
    assert.deepEqual(api.calls, [
      { scope: "active", page: { limit: 200 }, subscribe: {} },
    ]);
  const state = (hostId, status) =>
    classify({
      status,
      requiresAttention: false,
      attentionReason: null,
      activity: store.read().get(hostId)?.get("same"),
    });
  assert.equal(state("a", "running"), "input");
  assert.equal(state("b", "running"), "permission");
  const snapshot = store.read();
  local.upsert({ ...agent("same", "question"), title: "renamed" });
  assert.equal(store.read(), snapshot);
  assert.equal(changes, 2);
  local.upsert({ ...agent("same"), activeTurn: { id: "live" } });
  assert.equal(state("a", "running"), "running");
  assert.equal(state("a", "idle"), "running");
  assert.equal(snapshot.get("a").get("same").request, "question");
  local.upsert(agent("same"));
  assert.equal(state("a", "idle"), "finished");
  local.upsert({ ...agent("same"), waitingOn: 1 });
  assert.equal(state("a", "idle"), "running");
  local.remove("same");
  assert.equal(state("a", "idle"), "idle");
  assert.equal(state("b", "running"), "permission");
  closeSidebar();
  assert.deepEqual(remote.cleanup(), [1, 1]);
  assert.deepEqual(local.cleanup(), [0, 0]);
  assert.equal(store.read().has("b"), false);
  closeRadar();
  local.upsert(agent("late", "question"));
  assert.deepEqual(local.cleanup(), [1, 1]);
  assert.equal(store.read().size, 0);
});

test("分页期间的回答和删除不会被旧页覆盖，重连后忽略迟到的上次快照", async () => {
  const pages = new Map();
  const api = directory(
    page([agent("initial")], "second"),
    (cursor) => new Promise((resolve) => pages.set(cursor, resolve)),
  );
  const store = createActivityStore(() => api);
  const detach = store.subscribe(["host"], () => {});
  const read = () => store.read().get("host");
  await flush();
  api.remove("gone");
  api.upsert(agent("answered"));
  pages.get("second")(
    page(
      [agent("gone", "tool"), agent("answered", "question"), agent("added")],
      "late",
    ),
  );
  await flush();
  assert.equal(read().has("gone"), false);
  assert.equal(read().get("answered").request, null);
  assert.ok(read().has("added"));
  api.replay(page([agent("fresh")]));
  pages.get("late")(page([agent("stale", "question")]));
  await flush();
  assert.deepEqual([...read().keys()], ["fresh"]);
  api.fail();
  assert.equal(read().size, 0);
  api.replay(page([agent("after", "question")], "last"));
  detach();
  pages.get("last")(page([agent("later")]));
  await flush();
  assert.equal(store.read().size, 0);
});

test("刚连接就卸载会释放订阅，主机不可用或目录翻页失败时其他会话继续更新", async () => {
  const early = directory(page([agent("unmounted")]));
  const broken = directory(page([agent("one")], "bad"), async () => {
    throw new Error("disconnected");
  });
  const store = createActivityStore((host) => {
    if (host === "missing") throw new Error("no host");
    if (host === "old") return { agents: {} };
    if (host === "single")
      return {
        agents: { list: async () => page([agent("stale", "question")]) },
      };
    return host === "early" ? early : broken;
  });
  store.subscribe(["early"], () => assert.fail("already closed"))();
  const detach = store.subscribe(
    ["missing", "old", "single", "host"],
    () => {},
  );
  await flush();
  assert.deepEqual(early.cleanup(), [0, 1]);
  assert.equal(store.read().has("early"), false);
  assert.equal(store.read().has("single"), false);
  assert.equal(store.read().get("host").get("one").request, null);
  broken.upsert(agent("one", "question"));
  assert.equal(store.read().get("host").get("one").request, "question");
  detach();
  assert.equal(store.read().size, 0);
});

test("会话和工作区按快照复用，实时请求变化不会修改旧值，重连和改名会读取新值", () => {
  const ref = { hostId: "a", id: "1", key: "a:1" };
  let reads = 0;
  const group = {
    items: [ref],
    get title() {
      reads++;
      return JSON.stringify({ title: "原会话", status: "idle" });
    },
  };
  const first = sessionSnapshot(group);
  assert.equal(sessionSnapshot(group), first);
  const request = activityOf(agent("1", "question"));
  const pending = sessionSnapshot(group, request);
  assert.equal(sessionSnapshot(group, request), pending);
  assert.equal(classify(pending), "input");
  assert.equal(classify(first), "idle");
  assert.equal(classify(sessionSnapshot(group)), "idle");
  assert.equal(classify(pending), "input");
  assert.equal(reads, 1);

  const renamed = { items: [ref], title: JSON.stringify({ title: "新标题" }) };
  assert.equal(sessionSnapshot(renamed).title, "新标题");
  const folder = workspaceSnapshot(renamed);
  assert.equal(workspaceSnapshot(renamed), folder);
  const reconnected = { ...renamed, items: [{ ...ref }] };
  assert.equal(workspaceSnapshot(reconnected).ref, reconnected.items[0]);
  assert.equal(sessionSnapshot(reconnected).ref, reconnected.items[0]);
  assert.equal(first.title, "原会话");
});
