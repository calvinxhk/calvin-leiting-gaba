import { test } from "node:test";
import assert from "node:assert/strict";
import { setImmediate as flush } from "node:timers/promises";
import { build } from "esbuild";
import { UsageReportEntrySchema } from "@getpaseo/protocol/messages";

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
  selectedReports,
  accountLabel,
  quotaAccounts: readAccounts,
  headline,
  remaining,
  depleted,
  balanceHeadline,
  creditPool,
  hasBackupCredits,
  fuelLeft,
  primaryWindows,
  limitingWindow,
  nextAccountReset,
  planLabel,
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

const quotaAccounts = (hosts, scope = "") => readAccounts(hosts, scope, now);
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

test("燃料卡拆开账号，长套餐名只在展示时简化", () => {
  const name = "Codex (studio.preview@example.org)";
  const plan = "self_serve_business_preview_lite";
  assert.deepEqual(accountLabel(name), {
    provider: "Codex",
    account: "studio.preview@example.org",
  });
  assert.deepEqual(accountLabel("Claude"), { provider: "Claude" });
  assert.equal(planLabel(plan), "Business");
  assert.equal(planLabel("self_serve_business"), "Business");
  assert.equal(planLabel("custom_team_beta"), "custom team beta");
  assert.equal(planLabel("pro"), "Pro");
  assert.equal(planLabel("Team 5x"), "Team 5x");
  const source = { providerId: "codex", displayName: name };
  const both = quotaAccounts(
    new Map([
      ["one", host(claude({ ...source, planLabel: plan }))],
      ["two", host(claude({ ...source, planLabel: "self_serve_business" }))],
    ]),
  );
  assert.equal(both.length, 2);
  assert.ok(both.some((a) => a.plan === plan && a.name === name));
});

test("燃料先按主机与提供方筛选，再合并账号，不借用隐藏主机的新读数", () => {
  const shared = (usedPct) =>
    claude({
      windows: [{ ...claude().windows[0], usedPct }],
    });
  const all = new Map([
    [
      "home",
      host(shared(74), claude({ providerId: "Codex", displayName: "Codex" })),
    ],
    ["remote", { ...host(shared(3)), fetchedAt: now + 1000 }],
    ["offline", { ...host(claude()), failed: true }],
  ]);
  const visible = (hosts, providers) =>
    quotaAccounts(selectedReports(all, { hosts, providers }));
  assert.equal(selectedReports(all, { hosts: null, providers: null }), all);
  const first = headline(visible(null, null));
  assert.equal(first.window.used, 3);
  assert.deepEqual(first.account.hosts, ["home", "remote"]);
  const [own] = visible(["home"], ["claude"]);
  assert.equal(own.windows[0].used, 74);
  assert.deepEqual(own.hosts, ["home"]);
  assert.deepEqual(
    visible(null, ["codex"]).map((a) => a.name),
    ["Codex"],
  );
  assert.equal(visible(["home", "remote"], null).length, 2);
  assert.deepEqual(visible(["removed"], null), []);
  assert.deepEqual(visible([], null), []);
  assert.deepEqual(visible(null, []), []);
  assert.deepEqual(visible(["remote"], ["codex"]), []);
  assert.equal(visible(null, null).length, 3);
  assert.equal(all.get("home").providers.length, 2);
});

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
      ["Claude", "Team 5x", ["mini", "linux"], undefined],
      ["Claude", "Max", ["studio"], undefined],
      ["Codex", "", ["studio"], "登录已过期"],
    ],
  );
  const [team, max] = accounts;
  assert.deepEqual(
    team.windows.map(({ name, used, tone }) => [name, used, tone]),
    [
      ["每周", 21, "ok"],
      ["5 小时", 79, "warning"],
      ["每周 · Fable", 21, "ok"],
    ],
  );
  // The popover prioritizes summary periods in ascending order of duration.
  assert.deepEqual(
    primaryWindows(team).map(({ id }) => id),
    ["five_hour", "weekly"],
  );
  assert.equal(limitingWindow(team).id, "five_hour");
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
  assert.equal(paceLine(over, now), "预计 27 分钟后用尽");
  assert.equal(paceLine(paceOf(window(100), now), now), "已用尽");
  assert.equal(paceLine(paceOf(window(40), now), now), "预计有余量");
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
  assert.equal(
    resetLine(window(40, { resetsAt: now - 1 }), now),
    "重置后待更新",
  );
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

