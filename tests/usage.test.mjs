import { test } from "node:test";
import assert from "node:assert/strict";
import { setImmediate as flush } from "node:timers/promises";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents:
      'export * from "./client/usage"; export * from "./client/activity";',
    resolveDir: process.cwd(),
  },
  platform: "node",
  bundle: true,
  format: "esm",
  write: false,
});
const {
  usageOf,
  contextLoad,
  promptTokens,
  fleetUsage,
  quotaAccounts,
  ringWindows,
  pressing,
  paceOf,
  paceLine,
  resetLine,
  compact,
  money,
  span,
  createQuotaStore,
  createActivityStore,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

const hour = 3600_000;
const now = Date.parse("2026-12-15T04:00:00Z");

test("流式回复只报上下文时保留上一轮的 token，读数不到一个百分点不换对象", () => {
  assert.equal(usageOf(undefined), undefined);
  assert.equal(usageOf({}), undefined);
  const turn = usageOf({
    inputTokens: 38,
    cachedInputTokens: 3_000_000,
    outputTokens: 10_000,
    totalCostUsd: 37.37,
    contextWindowUsedTokens: 100_000,
    contextWindowMaxTokens: 200_000,
  });
  assert.equal(contextLoad(turn), 0.5);
  // The next reply starts streaming and reports its context alone.
  const same = usageOf(
    { contextWindowUsedTokens: 100_900, contextWindowMaxTokens: 200_000 },
    turn,
  );
  assert.equal(same, turn);
  const moved = usageOf(
    { contextWindowUsedTokens: 124_000, contextWindowMaxTokens: 200_000 },
    turn,
  );
  assert.notEqual(moved, turn);
  assert.deepEqual(
    [moved.input, moved.cached, moved.output, moved.cost],
    [38, 3_000_000, 10_000, 37.37],
  );
  assert.equal(contextLoad(moved), 0.62);
  // Bad numbers from a host are dropped, never drawn.
  assert.equal(usageOf({ inputTokens: NaN, outputTokens: -4 }), undefined);
  assert.equal(contextLoad({ contextUsed: 500, contextMax: 200 }), 1);
  assert.equal(contextLoad({ contextUsed: 5 }), undefined);
});

test("Claude 的缓存读取与输入分开计，Codex 的缓存算在输入里", () => {
  const claude = { input: 38, cached: 3_000_000 };
  const codex = { input: 135_753, cached: 134_943 };
  assert.equal(promptTokens(claude, "claude"), 3_000_038);
  assert.equal(promptTokens(codex, "codex"), 135_753);
  // A cold Claude cache is still counted apart.
  assert.equal(promptTokens({ input: 900, cached: 100 }, "Claude"), 1000);
  assert.equal(promptTokens({ input: 900, cached: 100 }, "pi"), 900);
  assert.equal(promptTokens({ input: 100, cached: 900 }, "pi"), 1000);
});

test("会话用量按当前列表汇总，上下文从满到空排列", () => {
  const fleet = fleetUsage([
    {
      key: "a",
      name: "导出进度",
      provider: "claude",
      usage: {
        input: 100,
        cached: 900,
        output: 50,
        cost: 1.5,
        contextUsed: 170_000,
        contextMax: 200_000,
      },
    },
    {
      key: "b",
      name: "批量导入",
      provider: "codex",
      usage: { input: 1000, cached: 600, output: 20, cost: 0 },
    },
    {
      key: "c",
      name: "数据同步",
      provider: "claude",
      usage: { contextUsed: 60_000, contextMax: 200_000 },
    },
    { key: "d", name: "空会话", provider: "claude", usage: undefined },
  ]);
  assert.equal(fleet.prompt, 2000);
  assert.equal(fleet.cached, 1500);
  assert.equal(fleet.output, 70);
  assert.equal(fleet.hit, 0.75);
  assert.equal(fleet.metered, 2);
  assert.deepEqual([fleet.cost, fleet.priced], [1.5, 1]);
  assert.deepEqual(
    fleet.loads.map(({ key, load }) => [key, load]),
    [
      ["a", 0.85],
      ["c", 0.3],
    ],
  );
  assert.equal(fleet.crowded, 1);
  assert.equal(fleetUsage([]).hit, undefined);
});

const claude = (overrides = {}) => ({
  providerId: "claude",
  displayName: "Claude",
  status: "available",
  planLabel: "Team 5x",
  windows: [
    {
      id: "weekly",
      label: "Weekly",
      summary: true,
      usedPct: 21,
      resetsAt: "2026-12-18T08:00:00Z",
      durationSeconds: 604800,
      tone: "ok",
    },
    {
      id: "five_hour",
      label: "Session",
      summary: true,
      usedPct: 79,
      resetsAt: "2026-12-15T05:00:00Z",
      durationSeconds: 18000,
      tone: "warning",
    },
    {
      id: "weekly_model_fable",
      label: "Weekly · Fable",
      remainingPct: 79,
      resetsAt: "2026-12-18T08:00:00Z",
      durationSeconds: 604800,
    },
  ],
  ...overrides,
});
const host = (...providers) => ({ providers, failed: false, fetchedAt: now });

test("额度窗口按时长命名，同一账号在多台主机只出现一次", () => {
  const accounts = quotaAccounts(
    new Map([
      ["mini", host(claude())],
      [
        "linux",
        host(claude(), {
          providerId: "codex",
          displayName: "Codex",
          status: "unavailable",
          planLabel: null,
          windows: [],
        }),
      ],
      [
        "studio",
        host(
          claude({
            planLabel: "Max",
            windows: [
              {
                id: "five_hour",
                label: "Session",
                usedPct: 140,
                durationSeconds: 18000,
              },
            ],
          }),
          {
            providerId: "codex",
            displayName: "Codex",
            status: "error",
            planLabel: null,
            windows: [],
            error: "登录已过期",
          },
        ),
      ],
    ]),
  );
  assert.deepEqual(
    accounts.map(({ name, plan, hosts, problem }) => [
      name,
      plan,
      hosts,
      problem,
    ]),
    [
      ["Claude", "Max", ["studio"], undefined],
      ["Claude", "Team 5x", ["mini", "linux"], undefined],
      ["Codex", "", ["studio"], "登录已过期"],
    ],
  );
  const [max, team] = accounts;
  assert.deepEqual(
    team.windows.map(({ name, used, tone }) => [name, used, tone]),
    [
      ["每周", 21, "ok"],
      ["5 小时", 79, "warning"],
      ["每周 · Fable", 21, "ok"],
    ],
  );
  // Rings run from the window that resets soonest to the longest.
  assert.deepEqual(
    ringWindows(team).map(({ id }) => id),
    ["five_hour", "weekly"],
  );
  assert.equal(pressing(team.windows).id, "five_hour");
  assert.deepEqual([max.windows[0].used, max.windows[0].tone], [100, "danger"]);

  // Two hosts read the same account a minute apart: one plate, the fresher
  // reading, and a key that stays put when the number moves.
  const later = (usedPct, at, resetsAt = "2026-12-15T05:00:00Z") => ({
    providers: [
      claude({
        fetchedAt: at,
        windows: [
          {
            id: "five_hour",
            label: "Session",
            usedPct,
            resetsAt,
            durationSeconds: 18000,
          },
        ],
      }),
    ],
    failed: false,
  });
  const drifting = quotaAccounts(
    new Map([
      ["mini", later(79, "2026-12-15T03:58:00Z")],
      ["linux", later(81, "2026-12-15T03:59:30Z", "2026-12-15T05:00:20Z")],
    ]),
  );
  assert.deepEqual(
    drifting.map(({ hosts, windows }) => [hosts, windows[0].used]),
    [[["mini", "linux"], 81]],
  );
  const moved = quotaAccounts(
    new Map([
      ["linux", later(84, "2026-12-15T04:01:30Z")],
      ["mini", later(83, "2026-12-15T04:00:00Z")],
    ]),
  );
  assert.equal(moved[0].key, drifting[0].key);
  assert.equal(moved[0].windows[0].used, 84);
  // Another account on the same plan resets at another time.
  const apart = quotaAccounts(
    new Map([
      ["mini", later(79, "2026-12-15T03:58:00Z")],
      ["linux", later(79, "2026-12-15T03:58:00Z", "2026-12-15T06:30:00Z")],
    ]),
  );
  assert.deepEqual(
    apart.map(({ hosts }) => hosts),
    [["linux"], ["mini"]],
  );
  assert.notEqual(apart[0].key, apart[1].key);
  // Without a reset time to go by, the figures have to agree.
  const idle = (usedPct) => ({
    providers: [
      claude({ windows: [{ id: "five_hour", label: "Session", usedPct }] }),
    ],
    failed: false,
  });
  assert.equal(
    quotaAccounts(
      new Map([
        ["mini", idle(0)],
        ["linux", idle(0)],
      ]),
    ).length,
    1,
  );
  assert.equal(
    quotaAccounts(
      new Map([
        ["mini", idle(0)],
        ["linux", idle(12)],
      ]),
    ).length,
    2,
  );
  assert.deepEqual(
    quotaAccounts(
      new Map([
        ["mini", host(claude())],
        ["studio", host(claude({ planLabel: "Max" }))],
      ]),
      "studio",
    ).map(({ plan }) => plan),
    ["Max"],
  );
});

test("用量快于时间就会在重置前用完，并给出还能撑多久", () => {
  const window = (used, extra = {}) => ({
    id: "five_hour",
    name: "5 小时",
    used,
    resetsAt: now + hour,
    duration: 5 * hour,
    tone: "ok",
    summary: true,
    ...extra,
  });
  // Four of five hours have passed.
  assert.equal(paceOf(window(40), now).elapsed, 0.8);
  assert.equal(paceOf(window(40), now).verdict, "spare");
  assert.equal(paceOf(window(72), now).verdict, "tight");
  const over = paceOf(window(90), now);
  assert.equal(over.verdict, "over");
  // 90% in four hours is 100% after four hours and 27 minutes.
  assert.equal(Math.round((over.runsOutAt - now) / 60000), 27);
  assert.equal(paceLine(over, now), "照此速度 27 分钟后用完");
  assert.equal(paceLine(paceOf(window(100), now), now), "额度已用完");
  assert.equal(paceLine(paceOf(window(40), now), now), "可撑到重置");
  // The host's own forecast wins. A fresh window is not judged.
  assert.equal(
    paceOf(window(10, { runsOutAt: now + 600_000 }), now).runsOutAt,
    now + 600_000,
  );
  assert.equal(
    paceOf(window(3, { resetsAt: now + 4.9 * hour }), now).verdict,
    "unknown",
  );
  assert.equal(paceOf(window(undefined), now).verdict, "unknown");
  assert.equal(resetLine(window(40), now), "1 小时后重置");
  assert.equal(resetLine(window(40, { resetsAt: now - 1 }), now), "即将重置");
  assert.equal(resetLine(window(40, { resetsAt: undefined }), now), "");
});

test("数量、金额和时长压成一眼能读的写法", () => {
  assert.deepEqual(
    [0, 999, 1234, 99_940, 135_753, 999_949, 3_323_087, 2.5e9].map(compact),
    ["0", "999", "1.2k", "99.9k", "136k", "1000k", "3.3M", "2.5B"],
  );
  assert.deepEqual([0, 0.004, 0.5, 37.374, 1234.5].map(money), [
    "$0.00",
    "<$0.01",
    "$0.50",
    "$37.37",
    "$1235",
  ]);
  assert.deepEqual(
    [20_000, 14 * 60_000, 134 * 60_000, 3 * hour, 77 * hour, 48 * hour].map(
      span,
    ),
    ["1 分钟", "14 分钟", "2 小时 14 分", "3 小时", "3 天 5 小时", "2 天"],
  );
  assert.equal(span(0), "不到 1 分钟");
});

test("额度按主机各取一次并定时刷新，读取失败时保留上一次的结果", async (step) => {
  step.mock.timers.enable({ apis: ["setTimeout"] });
  const calls = [];
  let fail = false;
  const store = createQuotaStore((hostId) => ({
    providers: {
      async listUsage() {
        calls.push(hostId);
        if (fail) throw new Error("offline");
        return {
          fetchedAt: "2026-12-15T04:00:00Z",
          providers: [claude({ planLabel: hostId + calls.length })],
        };
      },
    },
  }));
  let notified = 0;
  const first = store.subscribe(["mini", "linux"], () => notified++);
  const second = store.subscribe(["mini"], () => {});
  await flush();
  assert.deepEqual(calls, ["mini", "linux"]);
  assert.equal(notified, 2);
  assert.equal(store.read().get("mini").providers[0].planLabel, "mini1");
  step.mock.timers.tick(120_000);
  await flush();
  assert.equal(calls.length, 4);
  fail = true;
  store.refresh();
  await flush();
  assert.equal(calls.length, 6);
  const kept = store.read().get("mini");
  assert.equal(kept.failed, true);
  assert.equal(kept.providers[0].planLabel, "mini3");
  // The last consumer of a host stops its timer and forgets its report.
  first();
  assert.equal(store.read().has("linux"), false);
  assert.equal(store.read().has("mini"), true);
  second();
  assert.equal(store.read().size, 0);
  step.mock.timers.tick(600_000);
  await flush();
  assert.equal(calls.length, 6);
});

test("用量读数单独发布，不惊动会话状态", async () => {
  let observer;
  const entry = (id, lastUsage) => ({
    agent: { id, pendingPermissions: [], lastUsage },
  });
  const turn = {
    inputTokens: 10,
    outputTokens: 20,
    contextWindowUsedTokens: 50_000,
    contextWindowMaxTokens: 200_000,
  };
  const store = createActivityStore(() => ({
    agents: {
      async list() {
        return {
          subscription: {
            subscribe(next) {
              observer = next;
              next.snapshot({
                entries: [entry("a", turn), entry("b")],
                pageInfo: { nextCursor: null },
              });
              return () => {};
            },
            async release() {},
          },
        };
      },
    },
  }));
  let notified = 0;
  const stop = store.subscribe(["mini"], () => notified++);
  await flush();
  const states = store.read();
  const readings = store.readUsage().get("mini");
  assert.deepEqual([...readings.keys()], ["a"]);
  const before = notified;
  const update = (agent) =>
    observer.update({
      type: "agent_update",
      payload: { kind: "upsert", agent },
    });
  // A streaming reply moves the context and nothing else.
  update({
    id: "a",
    pendingPermissions: [],
    lastUsage: {
      contextWindowUsedTokens: 90_000,
      contextWindowMaxTokens: 200_000,
    },
  });
  assert.equal(store.read(), states);
  assert.equal(notified, before + 1);
  const moved = store.readUsage().get("mini").get("a");
  assert.deepEqual(
    [moved.input, moved.output, moved.contextUsed],
    [10, 20, 90_000],
  );
  // A change smaller than one percent is not published at all.
  update({
    id: "a",
    pendingPermissions: [],
    lastUsage: {
      contextWindowUsedTokens: 90_400,
      contextWindowMaxTokens: 200_000,
    },
  });
  assert.equal(notified, before + 1);
  observer.update({
    type: "agent_update",
    payload: { kind: "remove", agentId: "a" },
  });
  assert.equal(store.readUsage().get("mini").size, 0);
  // A reconnect keeps what streaming sessions cannot report again.
  update({ id: "b", pendingPermissions: [], lastUsage: turn });
  observer.snapshot({
    entries: [
      entry("b", {
        contextWindowUsedTokens: 60_000,
        contextWindowMaxTokens: 200_000,
      }),
    ],
    pageInfo: { nextCursor: null },
  });
  await flush();
  const kept = store.readUsage().get("mini").get("b");
  assert.deepEqual([kept.input, kept.contextUsed], [10, 60_000]);
  stop();
  assert.equal(store.readUsage().size, 0);
});
