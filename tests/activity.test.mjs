import { test } from "node:test";
import assert from "node:assert/strict";
import { setImmediate as flush } from "node:timers/promises";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents:
      'export * from "./client/activity"; export * from "./client/snapshots"; export { classify, activityGaps, serviceStatus, unreadDock, loneIdleParents } from "./client/model";',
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
  serviceStatus,
  unreadDock,
  loneIdleParents,
  activityGaps,
  sessionSnapshot,
  workspaceSnapshot,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

const agent = (id, kind) => ({
  id,
  lastUserMessageAt: "2026-11-10T15:00:00Z",
  pendingPermissions: kind ? [{ id: "ask", kind }] : [],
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
  assert.equal(
    activityOf({
      pendingPermissions: [{ kind: "tool", name: "request_user_input_async" }],
    }).request,
    "question",
  );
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

function withEvents(api) {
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
    request(agentId, id, kind = "question") {
      observer.update({
        type: "agent_permission_request",
        payload: {
          agentId,
          request: {
            id,
            kind,
            get input() {
              throw new Error("never read the question");
            },
          },
        },
      });
    },
    answer(agentId, requestId) {
      observer.update({
        type: "agent_permission_resolved",
        payload: {
          agentId,
          requestId,
          get resolution() {
            throw new Error("never read the answer");
          },
        },
      });
    },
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

test("主轮已结束且等待数为零，两个提供方子任务全部退出后才归入已靠港", async () => {
  const parent = {
    ...agent("parent"),
    status: "idle",
    attentionReason: "finished",
    waitingOn: 0,
    backgroundWork: { count: 0 },
  };
  const local = withEvents(directory(page([parent, agent("other")])));
  const remote = withEvents(directory(page([parent])));
  const store = createActivityStore((host) => (host === "a" ? local : remote));
  const stop = store.subscribe(["a", "b"], () => {});
  const stopTower = store.subscribe(["a"], () => {});
  await flush();
  const state = (host = "a", id = "parent") =>
    classify({ ...parent, activity: store.read().get(host).get(id) });
  assert.deepEqual(local.callsToEvents, [
    [
      "agent.provider_subagents.update",
      "agent_permission_request",
      "agent_permission_resolved",
    ],
  ]);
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

test("常驻服务按主机和实例核对，已读及旧版工作区不反转靠港，同数量替换与重连不漏作业", async () => {
  const workspace = { key: "w", hostId: "a" };
  const parent = {
    ...agent("parent"),
    ref: { key: "a:parent", hostId: "a" },
    workspace,
    status: "idle",
    attentionReason: "finished",
    requiresAttention: true,
    updatedAt: "2026-01-01T10:12:00Z",
    waitingOn: 1,
    backgroundWork: { count: 1 },
  };
  const shell = {
    id: "shell",
    kind: "shell",
    startedAt: "2026-01-01T10:00:00Z",
  };
  const preview = { ...shell, command: "vite preview" };
  const render = { ...shell, command: "node render.js" };
  const hosts = {};
  const feeds = [];
  const store = createActivityStore((hostId) => {
    const host = withEvents(directory(page([parent])));
    hosts[hostId] = host;
    host.agents.ref = () => ({
      backgroundWork: {
        subscribe(next, { onError }) {
          const feed = { hostId, next, onError, detached: false };
          feeds.push(feed);
          return () => (feed.detached = true);
        },
      },
    });
    return host;
  });
  const stop = store.subscribe(["a", "b"], () => {});
  const stopTower = store.subscribe(["a"], () => {});
  const session = (host = "a") => ({
    ...parent,
    activity: store.read().get(host).get(parent.id),
  });
  const state = (host) => classify(session(host));
  await flush();
  assert.equal(feeds.length, 2);
  const first = feeds.find((feed) => feed.hostId === "a");
  assert.equal(state(), "running");
  first.next([preview]);
  assert.equal(state(), "finished");
  assert.equal(state("b"), "running");
  assert.equal(serviceStatus(session()), "预览运行中");
  assert.equal(unreadDock(session()), true);
  const read = { ...parent, attentionReason: null, requiresAttention: false };
  hosts.a.upsert(read);
  assert.equal(unreadDock(session()), false);
  assert.equal(state(), "finished");
  assert.equal(
    loneIdleParents([{ ref: workspace, status: "running" }], [session()]).size,
    0,
  );
  hosts.a.child(parent.id, "one", "running");
  assert.equal(state(), "running");
  hosts.a.request(parent.id, "ask");
  assert.equal(state(), "input");
  hosts.a.child(parent.id, "one", "completed");
  hosts.a.answer(parent.id, "ask");
  assert.equal(state(), "finished");
  hosts.a.upsert({
    ...read,
    requiresAttention: true,
    attentionReason: "error",
  });
  assert.equal(state(), "error");
  assert.equal(unreadDock(session()), false);
  hosts.a.upsert({ ...read, waitingOn: 2 });
  assert.equal(state(), "running");
  hosts.a.upsert(read);
  first.next([render]);
  assert.equal(state(), "running");
  first.next([preview]);
  assert.equal(state(), "finished");
  first.onError(Error("offline"));
  assert.equal(state(), "running");
  store.retryBackground("a", parent.id);
  await flush();
  assert.equal(first.detached, true);
  const retry = feeds.at(-1);
  retry.next([preview]);
  assert.equal(state(), "finished");
  const older = {
    ...read,
    updatedAt: "2026-01-01T10:11:00Z",
    backgroundWork: { count: 0 },
  };
  hosts.a.replay(page([older]));
  await flush();
  assert.equal(retry.detached, true);
  retry.next([preview]);
  assert.equal(state(), "running");
  const reconnected = feeds.at(-1);
  reconnected.next([preview]);
  assert.equal(state(), "finished");
  assert.equal(session().activity.updatedAt, read.updatedAt);
  store.resume();
  await flush();
  assert.equal(reconnected.detached, true);
  const resumed = feeds.findLast((feed) => feed.hostId === "a");
  resumed.next([render]);
  assert.equal(state(), "running");
  reconnected.next([preview]);
  assert.equal(state(), "running");
  resumed.next([preview]);
  assert.equal(state(), "finished");
  hosts.a.upsert({ ...read, status: "running" });
  assert.equal(resumed.detached, true);
  resumed.next([preview]);
  assert.equal(state(), "running");
  assert.equal(serviceStatus(session()), "");
  hosts.a.upsert(read);
  await flush();
  hosts.a.remove(parent.id);
  assert.equal(feeds.at(-1).detached, true);
  stop();
  stopTower();
  assert.ok(feeds.every((feed) => feed.detached));
});

test("异步提问先于目录到达，运行、已读和子任务更新都不能盖过尚未回答的问题", async () => {
  const live = {
    ...agent("live"),
    status: "running",
    activeTurn: { turnId: "busy" },
    requiresAttention: false,
    attentionReason: null,
  };
  const api = withEvents(directory(page([live])));
  const remote = withEvents(directory(page([live])));
  const store = createActivityStore((id) => (id === "a" ? api : remote));
  const stop = store.subscribe(["a", "b"], () => {});
  await flush();
  const state = (host = "a") =>
    classify({ ...live, activity: store.read().get(host).get("live") });
  assert.equal(state(), "running");
  api.request("live", "one");
  assert.equal(state(), "input");
  assert.equal(state("b"), "running");
  const first = store.read();
  api.request("live", "one");
  api.upsert({ ...live, waitingOn: 1 });
  api.child("live", "worker", "running");
  assert.equal(store.read(), first);
  api.request("live", "two");
  api.request("live", "allow", "tool");
  api.answer("live", "one");
  api.answer("live", "one");
  api.request("live", "one");
  assert.equal(state(), "input");
  api.answer("live", "two");
  assert.equal(state(), "permission");
  api.answer("live", "allow");
  assert.equal(state(), "running");
  assert.equal(first.get("a").get("live").request, "question");
  stop();
  api.request("live", "late");
  assert.equal(store.read().size, 0);
});

test("目录先到时重复通知不锁住待应答，事件断线后以新的目录为准", async () => {
  const api = withEvents(directory(page([agent("live", "question")])));
  const store = createActivityStore(() => api);
  const stop = store.subscribe(["a"], () => {});
  await flush();
  const request = () => store.read().get("a").get("live").request;
  const before = store.read();
  api.request("live", "ask");
  assert.equal(store.read(), before);
  api.upsert(agent("live"));
  assert.equal(request(), null);
  for (const reset of [api.reconnect, api.unavailable]) {
    api.request("live", "another");
    assert.equal(request(), "question");
    reset();
    api.upsert(agent("live"));
    assert.equal(request(), null);
  }
  stop();
});

test("首次分页中的提问和回答按请求 ID 合并，迟到的页面、休眠、移除和重连不留下旧问题", async () => {
  let resolve;
  const old = { id: "old", kind: "question" };
  const api = withEvents(
    directory(
      page([{ ...agent("first"), pendingPermissions: [old] }], "more"),
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    ),
  );
  const store = createActivityStore(() => api);
  const stop = store.subscribe(["a"], () => {});
  const request = (id) => store.read().get("a").get(id)?.request;
  api.request("next", "new");
  await flush();
  assert.equal(request("next"), "question");
  api.answer("first", "old");
  assert.equal(request("first"), null);
  api.answer("late", "old");
  resolve(
    page([
      {
        ...agent("late"),
        pendingPermissions: [old, { id: "t", kind: "tool" }],
      },
      agent("next"),
    ]),
  );
  await flush();
  assert.equal(request("late"), "tool");
  assert.equal(request("next"), "question");
  assert.equal(store.read().get("a").get("next").hasPrompt, true);
  api.upsert({
    ...agent("next"),
    pendingPermissions: [{ id: "new", kind: "question" }],
  });
  api.upsert(agent("next"));
  assert.equal(request("next"), null);
  for (const reset of [
    () => api.upsert({ ...agent("next"), status: "closed" }),
    () => api.remove("next"),
    () => api.replay(page([agent("next")])),
    () => api.fail(),
  ]) {
    api.request("next", "again");
    assert.equal(request("next"), "question");
    reset();
    api.upsert(agent("next"));
    assert.equal(request("next"), null);
  }
  stop();
});

test("子任务可以先于父会话到达，休眠、移除、重连和订阅失败不会留下假忙", async () => {
  const parent = { ...agent("a"), status: "idle" };
  const api = withEvents(directory(page([])));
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

test("工作区报待处理时核对同一台主机的具体会话，不把终端或相邻会话算成提问", async () => {
  const workspace = { id: "w", hostId: "a", key: "a:w" };
  const one = { ref: { id: "one", hostId: "a" }, workspace, status: "running" };
  const two = { ...one, ref: { id: "two", hostId: "a" } };
  const sessions = [
    one,
    two,
    { ...one, status: "closed" },
    { ...one, background: true },
    { ...one, ref: { id: "one", hostId: "b" } },
    { ...one, workspace: { ...workspace, key: "elsewhere" } },
  ];
  const ws = [{ ref: workspace, indicator: "needs_input" }];
  assert.deepEqual(activityGaps(ws, sessions), [
    ["a", "one", "w", "needs_input"],
    ["a", "two", "w", "needs_input"],
  ]);
  assert.deepEqual(
    activityGaps([{ ref: workspace, status: "running" }], sessions),
    [],
  );
  assert.deepEqual(
    activityGaps(ws, [one, { ...two, activity: { request: "tool" } }]),
    [],
  );
  const api = withEvents(directory(page([agent("one"), agent("two")])));
  const reads = [];
  api.agents.ref = (id) => ({
    refresh: () => new Promise((resolve) => reads.push({ id, resolve })),
  });
  const store = createActivityStore(() => api);
  const stop = store.subscribe(["a"], () => {});
  await flush();
  const check = (current = () => true) =>
    store.checkActivity("a", "one", "w", current);
  const request = () => store.read().get("a").get("one")?.request;
  const result = {
    agent: {
      ...agent("one"),
      workspaceId: "w",
      pendingPermissions: [{ id: "ask", kind: "question" }],
    },
  };
  const first = check();
  await check();
  assert.equal(reads.length, 1);
  reads.shift().resolve({ agent: { ...agent("one"), workspaceId: "w" } });
  await first;
  assert.equal(request(), null);
  let visible = true;
  const outdated = check(() => visible);
  visible = false;
  reads.shift().resolve(result);
  await outdated;
  assert.equal(request(), null);
  for (const newer of [
    () => api.answer("one", "ask"),
    () => api.remove("one"),
    () => api.upsert({ ...agent("one"), status: "closed" }),
    () => api.replay(page([agent("one")])),
  ]) {
    const reading = check();
    newer();
    reads.shift().resolve(result);
    await reading;
    assert.ok(!request());
    api.upsert(agent("one"));
  }
  const mismatch = check();
  reads.shift().resolve({ agent: { ...result.agent, workspaceId: "wrong" } });
  await mismatch;
  assert.equal(request(), null);
  visible = true;
  const last = check(() => visible);
  await check();
  visible = false;
  api.upsert({ ...agent("one"), activeTurn: { id: "busy" } });
  reads.shift().resolve(result);
  await last;
  assert.equal(request(), "question");
  api.answer("one", "ask");
  assert.equal(request(), null);
  assert.equal(store.read().get("a").get("one").working, true);
  stop();
});

test("工作区会话很多时限制补查并发，已经回答或关闭的会话不再补查", async () => {
  const api = withEvents(directory(page([])));
  const reads = [];
  api.agents.ref = (id) => ({
    refresh: () => new Promise((resolve) => reads.push({ id, resolve })),
  });
  const store = createActivityStore(() => api);
  const stop = store.subscribe(["a"], () => {});
  await flush();
  const pending = Array.from({ length: 12 }, (_, i) =>
    store.checkActivity("a", String(i), "w", () => true),
  );
  assert.equal(reads.length, 4);
  api.answer("4", "ask");
  api.remove("5");
  api.upsert({ ...agent("6"), status: "closed" });
  reads[0].resolve(null);
  await flush();
  assert.equal(reads[4].id, "7");
  stop();
  for (const read of reads) read.resolve(null);
  await Promise.all(pending);
  assert.equal(reads.length, 5);
  assert.equal(store.read().size, 0);
});

test("工作区在运行时按会话核实，找回休眠后重开的那一条，终端和相邻会话不跟着变忙", async () => {
  const workspace = { id: "w", hostId: "a", key: "a:w" };
  const session = (id, status, second) => ({
    ...agent(id),
    status,
    updatedAt: new Date(1_750_000_000_000 + second * 1000).toISOString(),
    ref: { id, hostId: "a", key: "a:" + id },
    workspace,
    workspaceId: workspace.id,
  });
  const other = session("other", "idle", 0);
  const asleep = session("live", "closed", 0);
  const active = session("live", "running", 1);
  const done = session("live", "idle", 2);
  const api = directory(page([other, asleep]));
  const responses = new Map([
    ["other", other],
    ["live", active],
  ]);
  api.agents.ref = (id) => ({
    refresh: async () => ({ agent: responses.get(id) }),
  });
  const store = createActivityStore(() => api);
  const stop = store.subscribe(["a"], () => {});
  await flush();
  const rows = () =>
    [other, asleep].map((a) => ({
      ...a,
      activity: store.read().get("a").get(a.id),
    }));
  const running = { ref: workspace, status: "running" };
  const finished = { ref: workspace, status: "done" };
  const check = ([host, id, workspace]) =>
    store.checkActivity(host, id, workspace, () => true);
  const gaps = activityGaps(
    [running],
    [
      ...rows(),
      { ...asleep, background: true },
      { ...asleep, ref: { ...asleep.ref, hostId: "b" } },
    ],
  );
  assert.deepEqual(gaps, [
    ["a", "other", "w", "running"],
    ["a", "live", "w", "running"],
  ]);
  assert.deepEqual(
    activityGaps([{ ref: workspace, indicator: "running" }], rows()),
    gaps,
  );
  assert.deepEqual(
    activityGaps([{ ...running, background: true }], rows()),
    [],
  );
  assert.deepEqual(activityGaps([finished], rows()), []);
  await Promise.all(gaps.map(check));
  assert.deepEqual(rows().map(classify), ["finished", "running"]);
  assert.deepEqual(activityGaps([running], rows()), []);
  const ended = activityGaps([finished], rows());
  assert.deepEqual(ended, [["a", "live", "w", "done"]]);
  await check(ended[0]);
  assert.equal(classify(rows()[1]), "running");
  responses.set("live", done);
  await check(ended[0]);
  assert.deepEqual(rows().map(classify), ["finished", "finished"]);
  assert.deepEqual(activityGaps([finished], rows()), []);
  await Promise.all(activityGaps([running], rows()).map(check));
  assert.deepEqual(rows().map(classify), ["finished", "finished"]);
  stop();
});

test("补查返回时已结束、已归档、已离开或属于其他工作区的会话都不能重新开始", async () => {
  const live = {
    ...agent("live"),
    status: "running",
    workspaceId: "w",
    updatedAt: "2026-04-05T12:00:01Z",
  };
  const done = { ...live, status: "idle", updatedAt: "2026-04-05T12:00:02Z" };
  const api = directory(page([{ ...done, updatedAt: "2026-04-05T12:00:00Z" }]));
  let reply;
  api.agents.ref = () => ({
    refresh: () =>
      new Promise((resolve) => {
        reply = resolve;
      }),
  });
  const store = createActivityStore(() => api);
  const stop = store.subscribe(["a"], () => {});
  await flush();
  const check = () => store.checkActivity("a", "live", "w", () => true);
  const state = () =>
    classify({ status: "idle", activity: store.read().get("a").get("live") });
  for (const change of [
    { workspaceId: "x" },
    { id: "x" },
    { archivedAt: live.updatedAt },
    { background: true },
  ]) {
    const read = check();
    reply({ agent: { ...live, ...change } });
    await read;
    assert.equal(state(), "finished");
  }
  const read = check();
  api.upsert(done);
  reply({ agent: live });
  await read;
  assert.equal(state(), "finished");
  const leaving = check();
  stop();
  reply({ agent: live });
  await leaving;
  assert.equal(store.read().size, 0);
});

test("按主机时间合并会话摘要和目录，旧的结束或休眠记录不能覆盖活跃轮次", async () => {
  const at = (second) =>
    new Date(1_750_000_000_000 + second * 1000).toISOString();
  const record = (status, second) => ({
    ...agent("live"),
    status,
    updatedAt: at(second),
    attentionReason: status === "idle" ? "finished" : null,
  });
  const active = {
    ...record("running", 2),
    activeTurn: { turnId: "busy", startedAt: at(1) },
  };
  const api = withEvents(
    directory(page([active]), async () => page([record("closed", 0)])),
  );
  const store = createActivityStore(() => api);
  const stop = store.subscribe(["host"], () => {});
  await flush();
  const classifyWith = (compact) =>
    classify({
      ...compact,
      activity: store.read().get("host").get("live"),
    });
  const sleeping = record("closed", 0);
  const done = record("idle", 0);
  assert.equal(classifyWith(sleeping), "running");
  assert.equal(classifyWith(done), "running");
  assert.equal(classifyWith(record("closed", 3)), "closed");
  assert.equal(classifyWith(record("idle", 3)), "finished");
  // A provider child has its own event stream, independent of the age
  // of the last parent snapshot.
  api.child("live", "worker", "running");
  assert.equal(classifyWith(record("idle", 3)), "running");
  assert.equal(classifyWith(record("closed", 3)), "closed");
  api.child("live", "worker", "completed");
  assert.equal(classifyWith(record("idle", 3)), "finished");
  api.upsert(record("idle", 1));
  assert.equal(classifyWith(done), "running");
  api.replay(page([sleeping]));
  assert.equal(classifyWith(done), "running");
  api.upsert(record("running", 4));
  assert.equal(classifyWith(done), "running");
  api.request("live", "question");
  api.request("live", "second");
  assert.equal(classifyWith(sleeping), "input");
  api.replay(page([sleeping]));
  api.answer("live", "question");
  assert.equal(classifyWith(sleeping), "input");
  api.answer("live", "second");
  assert.equal(classifyWith(sleeping), "running");
  api.request("live", "third");
  api.replay(page([], "late"));
  api.answer("live", "third");
  await flush();
  assert.equal(classifyWith(sleeping), "running");
  api.upsert(record("idle", 5));
  assert.equal(classifyWith(active), "finished");
  api.upsert(active);
  assert.equal(classifyWith(done), "finished");
  api.replay(page([active]));
  assert.equal(classifyWith(done), "finished");
  api.upsert(record("initializing", 6));
  assert.equal(classifyWith(done), "running");
  api.upsert(record("closed", 7));
  assert.equal(classifyWith(active), "closed");
  stop();
});

test("回到前台只核对一次，缺席、旧页和查询期间的新事件都不会误改会话", async () => {
  const session = (id, status, second) => ({
    ...agent(id),
    status,
    updatedAt: new Date(1_750_000_000_000 + second * 1000).toISOString(),
  });
  const initial = page([
    session("live", "closed", 1),
    session("untouched", "running", 1),
    session("done", "idle", 2),
    session("question", "running", 1),
    session("removed", "running", 1),
  ]);
  const api = withEvents(directory(initial));
  const store = createActivityStore(() => api);
  const stop = store.subscribe(["a"], () => {});
  await flush();
  const reads = [];
  api.agents.list = (options) => {
    assert.equal(options.subscribe, undefined);
    return new Promise((resolve) => reads.push(resolve));
  };
  store.resume();
  store.resume();
  assert.equal(reads.length, 1);
  api.request("question", "ask");
  api.remove("removed");
  reads.shift()(
    page(
      [
        session("live", "running", 2),
        session("done", "running", 1),
        session("question", "closed", 2),
        session("removed", "running", 2),
      ],
      "next",
    ),
  );
  await flush();
  const status = (id) =>
    classify({ status: "idle", activity: store.read().get("a").get(id) });
  assert.equal(status("live"), "running");
  assert.equal(status("untouched"), "running");
  assert.equal(status("done"), "finished");
  assert.equal(status("question"), "input");
  assert.ok(!store.read().get("a").has("removed"));
  store.resume();
  api.replay(page([session("live", "idle", 3)]));
  reads.shift()(page([session("live", "running", 4)]));
  await flush();
  assert.equal(status("live"), "finished");
  store.resume();
  stop();
  reads.shift()(initial);
  await flush();
  assert.equal(store.read().size, 0);
});

test("首次订阅失败会重新连接，正常重放时取消重试，最后一个视图离开后停止", async (step) => {
  step.mock.timers.enable({ apis: ["setTimeout"] });
  const record = { ...agent("live"), status: "running" };
  const api = directory(page([record]));
  let attempts = 0;
  const list = api.agents.list;
  api.agents.list = async (options) => {
    if (++attempts === 1) throw new Error("connecting");
    return list(options);
  };
  const store = createActivityStore(() => api);
  const stop = store.subscribe(["a"], () => {});
  const second = store.subscribe(["a"], () => {});
  await flush();
  assert.equal(attempts, 1);
  step.mock.timers.tick(2000);
  await flush();
  assert.equal(attempts, 2);
  const state = () =>
    classify({ status: "idle", activity: store.read().get("a").get("live") });
  assert.equal(state(), "running");
  api.fail();
  api.replay(page([{ ...record, status: "idle" }]));
  step.mock.timers.tick(60_000);
  await flush();
  assert.equal(attempts, 2);
  assert.equal(state(), "finished");
  stop();
  api.fail();
  step.mock.timers.tick(2000);
  await flush();
  assert.equal(attempts, 3);
  assert.equal(state(), "running");
  assert.deepEqual(api.cleanup(), [1, 1]);
  api.fail();
  second();
  step.mock.timers.tick(60_000);
  await flush();
  assert.equal(attempts, 3);
  assert.deepEqual(api.cleanup(), [2, 2]);
  assert.equal(store.read().size, 0);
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