test("可用套餐按最紧的主周期剩余量排序，模型专属上限不遮住主账户", () => {
  const period = (usedPct, id = "main", summary = true) => ({
    id,
    label: id,
    usedPct,
    summary,
    resetsAt: new Date(now + hour).toISOString(),
  });
  const plan = (planLabel, ...windows) => claude({ planLabel, windows });
  const reports = new Map([
    [
      "desk",
      host(
        plan("用尽", period(100)),
        plan("10", period(0), period(90, "10")),
        claude({
          planLabel: "余额",
          windows: [],
          balances: [
            {
              id: "calls",
              label: "次数",
              remaining: 7,
              unit: "requests",
              resetsAt: new Date(now + hour * 2).toISOString(),
            },
          ],
        }),
        plan(
          "最宽裕",
          period(19),
          period(40, "week"),
          period(100, "model", false),
        ),
        plan("不足百分之一", period(99.98)),
        plan("接近全量", period(0.1)),
        plan("无读数", period(Number.NaN)),
      ),
    ],
  ]);
  const accounts = quotaAccounts(reports);
  assert.deepEqual(
    accounts.map((a) => a.plan),
    ["接近全量", "最宽裕", "10", "不足百分之一", "余额", "用尽", "无读数"],
  );
  assert.deepEqual(
    accounts.map((a) => remaining(limitingWindow(a)?.used)),
    [">99%", "60%", "10%", "<1%", "—", "0%", "—"],
  );
  assert.equal(planLabel(accounts[2].plan), "套餐 10");
  assert.equal(limitingWindow(accounts[2]).name, "周期 10");
  assert.equal(accounts[4].balances[0].text, "剩余 7 次");
  assert.equal(nextAccountReset(accounts[4]), now + 2 * hour);
  assert.equal(headline(accounts).account.plan, "接近全量");
  assert.equal(depleted(accounts[1]), false);
  assert.equal(depleted(accounts[5]), true);
  assert.equal(headline(accounts.slice(4)), undefined);
});
test("失效、重置时间过期或不合法、上次刷新失败的缓存均不占用额度首位", () => {
  const stale = {
    ...claude().windows[0],
    usedPct: 1,
    resetsAt: new Date(now).toISOString(),
  };
  const partial = claude({
    planLabel: "部分",
    windows: [stale, claude().windows[1]],
  });
  const hosts = new Map([
    ["old", host(claude({ windows: [stale] }))],
    ["bad", host(claude({ windows: [{ ...stale, resetsAt: "invalid" }] }))],
    ["error", host(claude({ status: "error", error: "登录失效" }))],
    ["disabled", host(claude({ status: "unavailable" }))],
    ["failed", { ...host(claude()), failed: true }],
    ["partial", host(partial)],
    ["current", host(claude())],
  ]);
  const accounts = quotaAccounts(hosts);
  assert.deepEqual(
    accounts.slice(0, 2).map((a) => a.hosts[0]),
    ["current", "partial"],
  );
  assert.equal(accounts[1].partial, true);
  assert.equal(accounts[1].windows.length, 1);
  assert.equal(headline(accounts.slice(1)), undefined);
  assert.ok(accounts.slice(2).every((a) => a.problem && !a.windows.length));
  assert.deepEqual(
    quotaAccounts(hosts, "current").map((a) => a.hosts),
    [["current"]],
  );
  assert.equal(quotaAccounts(hosts, "failed")[0].problem, "刷新失败");
  assert.equal(quotaAccounts(hosts, "old")[0].problem, "重置后待更新");
});
test("定时器在额度重置后主动更新，旧请求晚到不能覆盖刷新结果", async (step) => {
  step.mock.timers.enable({ apis: ["Date", "setTimeout"], now });
  const pending = [];
  const store = createQuotaStore(() => ({
    providers: {
      listUsage: () => new Promise((resolve) => pending.push(resolve)),
    },
  }));
  const stop = store.subscribe(["desk"], () => {});
  const finish = async (index, planLabel) => {
    pending[index]({
      providers: [
        claude({
          planLabel,
          windows: [
            {
              id: "d",
              label: "daily",
              summary: true,
              usedPct: 17,
              resetsAt: new Date(now + 3000).toISOString(),
            },
          ],
        }),
      ],
    });
    await flush();
  };
  store.refresh();
  await finish(1, "新");
  await finish(0, "旧");
  step.mock.timers.tick(2900);
  assert.equal(pending.length, 2);
  step.mock.timers.tick(210);
  assert.equal(pending.length, 3);
  assert.equal(headline(readAccounts(store.read())), undefined);
  stop();
  await finish(2, "退出");
  assert.equal(store.read().size, 0);
});

