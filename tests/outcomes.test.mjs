import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents:
      'export * from "./server/outcomes"; export * from "./shared/outcomes"; export * from "./client/voyage-art"; export {findSvgIconProblem} from "@getpaseo/plugin";',
    resolveDir: process.cwd(),
  },
  platform: "node",
  bundle: true,
  format: "esm",
  write: false,
});
const {
  createOutcomes,
  outcomes,
  metrics,
  milestone,
  flightPoint,
  sceneArt,
  beacon,
  shuttle,
  findSvgIconProblem,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

const stdout = (value) => ({ stdout: JSON.stringify(value) });
const response = (login = "orbit-pilot", fields = {}) =>
  stdout({
    data: {
      viewer: { login },
      opened_total: { issueCount: 1204 },
      opened_public: { issueCount: 200 },
      opened_private: { issueCount: 1004 },
      merged_total: { issueCount: 908 },
      merged_public: { issueCount: 106 },
      merged_private: { issueCount: 802 },
      issues_total: { issueCount: 4 },
      issues_public: { issueCount: 0 },
      issues_private: { issueCount: 4 },
      ...fields,
    },
  });

const commits = (args, counts = [3456, 56, 3400]) => {
  const query = args.find((field) => field.startsWith("q="));
  const index = query.includes(" is:public")
    ? 1
    : query.includes(" is:private")
      ? 2
      : 0;
  return stdout({ total_count: counts[index], incomplete_results: false });
};

test("滚动周期内按登录账号和作者日期搜索默认分支，含私有和合并提交，Issue 按创建时间计数", async (step) => {
  const now = Date.parse("2026-03-01T12:10:12.901Z");
  step.mock.timers.enable({ apis: ["Date"], now });
  for (const days of ["7", "30", "90"]) {
    assert.ok(outcomes.input.safeParse({ days }).success);
    const calls = [];
    const read = createOutcomes(async (args) => {
      calls.push(args);
      return args[1] === "graphql" ? response() : commits(args);
    });
    const result = await read({ days });
    assert.deepEqual(result, {
      status: "ready",
      login: "orbit-pilot",
      asOf: now,
      commits: { total: 3456, breakdown: { public: 56, private: 3400 } },
      opened: { total: 1204, breakdown: { public: 200, private: 1004 } },
      merged: { total: 908, breakdown: { public: 106, private: 802 } },
      issues: { total: 4, breakdown: { public: 0, private: 4 } },
    });
    const from =
      new Date(now - Number(days) * 86400000).toISOString().slice(0, 19) + "Z";
    const range = from + "..2026-03-01T12:10:12Z";
    const [graph, ...rest] = calls;
    assert.deepEqual(graph.slice(0, 5), [
      "api",
      "graphql",
      "--hostname",
      "github.com",
      "-f",
    ]);
    assert.match(graph[5], /viewer \{ login \}/);
    assert.doesNotMatch(
      graph[5],
      /contributionsCollection|mutation|nodes|edges|assignee|closed:|reason:/i,
    );
    assert.equal(graph[5].match(/issueCount/g)?.length, 9);
    assert.equal(rest.length, 3);
    for (const [i, scope] of ["", " is:public", " is:private"].entries()) {
      for (const filter of [
        "is:pr author:@me created:",
        "is:pr author:@me is:merged merged:",
        "is:issue author:@me created:",
      ])
        assert.ok(
          graph[5].includes(JSON.stringify(filter + range + scope)),
          filter + scope,
        );
      assert.deepEqual(rest[i], [
        "api",
        "search/commits",
        "--hostname",
        "github.com",
        "--method",
        "GET",
        "-f",
        "q=author:orbit-pilot author-date:" + range + scope,
        "-f",
        "per_page=1",
        "--jq",
        "{total_count, incomplete_results}",
      ]);
    }
  }
  for (const days of [7, "0", "365", "--help", "", null])
    assert.ok(!outcomes.input.safeParse({ days }).success);
});

test("同一周期合并并发请求，完整结果缓存五分钟，切换账号重新读取其他周期", async (step) => {
  step.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 5, 18) });
  const calls = [];
  let who = "orbit-pilot";
  const read = createOutcomes(async (args) => {
    calls.push(args);
    return args[1] === "graphql" ? response(who) : commits(args);
  });
  const get = (days = "7", refresh = false) => read({ days, refresh });
  const [a, b] = await Promise.all([get(), get()]);
  assert.deepEqual(a, b);
  assert.equal(a.status, "ready");
  step.mock.timers.tick(299999);
  await get();
  assert.equal(calls.length, 4);
  step.mock.timers.tick(1);
  await get();
  await get("30");
  await get("90");
  assert.equal(calls.length, 16);
  who = "another-pilot";
  await get("7", true);
  assert.equal((await get("30")).login, who);
  assert.equal(calls.length, 24);
  assert.ok(
    calls.at(-1).some((arg) => arg.startsWith("q=author:another-pilot ")),
  );
});

test("退出登录清掉其他周期缓存，旧账号迟到的响应不能覆盖新账号", async () => {
  const tasks = [];
  const load = createOutcomes((args) =>
    args[1] === "graphql"
      ? new Promise((resolve, reject) => tasks.push({ resolve, reject }))
      : Promise.resolve(commits(args)),
  );
  const initial = load({ days: "7" });
  tasks[0].resolve(response("old-pilot"));
  assert.equal((await initial).login, "old-pilot");
  const slow = load({ days: "30" });
  const logout = load({ days: "90" });
  tasks[2].reject({ stderr: "HTTP 401" });
  assert.deepEqual(await logout, { status: "login" });
  const other = load({ days: "7" });
  assert.equal(tasks.length, 4);
  tasks[3].resolve(response("next-pilot"));
  assert.equal((await other).login, "next-pilot");
  tasks[1].resolve(response("old-pilot"));
  assert.deepEqual(await slow, { status: "failed" });
  assert.equal((await load({ days: "7" })).login, "next-pilot");
  assert.equal(tasks.length, 4);
});

