import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { findSvgIconProblem } from "../node_modules/@getpaseo/plugin/dist/icons.js";

const { outputFiles } = await build({
  stdin: {
    contents: `
    export * from "./client/tower-data";
    export * from "./client/issues";
    export * from "./client/star-map";
    export {chartInk} from "./client/chart-ink";
    export {radarData, allFilters} from "./client/radar-data";
    export {branchRow} from "./client/model";
    `,
    resolveDir: process.cwd(),
  },
  platform: "node",
  bundle: true,
  format: "esm",
  write: false,
});
const {
  boardSchema,
  linkedRepo,
  connectRepo,
  addItem,
  updateItem,
  recommendations,
  taskLabel,
  sourceKey,
  repoName,
  issueUrl,
  issueMentions,
  readIssues,
  rankIssues,
  fetchIssues,
  constellation,
  starArt,
  starsPerPage,
  chartInk,
  radarData,
  allFilters,
  branchRow,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

const now = Date.parse("2026-12-15T02:00:00Z");
function session(id, state, minutes = 20, hostId = "work", title = id) {
  const row = branchRow("a:" + hostId + "/" + id, title, "agent", []);
  row.a = {
    ref: { id, hostId },
    title,
    workspace: { key: hostId + "-w" },
    lastActivityAt: new Date(now - minutes * 60000).toISOString(),
  };
  row.counts[state] = 1;
  row.need = +["error", "input", "permission"].includes(state);
  row.total = 1;
  row.time = now - minutes * 60000;
  return row;
}

test("每条会话只给一个建议，跨主机用量相互独立，已休眠和未知时间不误报", () => {
  const usage = new Map([
    [
      "work",
      new Map(
        ["full", "sleep", "question", "same"].map((id) => [
          id,
          { contextUsed: 80, contextMax: 100 },
        ]),
      ),
    ],
  ]);
  const unknown = session("unknown", "running");
  unknown.time = 0;
  const items = recommendations(
    [
      session("short", "running"),
      session("old", "running", 80),
      unknown,
      session("full", "running"),
      session("same", "running", 3, "other"),
      session("sleep", "closed"),
      session("question", "input"),
      session("ask", "permission"),
      session("failure", "error", 3),
      session("older", "error", 40),
      session("review", "finished"),
      session("stale", "finished", 100),
    ],
    usage,
    now,
  );
  assert.deepEqual(
    items.map((item) => item.row.name),
    ["older", "failure", "ask", "question", "full", "old", "review"],
  );
  assert.equal(items[4].reason, "上下文 80%");
  assert.ok(items.slice(0, 4).every(({ group }) => group === "等你处理"));
  assert.equal(recommendations([], usage, now).length, 0);
});

test("任务可改名、完成、恢复和移除，当前标记不泄漏到下一个任务", () => {
  const empty = boardSchema.parse({});
  assert.deepEqual(empty, {
    repo: "",
    projectRepos: {},
    active: "",
    items: [],
  });
  const manual = { kind: "manual" };
  assert.equal(addItem(empty, "   ", manual, now), empty);
  assert.equal(taskLabel("  同步 \n  进度 "), "同步 进度");
  const one = addItem(empty, "一", manual, now);
  const two = addItem(one, "二", manual, now);
  const [a, b] = two.items;
  assert.notEqual(a.id, b.id);
  const started = { ...two, active: b.id };
  const renamed = updateItem(started, b.id, { title: "更新" });
  assert.equal(renamed.active, b.id);
  assert.equal(renamed.items[1].title, "更新");
  const finished = updateItem(renamed, b.id, { done: true });
  assert.equal(finished.active, "");
  assert.equal(finished.items[1].done, true);
  const restored = updateItem({ ...finished, active: a.id }, b.id, {
    done: false,
  });
  assert.equal(restored.active, a.id);
  assert.equal(restored.items[1].done, false);
  const removed = updateItem(restored, a.id, null);
  assert.equal(removed.active, "");
  assert.deepEqual(removed.items, [restored.items[1]]);
  assert.deepEqual(
    boardSchema.parse(JSON.parse(JSON.stringify(removed))),
    removed,
  );
  assert.equal(renamed.items[1].done, false);
});

test("任务用完整会话引用或仓库和编号去重，保留原题和用户编辑", () => {
  const a = { kind: "session", key: "a:work/1" };
  const b = { kind: "session", key: "a:other/1" };
  const issue = { kind: "issue", repo: "Org/Repo", number: 1 };
  let board = boardSchema.parse({});
  for (const source of [a, b, issue])
    board = addItem(board, "同名", source, now);
  assert.equal(board.items.length, 3);
  assert.equal(addItem(board, "重试", a, now), board);
  assert.equal(
    addItem(board, "标题已变", { ...issue, repo: "org/repo" }, now),
    board,
  );
  assert.equal(sourceKey(issue), "https://github.com/org/repo/issues/1");
});

test("只允许规范的 GitHub 仓库与正整数 Issue，不使用返回的外部链接", () => {
  for (const [value, valid] of [
    ["Octo-Cat/Hello.World", "octo-cat/hello.world"],
    [" https://github.com/Team/app_2/ ", "team/app_2"],
  ])
    assert.equal(repoName(value), valid);
  for (const value of [
    "../data",
    "name/..",
    "/o/p",
    "u/r?secret",
    "o/r/1",
    "https://github.com.evil.com/o/r",
    "http://github.com/o/r",
    "o/r%2fmain",
    "-org/name",
    "a:b@o/r",
    "o/r#n",
    "o/r\n/foo",
  ])
    assert.equal(repoName(value), "", value);
  for (const number of [0, -1, 1.3, "1", NaN, Infinity, 1e22])
    assert.equal(issueUrl({ repo: "owner/repo", number }), "");
});

test("会话提及的 Issue 在同仓库优先，状态未知的引用不会伪装成开放工单", () => {
  const source = session(
    "x",
    "input",
    12,
    "work",
    "请看 ORG/App#4、https://github.com/org/app/issues/4 与其他库 org/other#8，还有 #123",
  );
  const refs = issueMentions([
    source,
    session(
      "bad",
      "idle",
      3,
      "work",
      "https://example.net/org/app/issues/2 org/app#5xx",
    ),
  ]);
  assert.equal(refs.size, 2);
  const open = (number, labels, updated_at) => ({
    number,
    state: "open",
    title: "待处理 " + number,
    labels,
    updated_at,
    html_url: "https://example.com/not-an-issue",
  });
  const issues = readIssues("org/app", [
    open(1, ["help wanted"]),
    open(2, [{ name: "priority: high" }]),
    open(3, ["bug"]),
    open(4, []),
    open(8, [], "2026-11-11"),
    open(9, [], "2026-11-12"),
    open(8, [], "2026-11-11"),
    { ...open(5, ["p0"]), pull_request: {} },
    { ...open(6, []), state: "closed" },
    open(0, []),
    null,
    {},
  ]);
  const ranked = rankIssues(issues, refs);
  assert.deepEqual(
    ranked.map(({ issue }) => issue.number),
    [4, 2, 3, 1, 9, 8],
  );
  assert.equal(ranked[0].session, source);
  assert.equal(ranked.at(-1).session, undefined);
  assert.equal(
    issueUrl(ranked[0].issue),
    "https://github.com/org/app/issues/4",
  );
  assert.throws(() => readIssues("org/app", {}), /格式/);
});

test("公开列表只向 GitHub 发匿名只读请求，分辨不存在、限流和服务器错误", async (t) => {
  const abort = new AbortController();
  const mock = t.mock.method(globalThis, "fetch", async () => ({
    ok: true,
    status: 200,
    json: () => [],
  }));
  await assert.rejects(fetchIssues("a/b?x=1", abort.signal), /仓库/);
  assert.equal(mock.mock.calls.length, 0);
  await fetchIssues("https://github.com/ORG/app", abort.signal);
  const [url, options] = mock.mock.calls[0].arguments;
  assert.equal(
    url,
    "https://api.github.com/repos/org/app/issues?state=open&sort=updated&direction=desc&per_page=50",
  );
  assert.equal(options.credentials, "omit");
  assert.equal(options.referrerPolicy, "no-referrer");
  assert.equal(options.method, "GET");
  assert.equal(options.signal, abort.signal);
  assert.equal(options.body, undefined);
  assert.deepEqual(options.headers, { Accept: "application/vnd.github+json" });
  for (const [status, message] of [
    [404, /找不到/],
    [429, /限制/],
    [403, /限制/],
    [502, /502/],
  ]) {
    mock.mock.mockImplementationOnce(async () => ({ ok: false, status }));
    await assert.rejects(fetchIssues("org/app", abort.signal), message);
  }
});

test("星图按筛选后的主机交集连线，选项目仍能看相邻星，零活动项目安全", () => {
  const project = (key, ...items) => branchRow(key, key, "product", items);
  const root = project(
    "root",
    project("A", session("1", "error"), session("2", "running", 1, "lab")),
    project(
      "B",
      session("3", "running"),
      session("4", "running"),
      session("5", "running", 2, "lab"),
    ),
    project("C", session("6", "running", 20, "other")),
  );
  const view = (patch) =>
    constellation(radarData(root, now, { ...allFilters, ...patch }).projects);
  assert.deepEqual(view({ project: "A" }).links, [
    { a: 0, b: 1, hosts: ["work", "lab"] },
  ]);
  assert.deepEqual(view({ status: "执行中" }).links, [
    { a: 0, b: 1, hosts: ["lab"] },
  ]);
  assert.equal(view({ status: "异常" }).links.length, 0);
  assert.equal(view({}).stars[0].status, "异常");
  assert.equal(view({}).stars[1].status, "航行中");
  assert.equal(view({ project: "B" }).stars.length, 3);
  assert.deepEqual(constellation([]), { stars: [], links: [] });
});

test("昼夜星图可用作 Paseo 内联图标，小屏可点，项目名不进入 SVG", () => {
  for (let count = 0; count <= starsPerPage; count++) {
    const projects = Array.from({ length: count }, (_, i) => ({
      node: branchRow("k" + i, "<script>示例</script>", "product", [
        session("x", "running"),
      ]),
      echoes: Array.from({ length: 50 }, (_, j) => ({ hostId: j })),
    }));
    const sky = constellation(projects);
    for (const dark of [false, true]) {
      const art = starArt(sky, "k0", chartInk(dark));
      assert.equal(findSvgIconProblem(art), null);
      assert.doesNotMatch(art, /NaN|Infinity|示例/);
      assert.equal(art, starArt(sky, "k0", chartInk(dark)));
    }
    const width = 266;
    for (const star of sky.stars) {
      for (const other of sky.stars) {
        if (star === other) continue;
        assert.ok(
          (Math.abs(star.x - other.x) * width) / 400 >= width * 0.265 ||
            (Math.abs(star.y - other.y) * width) / 400 >= width * 0.19,
        );
      }
    }
  }
});

test("项目与总览分开关联仓库，短编号只在已关联的项目下匹配", () => {
  const original = connectRepo(boardSchema.parse({}), "", "team/base");
  const alpha = connectRepo(original, '["Alpha"]', "Team/A");
  const beta = connectRepo(alpha, '["Beta"]', "team/b");
  assert.equal(linkedRepo(beta, ""), "team/base");
  assert.equal(linkedRepo(beta, '["Alpha"]'), "team/a");
  assert.equal(linkedRepo(beta, '["Beta"]'), "team/b");
  const removed = connectRepo(beta, '["Alpha"]', "");
  assert.equal(linkedRepo(removed, '["Alpha"]'), "");
  assert.equal(linkedRepo(removed, '["Beta"]'), "team/b");
  const sessions = [
    session("x", "input", 4, "test", "跟进 Issue #17，等 PR #19"),
  ];
  assert.equal(issueMentions(sessions).size, 0);
  assert.deepEqual(
    [...issueMentions(sessions, "team/a").keys()],
    ["https://github.com/team/a/issues/17"],
  );
});
