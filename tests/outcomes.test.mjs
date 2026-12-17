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
  githubArgs,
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

const response = (login = "orbit-pilot", commits = 6) => ({
  stdout: JSON.stringify({
    data: {
      viewer: {
        login,
        contributionsCollection: { totalCommitContributions: commits },
      },
      opened: { issueCount: 3 },
      merged: { issueCount: 2 },
      completed: { issueCount: 0 },
    },
  }),
});

test("成果只读当前账号的提交贡献、发起与合并的 PR、负责且已完成的 Issue，周期按 UTC 精确到秒", () => {
  const now = Date.parse("2026-03-01T12:10:12.901Z");
  for (const days of ["7", "30", "90"]) {
    assert.ok(outcomes.input.safeParse({ days }).success);
    const args = githubArgs(days, now);
    assert.deepEqual(args.slice(0, 4), [
      "api",
      "graphql",
      "--hostname",
      "github.com",
    ]);
    const from =
      new Date(now - Number(days) * 86400000).toISOString().slice(0, 19) + "Z";
    const range = from + "..2026-03-01T12:10:12Z";
    assert.ok(args.includes("from=" + from));
    assert.ok(args.includes("to=2026-03-01T12:10:12Z"));
    assert.ok(args.includes("opened=is:pr author:@me created:" + range));
    assert.ok(
      args.includes("merged=is:pr author:@me is:merged merged:" + range),
    );
    assert.ok(
      args.includes(
        "completed=is:issue assignee:@me is:closed reason:completed closed:" +
          range,
      ),
    );
    assert.match(args[5], /totalCommitContributions/);
    assert.doesNotMatch(args[5], /mutation|nodes|edges/i);
  }
  for (const days of [7, "0", "365", "--help", "", null])
    assert.ok(!outcomes.input.safeParse({ days }).success);
});

test("同一周期并发请求合并，缓存五分钟，刷新、账号切换和周期彼此独立", async (step) => {
  step.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 5, 18) });
  let calls = 0,
    who = "orbit-pilot";
  const read = createOutcomes(async () => {
    calls++;
    return response(who);
  });
  const get = (days = "7", refresh = false) => read({ days, refresh });
  const [a, b] = await Promise.all([get(), get()]);
  assert.deepEqual(a, b);
  assert.deepEqual(a, {
    status: "ready",
    login: who,
    asOf: Date.now(),
    commits: 6,
    opened: 3,
    merged: 2,
    completed: 0,
  });
  step.mock.timers.tick(299999);
  await get();
  assert.equal(calls, 1);
  step.mock.timers.tick(1);
  await get();
  await get("30");
  await get("90");
  assert.equal(calls, 4);
  who = "another-pilot";
  await get("7", true);
  assert.equal((await get("30")).login, who);
  assert.equal(calls, 6);
});

test("退出登录清掉其他周期缓存，旧账号迟到的响应不能覆盖新账号", async () => {
  const tasks = [];
  const load = createOutcomes(
    () => new Promise((resolve, reject) => tasks.push({ resolve, reject })),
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

test("缺少 CLI、登录失效、网络错误与不完整统计均不冒充零，失败可以恢复且不泄露 CLI 输出", async () => {
  for (const [failure, status] of [
    [{ code: "ENOENT" }, "missing"],
    [{ stderr: "private gh auth login" }, "login"],
    [{ stderr: "HTTP 401 bad credentials private" }, "login"],
    [{ code: "ETIMEDOUT", stderr: "private" }, "failed"],
    [{ stdout: "invalid" }, "failed"],
    [{ stdout: '{"errors":[{"message":"private"}]}' }, "failed"],
    [response("demo", -1), "failed"],
    [response("demo", 0.1), "failed"],
  ]) {
    let first = true;
    const read = createOutcomes(async () => {
      if (!first) return response("demo", 0);
      first = false;
      if (failure.stdout) return failure;
      throw failure;
    });
    assert.deepEqual(await read({ days: "7" }), { status });
    assert.equal((await read({ days: "7" })).commits, 0);
  }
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