test("缺少 CLI、登录失效、网络错误与无效总数均不冒充零，失败可以恢复且不泄露 CLI 输出", async () => {
  for (const [failure, status] of [
    [{ code: "ENOENT" }, "missing"],
    [{ stderr: "private gh auth login" }, "login"],
    [{ stderr: "HTTP 401 bad credentials private" }, "login"],
    [{ code: "ETIMEDOUT", stderr: "private" }, "failed"],
    [{ stdout: "invalid" }, "failed"],
    [{ stdout: '{"errors":[{"message":"private"}]}' }, "failed"],
    [response("demo", { merged_total: { issueCount: -1 } }), "failed"],
    [response("demo", { issues_total: { issueCount: 0.1 } }), "failed"],
    [response("demo", { opened_total: null }), "failed"],
    [response("sample is:public"), "failed"],
  ]) {
    let first = true;
    const read = createOutcomes(async (args) => {
      if (!first)
        return args[1] === "graphql"
          ? response("demo")
          : commits(args, [0, 0, 0]);
      first = false;
      if (failure.stdout) return failure;
      throw failure;
    });
    assert.deepEqual(await read({ days: "7" }), { status });
    assert.deepEqual((await read({ days: "7" })).commits, {
      total: 0,
      breakdown: { public: 0, private: 0 },
    });
  }
});

test("提交搜索超时或不完整时只保留 PR 和 Issue，下一次读取可恢复", async () => {
  for (const missing of [
    { stderr: "sensitive request detail", code: "ETIMEDOUT" },
    { stdout: "not-json" },
    stdout({ total_count: 12, incomplete_results: true }),
    stdout({ total_count: 0 }),
    stdout({ total_count: -1, incomplete_results: false }),
    stdout({ total_count: 2.5, incomplete_results: false }),
  ]) {
    let first = true;
    const read = createOutcomes(async (args) => {
      if (args[1] === "graphql") return response();
      if (first && !args.some((value) => value.includes(" is:"))) {
        first = false;
        if (missing.stdout) return missing;
        throw missing;
      }
      return commits(args);
    });
    const row = await read({ days: "90" });
    assert.equal(row.status, "ready");
    assert.equal(row.commits, null);
    assert.equal(row.opened.total, 1204);
    assert.equal(row.merged.total, 908);
    assert.equal(row.issues.total, 4);
    assert.doesNotMatch(JSON.stringify(row), /sensitive/);
    assert.equal((await read({ days: "90" })).commits.total, 3456);
  }
});

test("分项缺失、不完整或与总数不符时保留总数，不推算分布或缓存不完整结果", async () => {
  let partial = true;
  const read = createOutcomes(async (args) => {
    if (args[1] === "graphql")
      return partial
        ? response("orbit-pilot", {
            opened_private: { issueCount: 1003 },
            issues_public: null,
            merged_public: { issueCount: -1 },
          })
        : response();
    if (partial && args.some((value) => value.endsWith(" is:private")))
      return stdout({ total_count: 3400, incomplete_results: true });
    return commits(args);
  });
  const row = await read({ days: "30" });
  for (const [metric, total] of [
    ["commits", 3456],
    ["opened", 1204],
    ["merged", 908],
    ["issues", 4],
  ])
    assert.deepEqual(row[metric], { total, breakdown: null });
  partial = false;
  const updated = await read({ days: "30" });
  for (const metric of metrics)
    assert.equal(
      updated[metric].total,
      updated[metric].breakdown.public + updated[metric].breakdown.private,
    );
});

test("提交搜索发现登录失效时清空其他周期的缓存，不继续显示账号汇总", async () => {
  let loggedIn = true;
  const read = createOutcomes(async (args) => {
    if (args[1] === "graphql") return response();
    if (!loggedIn) throw { stderr: "HTTP 401" };
    return commits(args);
  });
  assert.equal((await read({ days: "7" })).status, "ready");
  loggedIn = false;
  for (const days of ["90", "7"])
    assert.deepEqual(await read({ days }), { status: "login" });
});

test("四个目的地均通过 Paseo 图标检查，轨迹平滑且每次里程碑都是下一个目标", () => {
  const distinct = new Set();
  for (const metric of metrics)
    for (const dark of [true, false]) {
      const art = sceneArt(dark, metric);
      assert.equal(findSvgIconProblem(art.svg), null);
      assert.ok(art.svg.length < 64000);
      assert.equal(sceneArt(dark, metric), art);
      distinct.add(art.svg);
    }
  assert.equal(distinct.size, 8);
  assert.equal(findSvgIconProblem(shuttle.svg), null);
  assert.equal(findSvgIconProblem(beacon.svg), null);
  let previous = flightPoint(0);
  for (let i = 1; i <= 100; i++) {
    const p = flightPoint(i / 100);
    assert.ok(
      p.x > previous.x &&
        p.y >= 0 &&
        p.y <= 222 &&
        Math.abs(p.angle - previous.angle) < 2,
    );
    previous = p;
  }
  for (const [count, target] of [
    [0, 1],
    [1, 2],
    [2, 5],
    [6, 10],
    [10, 20],
    [38, 50],
    [50, 100],
    [123456, 200000],
  ])
    assert.deepEqual(milestone(count), { target, progress: count / target });
});