test("Codex 单独保留精确点数，点数为 0 而周额度可读时不显示点数，周额度、个人支出上限、不同主机的点数池互不混算", () => {
  const credits = (remaining) => ({
    id: "credits",
    label: "Credits",
    unit: "credits",
    remaining,
  });
  const cap = {
    id: "individual_limit_credits",
    label: "Spend credits",
    unit: "credits",
    limit: 3000,
    used: 750,
  };
  const codex = (usedPct, ...balances) => ({
    providerId: "codex",
    displayName: "Codex",
    status: "available",
    planLabel: "Pro",
    windows: [{ ...claude().windows[0], usedPct, remainingPct: undefined }],
    balances,
  });
  const accounts = quotaAccounts(
    new Map([
      ["desktop", host(codex(90, cap, credits(38640)))],
      ["notebook", host(codex(90, cap, credits(38640)))],
      ["second", host(codex(90, cap, credits(1942.5)))],
    ]),
  );
  assert.equal(accounts.length, 2);
  assert.deepEqual(accounts[0].hosts, ["desktop", "notebook"]);
  assert.equal(remaining(headline(accounts).window.used), "10%");
  assert.equal(fuelLeft(headline(accounts).window.used), 10);
  assert.deepEqual(
    accounts.map((item) => creditPool(item).value),
    ["38,640 点", "1,942.5 点"],
  );
  assert.equal(accounts[0].balances[0].text, "剩余 2,250 点 / 3,000 点");
  const single = (...balances) =>
    quotaAccounts(new Map([["desk", host(codex(100, ...balances))]]));
  const backup = single(cap, credits(38640));
  assert.equal(headline(backup), undefined);
  assert.equal(hasBackupCredits(backup[0]), true);
  assert.equal(depleted(backup[0]), false);
  assert.equal(balanceHeadline(backup).balance.text, "剩余 38,640 点");
  for (const unknown of [
    single(cap),
    single(credits(0)),
    single({ ...cap, used: 3000 }, credits(38640)),
    single({ ...credits(undefined), used: 5 }),
  ]) {
    assert.equal(depleted(unknown[0]), true);
    assert.equal(balanceHeadline(unknown), undefined);
  }
  const active = quotaAccounts(new Map([["desk", host(codex(0, credits(0)))]]));
  assert.equal(depleted(active[0]), false);
  assert.equal(remaining(headline(active).window.used), "100%");
  // Most plans never buy credits: an empty pool beside a weekly quota is noise.
  assert.equal(creditPool(active[0]), undefined);
  assert.deepEqual(active[0].balances, []);
  const balanceOnly = quotaAccounts(
    new Map([["desk", host({ ...codex(0, credits(0)), windows: [] })]]),
  );
  assert.equal(creditPool(balanceOnly[0]).value, "0 点");
  assert.equal(depleted(balanceOnly[0]), true);
  const explicit = codex(82);
  explicit.windows[0].remainingPct = 10;
  assert.equal(
    remaining(
      headline(quotaAccounts(new Map([["desk", host(explicit)]]))).window.used,
    ),
    "10%",
  );
});

test("登录过期、被拒绝和超时只显示状态，不把主机诊断或操作提示传到页面", () => {
  const problem = (error) =>
    quotaAccounts(
      new Map([["desk", host(claude({ error, status: "unavailable" }))]]),
    )[0].problem;
  assert.equal(
    problem("Login expired 2d ago. Run example to refresh it."),
    "登录已过期",
  );
  assert.equal(
    problem("Login rejected (HTTP 401). Sign in again."),
    "登录被拒绝",
  );
  assert.equal(problem("Usage fetch timed out"), "读取超时");
  assert.equal(problem("Unexpected response. Try again."), "不可用");
});

const report = (id, usedPct, props = {}) =>
  UsageReportEntrySchema.parse({
    id: "codex:" + id,
    sourceId: "codex",
    sourceLabel: "Codex",
    account: { label: "团队" },
    fetchedAt: new Date(now).toISOString(),
    report: {
      status: "available",
      planLabel: "Business",
      windows: [{ ...claude().windows[0], usedPct }],
    },
    ...props,
  });

