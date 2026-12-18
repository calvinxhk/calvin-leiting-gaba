import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents:
      'export * from "./server/outcomes"; export * from "./shared/outcomes"; export * from "./client/voyage-art"; export * from "./client/voyage-model"; export * from "./shared/flight"; export * from "./server/timings"; export {findSvgIconProblem} from "@getpaseo/plugin";',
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
  comparison,
  elapsed,
  periodLink,
  waitingLink,
  flightWindow,
  range,
  waitingQuery,
  timings,
  collectTimings,
  plot,
  trajectory,
  orbitRing,
  sceneArt,
  shuttle,
  findSvgIconProblem,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

const readCounts = (run) => createOutcomes(run).read;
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
      previous: { issueCount: 807 },
      ...Object.fromEntries(
        Array.from({ length: 9 }, (_, i) => [
          "leg" + i,
          { issueCount: i ? 0 : 908 },
        ]),
      ),
      accepted: { issueCount: 843 },
      open: { issueCount: 356 },
      closed: { issueCount: 5 },
      waiting: { issueCount: 9 },
      recent: { issueCount: 3 },
      week: { issueCount: 5 },
      older: { issueCount: 1 },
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
    const read = readCounts(async (args) => {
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
      flow: {
        previous: 807,
        trend: Array.from({ length: { 7: 7, 30: 6, 90: 9 }[days] }, (_, i) =>
          i ? 0 : 908,
        ),
        cohort: { merged: 843, open: 356, closed: 5 },
        waiting: { recent: 3, week: 5, older: 1 },
      },
    });
    const from =
      new Date(now + 1000 - Number(days) * 86400000)
        .toISOString()
        .slice(0, 19) + "Z";
    const span = from + "..2026-03-01T12:10:12Z";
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
      /contributionsCollection|mutation|nodes|edges|assignee|reason:/i,
    );
    const { legs, previous } = flightWindow(days, now);
    assert.equal(graph[5].match(/issueCount/g)?.length, 17 + legs.length);
    assert.ok(graph[5].includes("is:merged merged:" + range(previous)));
    for (const leg of legs)
      assert.ok(graph[5].includes("is:merged merged:" + range(leg)));
    for (const band of ["recent", "week", "older", undefined])
      assert.ok(graph[5].includes(waitingQuery(now, band)));
    for (const filter of ["is:merged", "is:open", "is:closed is:unmerged"])
      assert.ok(graph[5].includes("created:" + span + " " + filter));
    assert.equal(rest.length, 3);
    for (const [i, scope] of ["", " is:public", " is:private"].entries()) {
      for (const filter of [
        "is:pr author:@me created:",
        "is:pr author:@me is:merged merged:",
        "is:issue author:@me created:",
      ])
        assert.ok(
          graph[5].includes(JSON.stringify(filter + span + scope)),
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
        "q=author:orbit-pilot author-date:" + span + scope,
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
  const read = readCounts(async (args) => {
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
  const load = readCounts((args) =>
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
    const read = readCounts(async (args) => {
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
    const read = readCounts(async (args) => {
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
  const read = readCounts(async (args) => {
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
  const read = readCounts(async (args) => {
    if (args[1] === "graphql") return response();
    if (!loggedIn) throw { stderr: "HTTP 401" };
    return commits(args);
  });
  assert.equal((await read({ days: "7" })).status, "ready");
  loggedIn = false;
  for (const days of ["90", "7"])
    assert.deepEqual(await read({ days }), { status: "login" });
});

test("真实点位与曲线对齐，零值落在同一基线，飞船不越过相邻数据的上下界", () => {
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
  for (const values of [
    [0, 0, 0],
    [60000, 1, 1],
    [1, 2, 3],
  ]) {
    const ring = orbitRing(
      values.map((count) => ({ count, color: "#50cdff" })),
      "#122945",
    );
    assert.equal(findSvgIconProblem(ring.svg), null);
  }
  for (const data of [
    [1, 0, 2, 3, 0, 3, 7],
    Array(6).fill(0),
    [100000, 220, 3, 1, 8322, 0, 0, 2, 4],
  ]) {
    const { dots, svg } = plot(data, 333, 170);
    assert.equal(findSvgIconProblem(svg), null);
    assert.ok(svg.length < 64000);
    const { inputs, x, y } = trajectory(dots);
    for (let i = 0; i < data.length; i++) {
      assert.equal(
        dots[i].y,
        Math.round(100 * (142 - (data[i] / Math.max(...data, 1)) * 114)) / 100,
      );
      const at = inputs.indexOf(i);
      assert.ok(Math.abs(x[at] - dots[i].x) < 0.001);
      assert.ok(Math.abs(y[at] - dots[i].y) < 0.001);
    }
    for (let i = 1; i < inputs.length; i++) {
      const a = dots[Math.floor(inputs[i])].y,
        b = dots[Math.ceil(inputs[i])].y;
      assert.ok(x[i] > x[i - 1]);
      assert.ok(
        y[i] >= Math.min(a, b) - 0.001 && y[i] <= Math.max(a, b) + 0.001,
      );
    }
  }
});
test("等长时段覆盖每一秒，当前待处理跨周期，链接只传递对应的账号和筛选条件", () => {
  const asOf = Date.parse("2026-04-20T10:00:00.904Z"),
    report = { asOf, login: "orbit-pilot" };
  for (const days of ["7", "30", "90"]) {
    const { previous, current, legs } = flightWindow(days, asOf);
    const seconds = Number(days) * 86400;
    assert.equal(current.end - current.start, seconds * 1000);
    assert.equal(previous.end, current.start);
    assert.equal(previous.end - previous.start, seconds * 1000);
    let end = current.start;
    for (const part of legs) {
      const [low, high] = range(part)
        .split("..")
        .map((t) => Date.parse(t));
      assert.equal(low, end + 1000);
      assert.equal(high - low + 1000, (seconds * 1000) / legs.length);
      end = high;
      const url = new URL(periodLink(report, days, "merged", part));
      assert.equal(url.pathname, "/pulls");
      assert.equal(
        url.searchParams.get("q"),
        "is:pr author:orbit-pilot is:merged merged:" + range(part),
      );
    }
    assert.equal(end, current.end);
    for (const [metric, path, filter] of [
      ["commits", "/search", "author:orbit-pilot author-date:"],
      ["opened", "/pulls", "is:pr author:orbit-pilot created:"],
      ["issues", "/issues", "is:issue author:orbit-pilot created:"],
    ]) {
      const url = new URL(periodLink(report, days, metric));
      assert.equal(url.origin, "https://github.com");
      assert.equal(url.pathname, path);
      assert.equal(url.searchParams.get("q"), filter + range(current));
    }
  }
  for (const [band, cutoff] of [
    ["recent", ">2026-04-19T10:00:00Z"],
    ["week", "2026-04-13T10:00:01Z..2026-04-19T10:00:00Z"],
    ["older", "<=2026-04-13T10:00:00Z"],
  ]) {
    const url = new URL(waitingLink(report, band));
    assert.equal(
      url.searchParams.get("q"),
      "is:pr author:orbit-pilot is:open draft:false created:" +
        cutoff +
        " sort:created-asc",
    );
  }
  assert.equal(comparison(3, 0, "7"), "比前 7 天多 3 项");
  assert.equal(comparison(0, 6, "90"), "比前 90 天少 6 项");
  assert.equal(comparison(0, 0, "30"), "与前 30 天持平");
  assert.equal(comparison(1, null, "7"), "上期数据暂不可用");
  for (const [value, text] of [
    [0, "1 秒"],
    [59.5, "1 分钟"],
    [90, "1 分 30 秒"],
    [3601, "1 小时 1 分"],
    [86400, "1 天"],
    [90001, "1 天 2 小时"],
  ])
    assert.equal(elapsed(value), text);
});

test("趋势、去向和等待分组分别核对，与总数不符时不绘图也不把缺项当零", async () => {
  let first = true;
  const { read, timing } = createOutcomes(async (args) => {
    if (args[1] !== "graphql") return commits(args);
    if (!first) return response();
    first = false;
    return response("orbit-pilot", {
      leg0: { issueCount: 907 },
      previous: null,
      waiting: { issueCount: 11 },
      open: { issueCount: -2 },
    });
  });
  const partial = await read({ days: "7" });
  assert.equal(partial.merged.total, 908);
  assert.deepEqual(partial.flow, {
    trend: null,
    cohort: null,
    waiting: null,
    previous: null,
  });
  assert.equal(await timing({ days: "7", asOf: partial.asOf }), null);
  const full = await read({ days: "7" });
  assert.ok(full.flow.waiting && full.flow.cohort && full.flow.trend);
});

const when = Date.parse("2026-07-09T03:00:00Z");
function matched(id, end, seconds) {
  return {
    id: "mock-" + id,
    createdAt: new Date(end - 1000 * seconds).toISOString(),
    mergedAt: new Date(end).toISOString(),
  };
}
function pageRows(nodes, issueCount = nodes.length, after = null) {
  return {
    nodes,
    issueCount,
    pageInfo: { hasNextPage: !!after, endCursor: after },
  };
}
const sampleReport = (total) => ({
  login: "orbit-pilot",
  asOf: when,
  merged: { total },
  flow: { trend: [0, 0, 0, 0, 0, 0, total] },
});

test("超过千项的时段按时间拆分并逐页核对，完整计算中位数与三个耗时区间", async () => {
  const items = Array.from({ length: 1001 }, (_, i) =>
    matched(i, when - i * 80000, i < 200 ? 120 : i < 800 ? 3600 : 86400),
  );
  let calls = 0;
  const value = await collectTimings(
    async (args) => {
      calls++;
      const graph = args[5];
      assert.doesNotMatch(graph, /title|repository|body|url|mutation/);
      const data = { viewer: { login: "orbit-pilot" } };
      const fields = graph.matchAll(
        /(p\d+):search\(type:ISSUE,query:"is:pr author:@me is:merged merged:([^.]+)\.\.([^ ]+) sort:created-asc",first:100(?:,after:"(\d+)")?\)/g,
      );
      for (const [, key, start, end, cursor] of fields) {
        const selected = items.filter(
          ({ mergedAt }) =>
            Date.parse(mergedAt) >= Date.parse(start) &&
            Date.parse(mergedAt) <= Date.parse(end),
        );
        const n = Number(cursor || 0);
        data[key] = pageRows(
          selected.slice(n, n + 100),
          selected.length,
          n + 100 < selected.length ? String(n + 100) : null,
        );
      }
      return stdout({ data });
    },
    "7",
    sampleReport(1001),
  );
  assert.deepEqual(value, {
    medianSeconds: 3600,
    underHour: 200,
    oneTo24Hours: 600,
    longer: 201,
  });
  assert.ok(calls >= 6 && calls <= 11);
  assert.ok(timings.output.safeParse(value).success);
});

test("采纳用时拒绝缺页、重复、跨账号、日期越界及异常时间", async () => {
  const a = matched(1, when, 60),
    b = matched(2, when, 70);
  const toResult = (p0, login = "orbit-pilot") =>
    stdout({ data: { viewer: { login }, p0 } });
  for (const reply of [
    toResult(pageRows([a], 2)),
    toResult(pageRows([a, b], 2, "more")),
    toResult(pageRows([a, b], 3)),
    toResult(pageRows([a, a])),
    toResult(pageRows([a, matched(3, when, -1)])),
    toResult(pageRows([a, matched(3, when - 86400000, 4)])),
    toResult(pageRows([a, { ...b, createdAt: "invalid" }])),
    toResult(pageRows([a, b]), "new-pilot"),
    stdout({ errors: [{ message: "sensitive" }] }),
  ])
    assert.equal(
      await collectTimings(async () => reply, "7", sampleReport(2)),
      null,
    );
  assert.deepEqual(
    await collectTimings(
      async () => toResult(pageRows([a, b])),
      "7",
      sampleReport(2),
    ),
    { medianSeconds: 65, underHour: 2, oneTo24Hours: 0, longer: 0 },
  );
});

test("耗时只接受最近发出的报告，合并同一报告的请求，失败能重试，刷新后丢弃旧结果", async (step) => {
  step.mock.timers.enable({ apis: ["Date"], now: when });
  let n = 0;
  const { read, timing } = createOutcomes(async (args) => {
    if (args[1] !== "graphql") return commits(args);
    if (!args[5].includes("OrbitTimings"))
      return response("orbit-pilot", {
        merged_total: { issueCount: 2 },
        merged_public: { issueCount: 1 },
        merged_private: { issueCount: 1 },
        leg0: { issueCount: 0 },
        leg6: { issueCount: 2 },
      });
    n++;
    if (n === 1) throw Error("private");
    return stdout({
      data: {
        viewer: { login: "orbit-pilot" },
        p0: pageRows([matched(1, when, 7), matched(2, when, 8)]),
      },
    });
  });
  const input = { days: "7", asOf: when };
  assert.equal(await timing(input), null);
  await read({ days: "7" });
  assert.equal(await timing({ ...input, asOf: 0 }), null);
  assert.equal(await timing(input), null);
  const [a, b] = await Promise.all([timing(input), timing(input)]);
  assert.equal(a.medianSeconds, 7.5);
  assert.deepEqual(a, b);
  assert.deepEqual(a, await timing(input));
  assert.equal(n, 2);
  step.mock.timers.tick(1000);
  await read({ days: "7", refresh: true });
  assert.equal(await timing(input), null);
});
