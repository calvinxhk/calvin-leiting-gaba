import { test } from "node:test";
import assert from "node:assert/strict";
import { setImmediate as flush } from "node:timers/promises";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents:
      'export * from "./server/attention"; export * from "./client/alerts"; export * from "./client/activity";',
    resolveDir: process.cwd(),
  },
  platform: "node",
  bundle: true,
  format: "esm",
  write: false,
});
const { watchAttention, installAlerts, relayAttention, createActivityStore } =
  await import(
    "data:text/javascript;base64," +
      Buffer.from(outputFiles[0].text).toString("base64")
  );

function fixture() {
  const handlers = new Map(),
    hooks = new Map();
  const notifications = [],
    audio = [],
    taps = [];
  const prefs = { voice: true };
  const api = {
    status: "sent",
    registerSettings: () => ({
      read: async () => ({ status: "ready", values: prefs }),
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
  const stop = watchAttention(api);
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
  const release = installAlerts(client);
  const open = (index) =>
    tap({
      event: notifications[index],
      navigation: { openAgent: (target) => taps.push(target) },
    });
  const agent = { id: "session", background: false, title: "private" };
  const ask = (id, kind = "question", override = {}) =>
    hooks.get("agent.permission.before")({
      agent: { ...agent, ...override },
      request: { id, kind, input: "private" },
    });
  const turn = (kind) =>
    hooks.get("agent.turn.after")({ agent, turnId: "turn", outcome: { kind } });
  return {
    notifications,
    audio,
    taps,
    hooks,
    ask,
    turn,
    open,
    prefs,
    api,
    release,
    stop,
  };
}

test("新问题、确认和失败各发一次通知并播放对应语音，不转发正文，点通知打开会话", async () => {
  const f = fixture();
  await Promise.all([f.ask("one"), f.ask("one")]);
  await f.ask("two", "tool");
  await f.ask("three", "question", { background: true });
  await f.turn("completed");
  await f.turn("canceled");
  await f.turn("failed");
  assert.deepEqual(
    f.notifications.map((n) => n.body),
    ["有个问题，等你回答。", "有个操作，需要你确认。", "有个任务出错了。"],
  );
  assert.ok(!JSON.stringify(f.notifications).includes("private"));
  assert.deepEqual(f.notifications[0].open, {
    type: "agent",
    agentId: "session",
  });
  f.open(0);
  assert.deepEqual(f.taps, [{ agentId: "session" }]);
  assert.equal(new Set(f.audio.map((a) => a.base64)).size, 3);
  for (const { base64, mimeType } of f.audio) {
    assert.equal(mimeType, "audio/mpeg");
    const buffer = Buffer.from(base64, "base64");
    assert.ok(buffer.length > 10000);
    assert.ok(buffer[0] === 0xff || buffer.subarray(0, 3).toString() === "ID3");
  }
  f.release();
  await f.ask("after");
  assert.equal(f.audio.length, 3);
  assert.equal(f.notifications.length, 4);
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
  await flush();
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