test("0.23 按报告区分同名同周期的不同席位，同一席位跨主机取最新读数，返回顺序不影响定位", async () => {
  const calls = [];
  const a = report("seat-a.team", 90);
  const b = report("seat-b.team", 14);
  const fresh = report("seat-a.team", 92, {
    fetchedAt: new Date(now + 1000).toISOString(),
  });
  const reports = new Map([
    ["mac", [a, b]],
    ["pc", [b, fresh]],
  ]);
  const store = createQuotaStore((host) => ({
    usage: {
      async list(options) {
        calls.push([host, options]);
        return { reports: reports.get(host) };
      },
    },
    providers: {
      async listUsage() {
        assert.fail("不应调用旧接口");
      },
    },
  }));
  const stop = store.subscribe(["mac", "pc"], () => {});
  try {
    await flush();
    const accounts = quotaAccounts(store.read());
    assert.deepEqual(
      accounts.map((a) => [a.name, a.windows[0].used, a.hosts]),
      [
        ["Codex (团队 · 账号 2)", 14, ["mac", "pc"]],
        ["Codex (团队 · 账号 1)", 92, ["mac", "pc"]],
      ],
    );
    assert.notEqual(accounts[0].key, accounts[1].key);
    assert.equal(calls.length, 2);
    assert.ok(calls.every(([, o]) => !o?.forceRefresh && !o?.agentId));
    reports.set("mac", [b, a]);
    store.refresh();
    await flush();
    assert.equal(calls.length, 4);
    assert.ok(calls.slice(2).every(([, o]) => o.forceRefresh));
    assert.deepEqual(
      quotaAccounts(store.read()).map((a) => [a.key, a.name]),
      accounts.map((a) => [a.key, a.name]),
    );
    // Same reset time on two hosts is not identity.
    reports.set("mac", [a]);
    reports.set("pc", [b]);
    store.refresh();
    await flush();
    assert.deepEqual(
      quotaAccounts(store.read()).map((a) => a.hosts),
      [["pc"], ["mac"]],
    );
  } finally {
    stop();
  }
});

test("0.23 胶囊和弹层共享会话查询，切换账号、读不到或权限被拒绝时不冒用其他账户", async () => {
  const calls = [];
  const pending = [];
  const store = createQuotaStore((hostId) => ({
    usage: {
      list(options) {
        calls.push([hostId, options]);
        const next = Promise.withResolvers();
        pending.push(next);
        return next.promise;
      },
    },
    providers: {
      async listUsage() {
        calls.push("legacy");
        return { providers: [claude()] };
      },
    },
  }));
  const view = (scope) => store.session("mac", "a", "codex", scope);
  const pill = view("old");
  const pop = view("old");
  const stop = pill.subscribe(() => {});
  const close = pop.subscribe(() => {});
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1].agentId, "a");
  const next = view("new");
  const release = next.subscribe(() => {});
  try {
    pending[1].resolve({ reports: [report("new", 93)] });
    pending[0].resolve({ reports: [report("old", 9)] });
    await flush();
    assert.equal(quotaAccounts(pill.read())[0].windows[0].used, 9);
    assert.equal(quotaAccounts(next.read())[0].windows[0].used, 93);
    assert.equal(pop.read(), pill.read());
    assert.equal(store.read().size, 0);
    next.refresh();
    assert.equal(calls[2][1].forceRefresh, true);
    assert.equal(calls[2][1].agentId, "a");
    pending[2].reject(
      Object.assign(Error("forbidden"), { code: "access_denied" }),
    );
    await flush();
    assert.deepEqual(quotaAccounts(next.read()), []);
    assert.equal(next.read().get("mac").blocked, "denied");
    next.refresh();
    pending[3].resolve({ reports: [] });
    await flush();
    assert.deepEqual(quotaAccounts(next.read()), []);
    assert.equal(calls.length, 4);
  } finally {
    stop();
    close();
    release();
  }
  assert.equal(pill.read().size, 0);
  assert.equal(next.read().size, 0);
});

test("0.23 结构化状态区分过期、拒绝、无额度与手动刷新，不显示诊断和旧读数", async () => {
  const problems = [
    {
      status: "unavailable",
      problem: { kind: "expired", expiresAt: new Date(now).toISOString() },
    },
    { status: "unavailable", problem: { kind: "rejected", status: 401 } },
    {
      status: "unavailable",
      problem: { kind: "no_quota", detail: "private detail" },
    },
    { status: "not_fetched" },
    { status: "error", error: "private diagnostics" },
  ];
  const store = createQuotaStore(() => ({
    usage: {
      async list() {
        return {
          reports: problems.map((problem, index) =>
            report("seat-" + index, 0, {
              account: { label: "账号 " + index },
              report: problem,
              lastSuccessful: {
                fetchedAt: new Date(now).toISOString(),
                report: report("old", 0).report,
              },
            }),
          ),
        };
      },
    },
  }));
  const stop = store.subscribe(["host"], () => {});
  try {
    await flush();
    const accounts = quotaAccounts(store.read());
    assert.deepEqual(
      accounts.map((account) => account.problem),
      ["登录已过期", "登录被拒绝", "暂无读数", "需手动刷新", "读取失败"],
    );
    assert.ok(!JSON.stringify(accounts).includes("private"));
    assert.equal(headline(accounts), undefined);
  } finally {
    stop();
  }
});

