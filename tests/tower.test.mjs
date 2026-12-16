import { test } from "node:test";
import assert from "node:assert/strict";
import { build as bundle } from "esbuild";

const { outputFiles } = await bundle({
  stdin: {
    contents: `
    export * from "./client/foresight";
    export { ages, lastActive } from "./client/signals";
    export { build, schema, visibleRoot, stageCounts } from "./client/model";
    `,
    resolveDir: process.cwd(),
  },
  platform: "node",
  bundle: true,
  format: "esm",
  write: false,
});
const {
  foresight,
  briefLine,
  nextReset,
  projectPulse,
  pulseLine,
  quotaForecast,
  fleetItems,
  skew,
  ages,
  lastActive,
  build,
  schema,
  visibleRoot,
  stageCounts,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

const now = Date.parse("2026-12-15T02:00:00Z");
const minute = 60_000,
  hour = 3_600_000,
  day = 86_400_000;

test("按最后活跃时间分段，时钟偏差、缺失值与四个区间互斥", () => {
  for (const [delta, index] of [
    [-300001, 4],
    [-300000, 0],
    [0, 0],
    [hour - 1, 0],
    [hour, 1],
    [6 * hour - 1, 1],
    [6 * hour, 2],
    [24 * hour - 1, 2],
    [24 * hour, 3],
  ])
    assert.equal(lastActive(now - delta, now), ages[index]);
  for (const invalid of [0, -1, NaN, Infinity])
    assert.equal(lastActive(invalid, now), ages[4]);
});

const hosts = [
  { serverId: "a", label: "构建机", status: "online" },
  { serverId: "b", label: "工作站", status: "online" },
  { serverId: "x", label: "归档机", status: "offline" },
];
const ref = (hostId, id) => ({ hostId, id, key: hostId + ":" + id });
const folders = [
  ["a", "网站"],
  ["b", "网站"],
  ["a", "工具"],
  ["b", "工具"],
].map(([hostId, project], index) => ({
  ref: ref(hostId, "folder" + index),
  projectDisplayName: project,
  directory: "/repo/" + index,
  labels: [],
  name: "folder",
  lastPromptAt: null,
}));
// [folder, minutes since the last activity, status, attention, provider, extra]
const plan = [
  [0, 5, "running", null, "Codex"],
  [0, 120, "running", null, "Codex"],
  // Only a shell the agent left running keeps this one busy.
  [1, 90, "idle", null, "Claude", { backgroundWork: { count: 1 } }],
  [1, 30, "error", "error", "Claude"],
  [1, 10, "error", "error", "Claude"],
  [
    2,
    300,
    "running",
    null,
    "Codex",
    { activity: { request: "question", working: true, hasPrompt: true } },
  ],
  [2, 20, "idle", "permission", "Codex"],
  [3, 9 * 24 * 60, "idle", "finished", "Claude"],
  [3, 8 * 24 * 60, "closed", null, "Codex"],
  [0, 15, "idle", "finished", "Claude"],
];
function fleet(sessions = plan, machines = hosts) {
  const agents = sessions.map(
    ([index, minutes, status, attentionReason, provider, extra], order) => ({
      workspace: folders[index].ref,
      ref: ref(folders[index].ref.hostId, "agent-" + order),
      title: "任务" + order,
      provider,
      status,
      attentionReason,
      requiresAttention: !!attentionReason,
      createdAt: new Date(now - 10 * day).toISOString(),
      lastActivityAt: new Date(now - minutes * minute).toISOString(),
      ...extra,
    }),
  );
  const config = schema.parse({});
  return visibleRoot(build(machines, folders, agents, config), config);
}
const context = (entries) => {
  const usage = new Map();
  for (const [order, load] of entries) {
    const hostId = folders[plan[order][0]].ref.hostId;
    if (!usage.has(hostId)) usage.set(hostId, new Map());
    usage
      .get(hostId)
      .set("agent-" + order, { contextUsed: load * 1000, contextMax: 1000 });
  }
  return usage;
};
const window = (used, extra = {}) => ({
  id: "five_hour",
  name: "5 小时",
  used,
  resetsAt: now + 2 * hour,
  duration: 5 * hour,
  tone: used >= 90 ? "danger" : used >= 70 ? "warning" : "ok",
  summary: true,
  ...extra,
});
const account = (key, name, plan, hosts, windows, problem) => ({
  key,
  provider: name.toLowerCase(),
  name,
  plan,
  windows,
  balances: [],
  hosts,
  problem,
});
const accounts = [
  // Three of five hours gone and 96% spent: empty in seven and a half minutes.
  account("max", "Claude", "Max", ["b"], [window(96)]),
  account(
    "pro",
    "Codex",
    "Pro",
    ["a", "b"],
    [
      window(40, {
        id: "weekly",
        name: "每周",
        resetsAt: now + 3 * day,
        duration: 7 * day,
      }),
    ],
  ),
  account("team", "Claude", "Team", ["x"], [window(100)]),
  account("gemini", "Gemini", "", ["a"], [], "登录已过期，请重新登录"),
];

test("每类问题只给一条，按紧急程度和发生时间排序，并指出该打开的会话", () => {
  const root = fleet();
  const leads = foresight({
    projects: root.children,
    usage: context([
      [0, 0.85],
      [9, 0.97],
      // A sleeping session's context is not about to be compacted.
      [8, 0.99],
    ]),
    accounts,
    hosts,
    now,
  });
  assert.deepEqual(
    leads.map(({ key, severity }) => [key, severity]),
    [
      ["quota:team", "danger"],
      ["error", "danger"],
      ["context", "danger"],
      ["quota:max", "danger"],
      ["waiting", "warning"],
      ["stalled", "warning"],
      ["login:gemini", "warning"],
      ["hosts", "info"],
      ["quiet", "info"],
    ],
  );
  const lead = Object.fromEntries(leads.map((item) => [item.key, item]));

  assert.equal(
    lead["quota:max"].title,
    "Claude Max 5 小时 额度约 8 分钟后用完",
  );
  // The roomiest plan goes to its host with the least work running.
  assert.equal(
    lead["quota:max"].detail,
    "已用 96%，比重置早 1 小时 53 分。新会话可先交给工作站上的 Codex Pro，已用 40%",
  );
  assert.equal(Math.round((lead["quota:max"].due - now) / 1000), 450);
  assert.ok(lead["quota:max"].fuel && !lead["quota:max"].target);
  assert.equal(lead["quota:team"].title, "Claude Team 5 小时 额度已用完");
  assert.match(
    lead["quota:team"].detail,
    /^2 小时后重置。新会话可先交给.+上的 Codex Pro/,
  );

  // Both errors sit on the host that holds half the fleet.
  assert.equal(lead.error.title, "2 个会话报异常");
  assert.equal(
    lead.error.detail,
    "集中在 工作站（2/2），可能是这台主机的环境问题",
  );
  assert.equal(lead.error.target.name, "任务4");

  assert.equal(lead.waiting.title, "2 个会话在等你回答或确认");
  assert.equal(
    lead.waiting.detail,
    "最久的「任务5」停了 5 小时，2 个集中在 工具",
  );
  assert.equal(lead.waiting.target.name, "任务5");

  assert.equal(lead.context.title, "2 个会话上下文逼近上限");
  assert.equal(
    lead.context.detail,
    "最满的「任务9」97%，继续前先整理结论，或开新会话接手",
  );
  assert.equal(lead.context.target.name, "任务9");

  // The session kept busy by a leftover shell is not a stalled turn.
  assert.equal(lead.stalled.title, "「任务1」执行中，2 小时没有新动静");
  assert.equal(lead.stalled.target.name, "任务1");

  assert.equal(lead["login:gemini"].title, "构建机 上的 Gemini 读不到额度");
  assert.equal(lead["login:gemini"].detail, "登录已过期，请重新登录");
  assert.equal(lead.hosts.title, "归档机离线");
  assert.equal(lead.quiet.title, "2 个会话超过 7 天没有动静");
  assert.match(lead.quiet.detail, /^2 个在 工具，/);

  // The waiting line agrees with the sidebar's count of what needs you.
  const counts = stageCounts(root);
  assert.equal(counts.need, 4);
  assert.equal(
    fleetItems(root.children, now).filter((item) =>
      ["待回答", "待确认", "异常"].includes(item.kind),
    ).length,
    counts.need,
  );
});

test("单个会话写出名字，正在执行的会话提示即将压缩，一切正常时没有提醒", () => {
  const single = fleet([
    [0, 5, "running", null, "Codex"],
    [1, 40, "error", "error", "Claude"],
  ]);
  const leads = foresight({
    projects: single.children,
    usage: context([[0, 0.9]]),
    accounts: [],
    hosts: hosts.slice(0, 2),
    now,
  });
  const lead = Object.fromEntries(leads.map((item) => [item.key, item]));
  assert.equal(lead.error.title, "「任务1」报异常");
  assert.equal(lead.error.detail, "所在项目：网站");
  assert.equal(lead.context.title, "「任务0」上下文 90%");
  assert.equal(lead.context.severity, "warning");
  assert.equal(lead.context.detail, "正在执行，可能很快自动压缩");

  const calm = fleet([[0, 5, "running", null, "Codex"]]);
  assert.deepEqual(
    foresight({
      projects: calm.children,
      usage: new Map(),
      accounts: [account("pro", "Codex", "Pro", ["a"], [window(20)])],
      hosts: hosts.slice(0, 2),
      now,
    }),
    [],
  );
});

test("集中度只在一个分组明显高于它在全舰队的占比时才报告", () => {
  const items = (values) =>
    values.map((host, index) => ({ host, row: { name: "s" + index } }));
  const all = items(["a", "a", "a", "b", "b", "b"]);
  const pick = (item) => item.host;
  assert.deepEqual(skew(items(["b", "b"]), all, pick), {
    value: "b",
    count: 2,
    lift: 2,
  });
  // Two of three on a host with half the fleet is not enough of a lean.
  assert.equal(skew(items(["a", "a", "b"]), all, pick), undefined);
  // A single item is never a pattern, and one host can't stand out.
  assert.equal(skew(items(["b"]), all, pick), undefined);
  const lone = items(["a", "a", "a"]);
  assert.equal(skew(lone.slice(0, 2), lone, pick), undefined);
});

test("额度按用完、提前用完、接近上限和勉强撑到重置分级，以重置时间为界", () => {
  const forecast = (...windows) =>
    quotaForecast(account("k", "Claude", "", ["a"], windows), now);
  assert.equal(forecast(window(40)), undefined);
  assert.deepEqual(
    (({ severity, text, note }) => ({ severity, text, note }))(
      forecast(window(100)),
    ),
    { severity: "danger", text: "5 小时 额度已用完", note: "2 小时后重置" },
  );
  // 70% after three of five hours ends before the reset, not within the hour.
  const later = forecast(window(70));
  assert.equal(later.severity, "warning");
  assert.equal(later.text, "5 小时 额度约 1 小时 18 分后用完");
  assert.equal(later.note, "已用 70%，比重置早 43 分钟");
  // A host forecast that lands after the reset is no warning of running out.
  const host = forecast(window(92, { runsOutAt: now + 3 * hour }));
  assert.equal(host.severity, "warning");
  assert.equal(host.text, "5 小时 额度已用 92%");
  assert.equal(host.note, "2 小时后重置");
  // Four of five hours gone and 75% spent: it just about lasts.
  const tight = forecast(window(75, { resetsAt: now + hour }));
  assert.equal(tight.severity, "info");
  assert.equal(tight.text, "5 小时 额度已用 75%，勉强撑到重置");
  // The worst of several windows speaks for the plan.
  assert.equal(
    forecast(window(75, { resetsAt: now + hour }), window(100, { id: "w" }))
      .severity,
    "danger",
  );
  assert.equal(nextReset(accounts, now), now + 2 * hour);
  assert.equal(nextReset([], now), undefined);
});

test("横幅只数需要处理的件数，不重复第一条提醒", () => {
  const lead = (severity) => ({ severity });
  assert.deepEqual(
    briefLine([lead("danger"), lead("danger"), lead("warning")], 2),
    {
      severity: "danger",
      text: "2 件事需要马上处理",
    },
  );
  assert.equal(
    briefLine([lead("warning"), lead("info")], 2).text,
    "1 件事值得提前留意",
  );
  assert.equal(briefLine([lead("info")], 2).text, "暂无可预见的风险");
  assert.equal(briefLine([lead("danger")], 0).text, "暂无在线主机");
});

test("项目动向与侧栏计数一致，需要你的项目在前，其次是最近活跃的", () => {
  const root = fleet();
  const rows = projectPulse(root.children, now);
  assert.deepEqual(
    rows.map(({ name, total, need, running, hosts, hour, day, quiet }) => [
      name,
      total,
      need,
      running,
      hosts,
      hour,
      day,
      quiet,
    ]),
    [
      ["网站", 6, 2, 3, 2, 4, 6, false],
      ["工具", 4, 2, 0, 2, 1, 2, false],
    ],
  );
  assert.equal(
    rows.reduce((sum, row) => sum + row.total, 0),
    stageCounts(root).all,
  );
  assert.deepEqual(rows[0].parts, {
    待回答: 0,
    待确认: 0,
    异常: 2,
    执行中: 3,
    本轮结束: 1,
    "空闲 / 休眠": 0,
  });
  assert.equal(pulseLine(rows), "最忙：网站（近 1 小时 4 个）");
  const quiet = projectPulse(
    fleet([
      [0, 5, "running", null, "Codex"],
      [2, 8 * 24 * 60, "idle", "finished", "Codex"],
    ]).children,
    now,
  );
  assert.deepEqual(
    quiet.map(({ name, quiet }) => [name, quiet]),
    [
      ["网站", false],
      ["工具", true],
    ],
  );
  assert.equal(pulseLine(quiet), "最忙：网站（近 1 小时 1 个） · 沉寂：工具");
});
