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
  projectPulse,
  projectSessions,
  busiestProject,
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
      ["login:gemini", "info"],
      ["hosts", "info"],
      ["quiet", "info"],
    ],
  );
  const lead = Object.fromEntries(leads.map((item) => [item.key, item]));

  assert.equal(
    lead["quota:max"].title,
    "Claude Max 5 小时 · 预计 8 分钟后用尽",
  );
  // The roomiest plan goes to its host with the least work running.
  assert.equal(lead["quota:max"].detail, "剩余 4% · 2 小时后重置");
  assert.equal(lead["quota:max"].alternate, "工作站 · Codex Pro · 剩余 60%");
  assert.equal(Math.round((lead["quota:max"].due - now) / 1000), 450);
  assert.ok(lead["quota:max"].fuel && !lead["quota:max"].target);
  assert.equal(lead["quota:team"].title, "Claude Team 5 小时 已用尽");
  assert.match(lead["quota:team"].alternate, /^.+ · Codex Pro · 剩余 60%$/);

  // Both errors sit on the host that holds half the fleet.
  assert.equal(lead.error.title, "2 个会话报异常");
  assert.equal(lead.error.detail, "工作站 · 2/2 异常");
  assert.equal(lead.error.target.name, "任务4");

  assert.equal(lead.waiting.title, "2 个会话待回答或确认");
  assert.equal(lead.waiting.detail, "任务5 · 最长等待 5 小时 · 工具 · 2 个");
  assert.equal(lead.waiting.target.name, "任务5");

  assert.equal(lead.context.title, "2 个会话上下文将满");
  assert.equal(lead.context.detail, "任务9 · 剩余 3% · 本轮结束");
  assert.equal(lead.context.target.name, "任务9");

  // The session kept busy by a leftover shell is not a stalled turn.
  assert.equal(lead.stalled.title, "「任务1」已停滞 2 小时");
  assert.equal(lead.stalled.target.name, "任务1");

  assert.equal(lead["login:gemini"].title, "Gemini · 构建机");
  assert.equal(lead["login:gemini"].detail, "登录已过期，请重新登录");
  assert.equal(lead.hosts.title, "归档机离线");
  assert.equal(lead.quiet.title, "2 个会话沉寂超过 7 天");
  assert.match(lead.quiet.detail, /^工具 · 2 个$/);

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

test("单个会话写出名字，显示上下文最高的会话状态，一切正常时没有提醒", () => {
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
  assert.equal(lead.error.detail, "网站");
  assert.equal(lead.context.title, "「任务0」上下文 剩余 10%");
  assert.equal(lead.context.severity, "warning");
  assert.equal(lead.context.detail, "网站 · 执行中");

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
    { severity: "danger", text: "5 小时 已用尽", note: "2 小时后重置" },
  );
  // 70% after three of five hours ends before the reset, not within the hour.
  const later = forecast(window(70));
  assert.equal(later.severity, "warning");
  assert.equal(later.text, "5 小时 · 预计 1 小时 18 分后用尽");
  assert.equal(later.note, "剩余 30% · 2 小时后重置");
  // A host forecast that lands after the reset is no warning of running out.
  const host = forecast(window(92, { runsOutAt: now + 3 * hour }));
  assert.equal(host.severity, "warning");
  assert.equal(host.text, "5 小时 · 剩余 8%");
  assert.equal(host.note, "2 小时后重置");
  // Four of five hours gone and 75% spent: it just about lasts.
  const tight = forecast(window(75, { resetsAt: now + hour }));
  assert.equal(tight.severity, "info");
  assert.equal(tight.text, "5 小时 · 剩余 25%");
  // The worst of several windows speaks for the plan.
  assert.equal(
    forecast(window(75, { resetsAt: now + hour }), window(100, { id: "w" }))
      .severity,
    "danger",
  );
});

test("横幅只数需要处理的件数，不重复第一条提醒", () => {
  const lead = (severity) => ({ severity });
  assert.deepEqual(
    briefLine([lead("danger"), lead("danger"), lead("warning")], 2),
    {
      severity: "danger",
      text: "2 项紧急",
    },
  );
  assert.equal(briefLine([lead("warning"), lead("info")], 2).text, "1 项预警");
  assert.equal(briefLine([lead("info")], 2).text, "航行正常");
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
  assert.equal(busiestProject(rows).name, "网站");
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
  assert.equal(busiestProject(quiet).hour, 1);
});

test("周额度用尽而另有点数时只作记录，不把整个 Codex 账户列为紧急", () => {
  const plan = account(
    "extra",
    "Codex",
    "Pro",
    ["a"],
    [window(100, { name: "每周", id: "weekly" })],
  );
  plan.balances = [
    { id: "credits", unit: "credits", exhausted: false, value: "38,640 点" },
  ];
  const credit = quotaForecast(plan, now);
  assert.equal(credit.severity, "info");
  assert.equal(credit.text, "每周 已用尽");
  assert.equal(credit.note, "点数余额 38,640 点 · 2 小时后重置");
  plan.balances[0].exhausted = true;
  assert.equal(quotaForecast(plan, now).severity, "danger");
});

test("项目会话待应答优先，按状态互斥且合计与项目统计相同，筛选不改变原顺序", () => {
  const root = fleet();
  const rows = projectPulse(root.children, now);
  const before = JSON.stringify(root);
  for (const { project, total, need, running } of rows) {
    const byStage = (stage) =>
      projectSessions(project, stage).map((item) => item.a.ref.key);
    const all = byStage("all");
    assert.equal(all.length, total);
    assert.deepEqual(all.slice(0, need), byStage("need"));
    assert.deepEqual(all.slice(need, need + running), byStage("running"));
    assert.deepEqual(all.slice(need + running), byStage("finished"));
    assert.equal(new Set(all).size, total);
  }
  assert.deepEqual(
    projectSessions(rows[0].project, "need").map((item) => item.name),
    ["任务4", "任务3"],
  );
  assert.deepEqual(
    projectSessions(rows[1].project, "need").map((item) => item.name),
    ["任务6", "任务5"],
  );
  assert.equal(JSON.stringify(root), before);
});

test("最近活动时间未知的项目不标为沉寂", () => {
  const root = fleet([
    [0, 1, "idle", "finished", "Codex", { lastActivityAt: null }],
  ]);
  const [row] = projectPulse(root.children, now);
  assert.equal(row.latest, undefined);
  assert.equal(row.hour, 0);
  assert.equal(row.quiet, false);
});