test("旧版客户端只在提供方套餐唯一时提示读数", async () => {
  const store = createQuotaStore(() => ({
    providers: {
      async listUsage() {
        return {
          providers: [
            claude(),
            claude(),
            { ...claude(), providerId: "codex", displayName: "Codex" },
          ],
        };
      },
    },
  }));
  const first = store.session("host", "a", "Claude");
  const other = store.session("host", "b", "Codex");
  const stop = first.subscribe(() => {});
  const close = other.subscribe(() => {});
  try {
    await flush();
    assert.equal(headline(quotaAccounts(first.read())), undefined);
    assert.equal(
      headline(quotaAccounts(other.read())).account.provider,
      "codex",
    );
  } finally {
    stop();
    close();
  }
});

test("会话变更用量范围时清除上一账号的上下文和费用，即使新账号尚无 token 读数", () => {
  const prior = usageOf(
    {
      totalCostUsd: 23,
      inputTokens: 33,
      contextWindowUsedTokens: 30,
      contextWindowMaxTokens: 100,
    },
    undefined,
    "first",
  );
  const next = usageOf({ outputTokens: 1 }, prior, "second");
  assert.equal(next.scopeKey, "second");
  assert.equal(next.output, 1);
  assert.equal(next.input, undefined);
  assert.equal(next.cost, undefined);
  assert.equal(contextLoad(next), undefined);
  const empty = usageOf(null, next, "second");
  assert.equal(empty.scopeKey, "second");
  assert.equal(empty.output, undefined);
  assert.equal(usageOf(null, empty, "second"), empty);
  assert.equal(usageOf(null, empty), undefined);
});

test("0.23 客户端的旧主机报告保留登录状态，跳过未配置提供方，不与有报告 ID 的账号合并", async () => {
  const legacy = report("legacy", 50, { id: "codex" });
  const inactive = (detail) =>
    report("inactive", 0, {
      id: "claude",
      sourceId: "claude",
      sourceLabel: "Claude",
      account: {},
      report: { status: "unavailable", problem: { kind: "no_quota", detail } },
    });
  const store = createQuotaStore((host) => ({
    usage: {
      async list() {
        return {
          reports:
            host === "new"
              ? [report("seat", 10)]
              : [legacy, inactive(""), inactive("login expired")],
        };
      },
    },
  }));
  const stop = store.subscribe(["new", "old"], () => {});
  try {
    await flush();
    const accounts = quotaAccounts(store.read());
    assert.equal(accounts.length, 3);
    assert.equal(accounts.at(-1).problem, "登录已过期");
    assert.ok(accounts.every((a) => a.hosts.length === 1));
  } finally {
    stop();
  }
});

test("0.23 推迟刷新时不推荐旧的可用快照，提供方别名可区分没有邮箱的账号", async () => {
  const deferred = report("old", 1, {
    account: {},
    providerInstances: [{ id: "codex-work", label: "Codex (工作)" }],
    refreshDeferred: {
      reason: "private diagnostics",
      retryAt: new Date(now + hour).toISOString(),
    },
  });
  const store = createQuotaStore(() => ({
    usage: { list: async () => ({ reports: [deferred] }) },
  }));
  const stop = store.subscribe(["mac"], () => {});
  try {
    await flush();
    const [item] = quotaAccounts(store.read());
    assert.equal(item.name, "Codex (工作)");
    assert.equal(item.problem, "刷新已推迟");
    assert.deepEqual(item.windows, []);
    assert.ok(!JSON.stringify(store.read().get("mac")).includes("private"));
  } finally {
    stop();
  }
});

test("会话读数不受支持时不改查整台主机，也不会每两分钟重复请求", async (step) => {
  step.mock.timers.enable({ apis: ["setTimeout"] });
  let requests = 0;
  const store = createQuotaStore(() => ({
    usage: {
      list: async () => {
        requests++;
        throw Object.assign(Error("old host"), {
          name: "HostFeatureUnsupportedError",
        });
      },
    },
  }));
  const view = store.session("mac", "a", "codex");
  const stop = view.subscribe(() => {});
  try {
    await flush();
    assert.equal(view.read().get("mac").blocked, "unsupported");
    step.mock.timers.tick(300_000);
    assert.equal(requests, 1);
    view.refresh();
    await flush();
    assert.equal(requests, 2);
  } finally {
    stop();
  }
});
