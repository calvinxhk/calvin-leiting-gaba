import { test } from "node:test";
import assert from "node:assert/strict";
import { setImmediate as flush } from "node:timers/promises";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents:
      'export * from "./server/attention"; export * from "./client/alerts"; export * from "./client/activity"; export { serviceKey } from "./shared/services";',
    resolveDir: process.cwd(),
  },
  platform: "node",
  bundle: true,
  format: "esm",
  write: false,
});
const {
  watchAttention,
  installAlerts,
  relayAttention,
  setAlertScope,
  createActivityStore,
  remoteHost,
  displayAlerts,
  serviceKey,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

const instant = { request: 0, child: 0 };
const settle = (ms = 10) => new Promise((done) => setTimeout(done, ms));

function fixture(step, delay = instant) {
  const handlers = new Map(),
    hooks = new Map();
  const notifications = [],
    audio = [],
    taps = [];
  const prefs = { voice: true };
  const hints = [];
  const hide = displayAlerts((message) => hints.push(message));
  const api = {
    status: "sent",
    registerSettings: ({ schema }) => ({
      read: async () => ({ status: "ready", values: schema.parse(prefs) }),
    }),
    handle: ({ name }, fn) => handlers.set(name, fn),
    addHook(name, fn) {
      hooks.set(name, fn);
      return () => hooks.delete(name);
    },
    notifications: {
      send: async (event) => {
        notifications.push(event);
        if (api.status === "failed") throw Error("offline");
        return { status: api.status };
      },
    },
  };
  const stop = watchAttention(api, delay);
  let tap;
  const client = {
    subscribe({ name }, args, receive) {
      const controller = new AbortController();
      handlers.get(name)(args, {
        signal: controller.signal,
        push: async (event) => receive(event),
      });
      return Object.assign(() => controller.abort(), {
        ready: Promise.resolve(),
      });
    },
    rpc: ({ name }, args) => handlers.get(name)(args),
    onNotificationOpen(fn) {
      tap = fn;
      return () => (tap = undefined);
    },
    playAudio: async (clip) => {
      audio.push(clip);
    },
    paseo: { hosts: { list: async () => ({ self: { serverId: "home" } }) } },
  };
  const uninstall = installAlerts(client);
  const release = () => {
    hide();
    uninstall();
  };
  step?.after(() => {
    setAlertScope([]);
    release();
    stop();
  });
  const open = (index) =>
    tap({
      event: notifications[index],
      navigation: { openAgent: (target) => taps.push(target) },
    });
  const agent = {
    id: "session",
    background: false,
    parentAgentId: null,
    title: "private",
  };
  // Paseo waits for the hook to return before showing a request. It remains
  // pending until it is answered, withdrawn or the agent closes.
  const outstanding = new Map();
  const ask = async (id, kind = "question", override = {}) => {
    outstanding.set(id, true);
    await hooks.get("agent.permission.before")(
      {
        agent: { ...agent, ...override },
        request: { id, kind, input: "private" },
      },
      context,
    );
    // Tests with zero delay inspect the emitted notice, not only the hook.
    if (!delay.request && !delay.child) await settle(0);
  };
  const answer = (id, override = {}) => {
    outstanding.delete(id);
    return hooks.get("agent.permission.after")({
      agent: { ...agent, ...override },
      requestId: id,
      resolution: { behavior: "allow" },
    });
  };
  let observer;
  const snapshot = { id: agent.id, status: "idle", pendingPermissions: [] };
  const context = {
    paseo: {
      agents: {
        ref: (id) => ({
          refresh: async () => ({
            agent: {
              ...snapshot,
              id,
              pendingPermissions: [
                ...(snapshot.pendingPermissions ?? []),
                ...[...outstanding.keys()].map((key) => ({ id: key })),
              ],
            },
          }),
        }),
      },
      observeEvents: () => ({
        subscribe(next) {
          observer = next;
          next.snapshot({});
          return () => (observer = undefined);
        },
        release: async () => {},
      }),
    },
  };
  const start = (turnId, override) =>
    hooks.get("agent.turn.before")(
      { agent: { ...agent, ...override }, turnId },
      context,
    );
  const turn = (kind, turnId = "turn", override) =>
    hooks.get("agent.turn.after")(
      { agent: { ...agent, ...override }, turnId, outcome: { kind } },
      context,
    );
  const child = (id, status) =>
    observer.update({
      type: "agent.provider_subagents.update",
      payload: {
        kind: "upsert",
        subagent: { id, parentAgentId: agent.id, status },
      },
    });
  return {
    hints,
    client,
    context,
    snapshot,
    start,
    child,
    notifications,
    audio,
    taps,
    hooks,
    ask,
    answer,
    outstanding,
    turn,
    open,
    prefs,
    api,
    release,
    stop,
  };
}

test("新问题、确认、靠港和失败各发一次通知并播放对应语音，不转发正文，点通知打开会话", async (step) => {
  const f = fixture(step);
  await Promise.all([f.ask("one"), f.ask("one")]);
  await f.ask("two", "tool");
  await f.ask("three", "question", { background: true });
  await Promise.all(["one", "two", "three"].map((id) => f.answer(id)));
  await Promise.all([f.turn("completed"), f.turn("completed")]);
  await f.turn("completed", "background", { background: true });
  await f.turn("canceled");
  await f.turn("failed");
  assert.deepEqual(
    f.notifications.map((n) => n.body),
    [
      "有个问题，等你回答。",
      "有个操作，需要你确认。",
      "有个会话已靠港。",
      "有个任务出错了。",
    ],
  );
  assert.ok(!JSON.stringify(f.notifications).includes("private"));
  assert.deepEqual(f.notifications[0].open, {
    type: "agent",
    agentId: "session",
  });
  assert.equal(f.notifications[2].title, "星港 · 已靠港");
  f.open(2);
  assert.deepEqual(f.taps, [{ agentId: "session" }]);
  assert.equal(new Set(f.audio.map((a) => a.base64)).size, 4);
  for (const { base64, mimeType } of f.audio) {
    assert.equal(mimeType, "audio/mpeg");
    const buffer = Buffer.from(base64, "base64");
    assert.ok(buffer.length > 10000);
    assert.ok(buffer[0] === 0xff || buffer.subarray(0, 3).toString() === "ID3");
  }
  f.release();
  await f.ask("after");
  assert.equal(f.audio.length, 4);
  assert.equal(f.notifications.length, 5);
  f.stop();
  assert.equal(f.hooks.size, 0);
});

test("聚焦时也能听到语音，静音不影响系统通知，限流和重复消息不排队", async () => {
  const f = fixture();
  f.api.status = "suppressed";
  await f.ask("one");
  assert.equal(f.audio.length, 1);
  f.prefs.voice = false;
  await f.ask("two");
  assert.equal(f.audio.length, 1);
  assert.equal(f.notifications.length, 2);
  f.prefs.voice = true;
  f.api.status = "rate_limited";
  await f.ask("three");
  f.api.status = "deduplicated";
  await f.ask("four");
  assert.equal(f.audio.length, 1);
  f.api.status = "failed";
  await f.ask("five");
  assert.equal(f.audio.length, 2);
  f.release();
  f.stop();
});

test("审批钩子立即返回，4 秒内可以直接回答，子会话也不被延时拦住", async (step) => {
  step.mock.timers.enable({ apis: ["setTimeout"] });
  const f = fixture(step, { request: 4000, child: 20000 });
  let visible = 0;
  for (const id of ["parent", "child"]) {
    void f
      .ask(id, "tool", { parentAgentId: id === "child" ? "lead" : null })
      .then(() => visible++);
  }
  await flush();
  assert.equal(visible, 2);
  assert.equal(f.notifications.length, 0);
  await f.answer("parent");
  await f.answer("child");
  step.mock.timers.tick(20000);
  await flush();
  assert.equal(f.notifications.length, 0);
});

test("延迟核对用插件的后台连接，回答或卸载后忽略晚到的结果", async (step) => {
  step.mock.timers.enable({ apis: ["setTimeout"] });
  const f = fixture(step, { request: 4000, child: 20000 });
  const reads = [];
  f.api.paseo = {
    agents: {
      ref(id) {
        return {
          refresh() {
            const read = Promise.withResolvers();
            reads.push({ id, ...read });
            return read.promise;
          },
        };
      },
    },
  };
  for (const id of ["answer", "stop"]) {
    void f.ask(id);
    step.mock.timers.tick(4000);
    await flush();
    assert.equal(reads.length, 1);
    const read = reads.shift();
    assert.equal(read.id, "session");
    if (id === "answer") await f.answer(id);
    else f.stop();
    read.resolve({ agent: { pendingPermissions: [{ id }] } });
    await flush();
  }
  assert.equal(f.notifications.length, 0);
});

test("待应答先等宽限期再核对：期间答掉、撤销或归档不响，子会话等满 20 秒，读不到状态仍提醒", async (step) => {
  step.mock.timers.enable({ apis: ["setTimeout"] });
  const f = fixture(step, { request: 4000, child: 20000 });
  const later = async (ms) => {
    step.mock.timers.tick(ms);
    await flush();
  };
  const answered = f.ask("answered");
  await flush();
  await f.answer("answered");
  await answered;
  const withdrawn = f.ask("withdrawn");
  await flush();
  f.outstanding.delete("withdrawn");
  await later(4000);
  await withdrawn;
  f.snapshot.archivedAt = "2026-12-18";
  const archived = f.ask("archived");
  await later(4000);
  await archived;
  delete f.snapshot.archivedAt;
  assert.equal(f.notifications.length, 0);

  const real = f.ask("real");
  await later(3999);
  assert.equal(f.notifications.length, 0);
  await later(1);
  await real;
  assert.equal(f.notifications.length, 1);

  const lead = { parentAgentId: "lead" };
  const child = f.ask("child", "question", lead);
  await later(4000);
  assert.equal(f.notifications.length, 1);
  await later(16000);
  await child;
  assert.equal(f.notifications.length, 2);
  const handled = f.ask("handled", "question", lead);
  await later(10000);
  await f.answer("handled", lead);
  await later(10000);
  await handled;
  assert.equal(f.notifications.length, 2);

  const ref = f.context.paseo.agents.ref;
  f.context.paseo.agents.ref = () => ({
    refresh: async () => {
      throw Error("offline");
    },
  });
  const offline = f.ask("offline", "tool");
  await later(4000);
  await offline;
  assert.equal(f.notifications.length, 3);
  assert.match(f.notifications[2].body, /确认/);
  f.context.paseo.agents.ref = ref;

  const unloaded = f.ask("unload");
  await flush();
  f.stop();
  await later(4000);
  await unloaded;
  assert.equal(f.notifications.length, 3);
});

test("委派出去的子会话结束不报靠港，出错照报，父会话收尾时靠港", async (step) => {
  const f = fixture(step);
  const worker = { id: "worker", parentAgentId: "session" };
  await f.start("child", worker);
  await f.turn("completed", "child", worker);
  assert.equal(f.notifications.length, 0);
  await f.turn("failed", "child-failed", worker);
  assert.deepEqual(
    f.notifications.map((n) => n.body),
    ["有个任务出错了。"],
  );
  await f.turn("completed", "parent");
  assert.equal(f.notifications.length, 2);
  assert.equal(f.notifications[1].title, "星港 · 已靠港");
  assert.equal(f.notifications[1].data.agentId, "session");
});

test("跨主机只转发目录里见过的可见会话，宽限期内答掉的不转发，子会话多等一会", async () => {
  const f = fixture();
  let live, events;
  const agents = [
    { id: "lead", status: "running", pendingPermissions: [] },
    {
      id: "worker",
      status: "running",
      pendingPermissions: [],
      labels: { "paseo.parent-agent-id": "lead" },
    },
    { id: "helper", status: "running", background: true },
  ];
  const ask = (agentId, request) =>
    events.update({
      type: "agent_permission_request",
      payload: { agentId, request },
    });
  const resolve = (agentId, requestId) =>
    events.update({
      type: "agent_permission_resolved",
      payload: { agentId, requestId },
    });
  const store = createActivityStore(
    () => ({
      agents: {
        list: async () => ({
          subscription: {
            subscribe(next) {
              live = next;
              next.snapshot({
                entries: agents.map((agent) => ({ agent })),
                pageInfo: { nextCursor: null },
              });
              return () => {};
            },
            release: async () => {},
          },
        }),
      },
      observeEvents: () => ({
        subscribe(next) {
          events = next;
          return () => {};
        },
        release: async () => {},
      }),
    }),
    relayAttention,
    undefined,
    { request: 20, child: 80 },
  );
  const release = store.subscribe(["remote"], () => {});
  await flush();
  ask("stranger", { id: "unknown", kind: "question" });
  ask("helper", { id: "hidden", kind: "question" });
  ask("lead", { id: "quick", kind: "question" });
  await settle(5);
  resolve("lead", "quick");
  await settle(40);
  assert.equal(f.notifications.length, 0);
  ask("lead", { id: "real", kind: "question" });
  ask("worker", { id: "sub", kind: "tool" });
  await settle(40);
  assert.equal(f.notifications.length, 1);
  assert.match(f.notifications[0].body, /回答/);
  await settle(80);
  assert.equal(f.notifications.length, 2);
  assert.match(f.notifications[1].body, /确认/);
  release();
  f.release();
  f.stop();
});

test("沿用旧静音，靠港与待应答的通知和语音可独立关闭，聚焦或播放失败时保留文字", async (step) => {
  const f = fixture(step);
  f.prefs.voice = false;
  f.api.status = "suppressed";
  await f.turn("completed", "muted");
  await f.turn("completed", "muted");
  assert.deepEqual(f.hints, ["有个会话已靠港。"]);
  assert.equal(f.audio.length, 0);
  assert.equal(f.notifications.length, 1);
  Object.assign(f.prefs, { dockVoice: true, dockNotify: false });
  await f.turn("completed", "audio-only");
  assert.equal(f.audio.length, 1);
  assert.equal(f.notifications.length, 1);
  assert.equal(f.hints.length, 1);
  await f.ask("question");
  assert.equal(f.audio.length, 1);
  assert.equal(f.notifications.length, 2);
  Object.assign(f.prefs, { voice: true, notify: false, dockVoice: false });
  await f.ask("confirm", "tool");
  await f.answer("question");
  await f.answer("confirm");
  await f.turn("completed", "off");
  assert.equal(f.audio.length, 2);
  assert.equal(f.notifications.length, 2);
  Object.assign(f.prefs, { dockVoice: true, dockNotify: true });
  const other = [];
  const close = displayAlerts((message) => other.push(message));
  step.after(close);
  await f.turn("completed", "focused");
  assert.equal(f.audio.length, 3);
  assert.equal(f.hints.at(-1), "有个会话已靠港。");
  assert.deepEqual(other, []);
  f.client.playAudio = async () => {
    throw Error("blocked");
  };
  await f.turn("completed", "blocked");
  await flush();
  assert.match(f.hints.at(-1), /会话已靠港。语音未播放.*试听/);
  f.release();
  await f.turn("completed", "no-client");
  assert.equal(f.notifications.length, 5);
  assert.deepEqual(other, []);
});

test("提醒跟随主机范围：范围外的主机不转发、不出声也不提示，恢复全部后照常", async (step) => {
  const f = fixture(step);
  f.api.status = "suppressed";
  const send = async (hostId, eventId) => {
    relayAttention(hostId, "a", eventId, "docked");
    await flush();
  };
  const counts = () => [f.notifications.length, f.audio.length, f.hints.length];

  setAlertScope(["lab"]);
  await send("dev", "1");
  assert.deepEqual(counts(), [0, 0, 0]);
  await send("lab", "2");
  assert.deepEqual(counts(), [1, 1, 1]);

  // The installation notifies on its own; this device stays quiet.
  await f.turn("completed", "own");
  await flush();
  assert.deepEqual(counts(), [2, 1, 1]);

  // Another device with a wider scope relays a host hidden on this one.
  await f.client.rpc(
    { name: "attention.remote" },
    { hostId: "dev", agentId: "a", eventId: "3", cue: "docked" },
  );
  await flush();
  assert.deepEqual(counts(), [3, 1, 1]);

  setAlertScope(["home", "dev"]);
  await f.turn("completed", "own-again");
  await flush();
  await send("dev", "4");
  assert.deepEqual(counts(), [5, 3, 3]);

  setAlertScope([]);
  await send("gpu", "5");
  assert.deepEqual(counts(), [6, 4, 4]);
});

test("不同轮次可连续靠港，缺少轮次 ID 时去重，忽略取消、过期轮次、排队和仍需处理的会话", async (step) => {
  const f = fixture(step);
  await f.start("old");
  await f.start("new");
  await f.turn("completed", "old");
  await f.turn("canceled", "new");
  for (const state of [
    { nextTurnPending: true },
    { activeTurn: { turnId: "next" } },
    { archivedAt: "2026-01-01" },
    { background: true },
    { status: "closed" },
    { status: "error" },
    { attentionReason: "error", requiresAttention: true },
    { pendingPermissions: [{ id: "question" }] },
    { attentionReason: "permission" },
  ]) {
    Object.assign(f.snapshot, state);
    await f.turn("completed", JSON.stringify(state));
    for (const key of Object.keys(state)) delete f.snapshot[key];
    f.snapshot.status = "idle";
  }
  assert.equal(f.notifications.length, 0);
  for (const key of ["first", "second", null, null]) {
    await f.start(key);
    await f.turn("completed", key);
    await f.turn("completed", key);
  }
  assert.equal(f.notifications.length, 4);
  assert.equal(f.audio.length, 4);
  assert.equal(new Set(f.notifications.map((n) => n.key)).size, 4);
});

test("最后一个子任务和后台作业收尾后才靠港，后续开工、归档或卸载会撤销未发的提醒", async (step) => {
  step.mock.timers.enable({ apis: ["setTimeout"] });
  const f = fixture(step);
  const later = async (ms) => {
    step.mock.timers.tick(ms);
    await flush();
  };
  await f.start("parent");
  const helper = { id: "helper", parentAgentId: "session", background: true };
  await f.start("child", helper);
  f.child("a", "running");
  f.child("b", "running");
  await f.turn("completed", "parent");
  f.child("a", "completed");
  f.child("b", "failed");
  await later(30000);
  assert.equal(f.notifications.length, 0);
  f.snapshot.waitingOn = 1;
  await f.turn("completed", "child", helper);
  await flush();
  f.snapshot.waitingOn = 0;
  f.snapshot.backgroundWork = { count: 2, runningCount: 1 };
  await later(2000);
  assert.equal(f.notifications.length, 0);
  f.snapshot.backgroundWork.runningCount = 0;
  await later(4000);
  assert.equal(f.notifications.length, 1);
  assert.equal(f.notifications[0].data.agentId, "session");
  f.snapshot.waitingOn = 1;
  await f.turn("completed", "earlier");
  await f.start("later");
  await f.turn("canceled", "later");
  for (const hook of ["agent.archive.after", "agent.close.after"]) {
    await f.turn("completed", hook);
    await f.hooks.get(hook)({ agent: { id: "session" } });
    f.snapshot.waitingOn = 0;
    await later(40000);
    f.snapshot.waitingOn = 1;
  }
  await f.turn("completed", "unload");
  f.stop();
  f.snapshot.waitingOn = 0;
  await later(40000);
  assert.equal(f.audio.length, 1);
});

test("状态读取可以重试，读回旧数据时若已开始下一轮则不播报", async (step) => {
  step.mock.timers.enable({ apis: ["setTimeout"] });
  const f = fixture(step);
  let resolve,
    reads = 0;
  const result = { agent: f.snapshot };
  f.context.paseo.agents.ref = () => ({
    async refresh() {
      reads++;
      if (reads === 1) throw Error("retry");
      if (reads === 2) return result;
      return new Promise((done) => {
        resolve = done;
      });
    },
  });
  await f.turn("completed", "retry");
  assert.equal(f.audio.length, 0);
  step.mock.timers.tick(2000);
  await flush();
  assert.equal(f.audio.length, 1);
  const old = f.turn("completed", "old");
  await f.start("next");
  resolve(result);
  await old;
  assert.equal(f.audio.length, 1);
});

const preview = {
  id: "service",
  kind: "shell",
  startedAt: "2026-01-01T10:00:00Z",
  command: "python3 -m http.server 8080 --directory private",
};
const buildJob = { ...preview, id: "build", command: "npm run build" };
const waitingForPreview = { backgroundWork: { count: 1 }, waitingOn: 1 };

test("本机只剩预览就通知一次，额外等待、明细失败和未识别作业继续阻止靠港", async (step) => {
  step.mock.timers.enable({ apis: ["setTimeout"] });
  const f = fixture(step);
  const ref = f.context.paseo.agents.ref("session");
  let jobs = [preview];
  f.context.paseo.agents.ref = () => ({
    ...ref,
    backgroundWork: {
      async list() {
        if (!jobs) throw Error("offline");
        return jobs;
      },
    },
  });
  const tick = async () => {
    step.mock.timers.tick(30_000);
    await flush();
  };
  Object.assign(f.snapshot, waitingForPreview);
  await f.start("one");
  await f.turn("completed", "one");
  assert.equal(f.notifications.length, 1);
  assert.equal(f.audio.length, 1);
  assert.doesNotMatch(JSON.stringify(f.notifications), /private|http.server/);
  Object.assign(f.snapshot, { backgroundWork: { count: 0 }, waitingOn: 0 });
  await tick();
  assert.equal(f.audio.length, 1);
  await f.start("two");
  Object.assign(f.snapshot, waitingForPreview, { waitingOn: 2 });
  await f.turn("completed", "two");
  assert.equal(f.audio.length, 1);
  f.snapshot.waitingOn = 1;
  for (const list of [null, [], [buildJob], [preview, buildJob]]) {
    jobs = list;
    await tick();
    assert.equal(f.audio.length, 1);
  }
  jobs = [preview];
  await tick();
  assert.equal(f.audio.length, 2);
  jobs = [buildJob];
  await f.start("three");
  await f.turn("completed", "three");
  assert.equal(f.audio.length, 2);
  f.snapshot.metadata = {
    [serviceKey]: { [JSON.stringify([buildJob.id, buildJob.startedAt])]: true },
  };
  await tick();
  assert.equal(f.audio.length, 3);
});

test("读预览明细时若来新一轮、待回答或子任务，不得提前通知", async (step) => {
  const f = fixture(step);
  Object.assign(f.snapshot, waitingForPreview);
  const ref = f.context.paseo.agents.ref("session");
  let finish;
  f.context.paseo.agents.ref = () => ({
    ...ref,
    backgroundWork: {
      list: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    },
  });
  for (const mode of ["new", "question", "child"]) {
    await f.start(mode);
    const end = f.turn("completed", mode);
    await flush();
    if (mode === "new") await f.start("replacement");
    if (mode === "question")
      f.snapshot.pendingPermissions = [{ id: "ask", kind: "question" }];
    if (mode === "child") f.child("still-working", "running");
    finish([preview]);
    await end;
    f.snapshot.pendingPermissions = [];
    assert.equal(f.notifications.length, 0);
  }
  f.child("still-working", "completed");
  await flush();
  finish([preview]);
  await flush();
  assert.equal(f.notifications.length, 1);
});

test("跨主机只转发实时变化，同一会话的第二个问题能响，目录快照、重连与已读更新不响", async () => {
  const f = fixture();
  let live, events;
  const agent = {
    id: "a",
    status: "running",
    pendingPermissions: [{ id: "old", kind: "question" }],
  };
  const snapshot = () =>
    live.snapshot({ entries: [{ agent }], pageInfo: { nextCursor: null } });
  const update = () =>
    live.update({ type: "agent_update", payload: { kind: "upsert", agent } });
  const permission = (request) =>
    events.update({
      type: "agent_permission_request",
      payload: { agentId: "a", request },
    });
  const store = createActivityStore(
    () => ({
      agents: {
        list: async () => ({
          subscription: {
            subscribe(next) {
              live = next;
              snapshot();
              return () => {};
            },
            release: async () => {},
          },
        }),
      },
      observeEvents: () => ({
        subscribe(next) {
          events = next;
          return () => {};
        },
        release: async () => {},
      }),
    }),
    relayAttention,
    undefined,
    instant,
  );
  const release = store.subscribe(["remote"], () => {});
  await flush();
  permission(agent.pendingPermissions[0]);
  update();
  relayAttention("home", "a", "x", "question");
  await flush();
  assert.equal(f.audio.length, 0);
  const first = { id: "new", kind: "tool", name: "request_user_input_async" };
  permission(first);
  agent.pendingPermissions.push(first);
  update();
  const second = { id: "two", kind: "tool" };
  agent.pendingPermissions.push(second);
  update();
  permission(second);
  snapshot();
  update();
  await settle();
  assert.equal(f.notifications.length, 2);
  assert.equal(f.audio.length, 2);
  assert.match(f.notifications[0].body, /回答/);
  assert.match(f.notifications[1].body, /确认/);
  f.open(1);
  assert.deepEqual(f.taps, [{ serverId: "remote", agentId: "a" }]);
  agent.pendingPermissions = [];
  agent.status = "error";
  update();
  update();
  await flush();
  assert.equal(f.audio.length, 3);
  release();
  f.release();
  f.stop();
});

async function followTurns(step, host = "remote", pending = false) {
  const f = fixture(step);
  let directory, events;
  const live = new Set();
  const jobs = new Set();
  const finished = {
    id: "ship",
    status: "idle",
    attentionReason: "finished",
    requiresAttention: true,
  };
  const snapshot = (agent = finished) =>
    directory.snapshot({ entries: [{ agent }], pageInfo: {} });
  const update = (state) =>
    directory.update({
      type: "agent_update",
      payload: { kind: "upsert", agent: { id: "ship", ...state } },
    });
  const client = {
    agents: {
      list: async () => ({
        subscription: {
          subscribe(observer) {
            directory = observer;
            snapshot();
            return () => {};
          },
          release: async () => {},
        },
      }),
      ref: () => ({
        backgroundWork: {
          subscribe(receive) {
            jobs.add(receive);
            return () => jobs.delete(receive);
          },
        },
        timeline: {
          subscribe(listener) {
            live.add(listener);
            return Object.assign(() => live.delete(listener), {
              ready: pending ? new Promise(() => {}) : Promise.resolve(),
            });
          },
        },
      }),
    },
    observeEvents: () => ({
      subscribe(observer) {
        events = observer;
        return () => {};
      },
      release: async () => {},
    }),
  };
  const store = createActivityStore(
    () => client,
    relayAttention,
    remoteHost,
    instant,
  );
  const release = store.subscribe([host], () => {});
  step.after(release);
  await flush();
  return {
    ...f,
    snapshot,
    update,
    live,
    jobs,
    finished,
    disconnect: release,
    async run(turnId, fields) {
      update({ status: "running", activeTurn: { turnId }, ...fields });
      await flush();
    },
    event(type, turnId, extra) {
      for (const next of live)
        next({
          event: {
            type,
            turnId,
            ...extra,
            get item() {
              throw Error("unexpected content read");
            },
          },
        });
    },
    child(status) {
      events.update({
        type: "agent.provider_subagents.update",
        payload: {
          kind: "upsert",
          subagent: { parentAgentId: "ship", id: "child", status },
        },
      });
    },
    remove: () =>
      directory.update({
        type: "agent_update",
        payload: { kind: "remove", agentId: "ship" },
      }),
  };
}

test("远端等明细和最后一个子任务再靠港，预览停止、重连和旧订阅回调都不重播", async (step) => {
  const f = await followTurns(step);
  const idle = { ...f.finished, ...waitingForPreview };
  await f.run("one");
  f.event("turn_completed", "one");
  f.update(idle);
  await flush();
  assert.equal(f.audio.length, 0);
  const [receive] = f.jobs;
  receive([buildJob]);
  f.child("running");
  receive([preview]);
  await flush();
  assert.equal(f.audio.length, 0);
  f.child("completed");
  await flush();
  assert.equal(f.audio.length, 1);
  f.update(f.finished);
  assert.equal(f.jobs.size, 0);
  await f.run("two");
  f.update(idle);
  await flush();
  receive([preview]);
  f.event("turn_completed", "two");
  await flush();
  assert.equal(f.audio.length, 1);
  const [next] = f.jobs;
  next([preview]);
  await flush();
  assert.equal(f.audio.length, 2);
  f.snapshot(idle);
  await flush();
  for (const deliver of f.jobs) deliver([preview]);
  await flush();
  assert.equal(f.audio.length, 2);
  assert.equal(f.notifications.length, 2);
});

test("跨主机兼容先收到完成或先空闲，等子任务清空，仅转发一次并能打开正确主机", async (step) => {
  const f = await followTurns(step);
  assert.equal(f.audio.length, 0);
  const first = {
    status: "running",
    id: "ship",
    activeTurn: { turnId: "one" },
  };
  f.snapshot(first);
  await flush();
  assert.equal(f.live.size, 1);
  f.event("timeline", "one");
  f.event("turn_completed", "stale");
  assert.equal(f.live.size, 1);
  f.event("turn_completed", "one");
  assert.equal(f.live.size, 0);
  f.update({ ...f.finished, waitingOn: 1 });
  await flush();
  assert.equal(f.audio.length, 0);
  f.update(f.finished);
  f.update(f.finished);
  await flush();
  assert.equal(f.audio.length, 1);
  f.open(0);
  assert.deepEqual(f.taps, [{ serverId: "remote", agentId: "ship" }]);
  await f.run("two");
  f.child("running");
  f.update({ status: "idle" });
  f.event("turn_completed", "two");
  await flush();
  assert.equal(f.audio.length, 1);
  f.child("completed");
  f.child("completed");
  await flush();
  assert.equal(f.audio.length, 2);
  assert.equal(f.notifications[1].title, "星港 · 已靠港");
});

test("跨主机不因空闲、取消、失败、排队、重连、移除或过期回调误报靠港", async (step) => {
  step.mock.timers.enable({ apis: ["setTimeout"] });
  const f = await followTurns(step);
  for (const [type, fields] of [
    ["turn_canceled"],
    ["turn_failed"],
    ["turn_completed", { nextTurnPending: true }],
    ["subscription_restored"],
    ["replacement"],
  ]) {
    await f.run(type);
    f.update(f.finished);
    f.event(type, type, fields);
    assert.equal(f.live.size, 0);
  }
  await f.run("idle");
  f.update(f.finished);
  step.mock.timers.tick(5000);
  assert.equal(f.live.size, 0);
  await f.run("reconnected");
  const [old] = f.live;
  f.snapshot();
  old({ event: { type: "turn_completed", turnId: "reconnected" } });
  await f.run("removed");
  f.remove();
  assert.equal(f.live.size, 0);
  await f.run("background", { background: true });
  assert.equal(f.live.size, 0);
  await f.run("delegated", { labels: { "paseo.parent-agent-id": "lead" } });
  assert.equal(f.live.size, 0);
  await f.run("gone");
  f.disconnect();
  step.mock.timers.tick(5000);
  await flush();
  assert.equal(f.live.size, 0);
  assert.deepEqual(f.notifications, []);
});

test("订阅就绪前的远端极短轮次需先结束活动轮次再有靠港标记，取消有优先权", async (step) => {
  step.mock.timers.enable({ apis: ["setTimeout"] });
  const f = await followTurns(step, "remote", true);
  const later = async () => {
    step.mock.timers.tick(5000);
    await flush();
  };
  await f.run("canceled");
  f.update(f.finished);
  await later();
  await f.run("early");
  f.update({ status: "running" });
  f.update(f.finished);
  f.event("turn_canceled", "early");
  await later();
  await f.run("idle");
  f.update({ status: "running" });
  f.update({ status: "idle" });
  await later();
  assert.equal(f.audio.length, 0);
  await f.run("done");
  f.update({ status: "running" });
  f.update(f.finished);
  await later();
  assert.equal(f.audio.length, 1);
  assert.equal(f.live.size, 0);
});

test("安装主机由服务端监听，不重复订阅本机时间线", async (step) => {
  const f = await followTurns(step, "home");
  await f.run("home");
  assert.equal(f.live.size, 0);
  f.update(f.finished);
  await flush();
  assert.deepEqual(f.notifications, []);
});

test("语音订阅启动失败后自动恢复，卸载后不再重试或播放过期消息", async (step) => {
  step.mock.timers.enable({ apis: ["setTimeout"] });
  const listeners = [];
  const heard = [];
  const stop = installAlerts({
    subscribe(_contract, _args, next, { onClosed }) {
      listeners.push({ next, onClosed });
      return Object.assign(() => onClosed({}), {
        ready:
          listeners.length === 1
            ? Promise.reject(Error("booting"))
            : Promise.resolve(),
      });
    },
    onNotificationOpen: () => () => {},
    playAudio: async (clip) => heard.push(clip),
  });
  await flush();
  step.mock.timers.tick(2000);
  assert.equal(listeners.length, 2);
  await flush();
  listeners[0].next({ cue: "error" });
  listeners[1].next({ cue: "confirm" });
  assert.equal(heard.length, 1);
  listeners[1].onClosed({});
  step.mock.timers.tick(2000);
  assert.equal(listeners.length, 3);
  stop();
  step.mock.timers.tick(32000);
  listeners[2].next({ cue: "question" });
  assert.equal(heard.length, 1);
  assert.equal(listeners.length, 3);
});

test("0.23 明确拒绝语音订阅时停止重连，不处理已撤权连接的晚到消息", async (step) => {
  step.mock.timers.enable({ apis: ["setTimeout"] });
  for (const when of ["opening", "closed", "throw"]) {
    const denied = Object.assign(Error("permission"), {
      code: "access_denied",
    });
    let attempts = 0;
    let audio = 0;
    let close, send;
    const stop = installAlerts({
      subscribe(_contract, _args, next, { onClosed }) {
        attempts++;
        close = onClosed;
        send = next;
        if (when === "throw") throw denied;
        return Object.assign(() => {}, {
          ready:
            when === "opening" ? Promise.reject(denied) : Promise.resolve(),
        });
      },
      onNotificationOpen: () => () => {},
      playAudio: async () => {
        audio++;
      },
    });
    try {
      await flush();
      if (when === "closed") close({ error: denied });
      await send({ cue: "question" });
      step.mock.timers.tick(60000);
      assert.equal(attempts, 1);
      assert.equal(audio, 0);
    } finally {
      stop();
    }
  }
});
