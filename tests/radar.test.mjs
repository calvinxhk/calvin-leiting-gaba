import { build as bundle } from "esbuild";
import { test } from "node:test";
import assert from "node:assert/strict";
import { findSvgIconProblem } from "../node_modules/@getpaseo/plugin/dist/icons.js";

const result = await bundle({
  stdin: {
    contents: [
      "model",
      "radar-data",
      "radar-art",
      "radar-labels",
      "radar-links",
      "chart-ink",
    ]
      .map((name) => 'export * from "./client/' + name + '";')
      .join("\n"),
    resolveDir: process.cwd(),
  },
  write: false,
  bundle: true,
  platform: "node",
  format: "esm",
});
const {
  build,
  schema,
  stageCounts,
  visibleRoot,
  radarData,
  projectSignals,
  ages,
  signals,
  lastActive,
  sourceRows,
  linkLayout,
  linkArt,
  dialArt,
  scanArt,
  chartInk,
  projectMarks,
  signalArt,
  polar,
  sectorAt,
  timeLabels,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(result.outputFiles[0].text).toString("base64")
);
const now = Date.parse("2026-11-12T09:30:00Z"),
  hour = 3600000;
const all = { project: "", status: "", age: "", provider: "" };
const sum = (values) =>
  Array.from(values).reduce((left, right) => left + right, 0);

test("按最后活跃时间分圈，时钟偏差、缺失值与四个区间互斥", () => {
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

function sample(question = false) {
  const hosts = ["a", "b", "x"].map((serverId) => ({
    serverId,
    label: serverId,
    status: serverId === "x" ? "offline" : "online",
  }));
  const ref = (hostId, id) => ({ hostId, id, key: hostId + ":" + id });
  const folders = ["a", "b", "a", "x", "a"].map((id, index) => ({
    ref: ref(id, ["first", "first", "other", "cache", "hidden"][index]),
    projectDisplayName: ["共享", "共享", "其他", "缓存", "隐藏"][index],
    directory: "/repo/" + index,
    labels: [],
    name: "folder",
    lastPromptAt: new Date(now).toISOString(),
  }));
  const sessions = [
    [0, 0.25, "running", "permission", "A"],
    [1, 1, "error", null, "B"],
    [0, 5, "running", null, "A"],
    [0, 25, "idle", "finished", "B"],
    [2, 7, "idle", null, " "],
    [2, null, "closed", null, "A"],
    [3, 0.25, "running", null, "B"],
    [4, 0.25, "running", null, "A"],
  ].map(([index, age, status, attentionReason, provider], order) => ({
    workspace: folders[index].ref,
    ref: ref(folders[index].ref.hostId, "agent-" + order),
    title: "任务" + order,
    provider,
    status,
    attentionReason,
    requiresAttention: !!attentionReason,
    activity:
      question && order === 2
        ? { request: "question", working: true, hasPrompt: true }
        : undefined,
    lastActivityAt:
      age === null ? null : new Date(now - hour * age).toISOString(),
  }));
  const config = schema.parse({
    projectVisibility: { [JSON.stringify(["隐藏"])]: false },
  });
  return visibleRoot(
    build(hosts, folders, [...sessions, ...sessions], config),
    config,
  );
}

test("运行中的已读提问只计为待回答，雷达、立体图和待应答总数一致", () => {
  const root = sample(true);
  const waiting = radarData(root, now, { ...all, status: "待处理" });
  const question = radarData(root, now, { ...all, status: "待回答" });
  assert.equal(waiting.sessions.length, 3);
  assert.equal(waiting.sessions.length, root.need);
  assert.equal(waiting.summary.counts.running, 0);
  assert.equal(question.sessions.length, 1);
  assert.equal(question.sessions[0].name, "任务2");
  assert.equal(question.summary.counts.input, 1);
  assert.equal(projectSignals(question.projects[0].node)["待回答"], 1);
  assert.equal(question.signalCounts.get("执行中"), 0);
  assert.equal(waiting.waiting.name, "任务2");
});

test("已靠港合并已结束和待命，细分筛选仍能定位休眠或空闲的会话", () => {
  const root = sample();
  const summary = stageCounts(root);
  const view = (status) => radarData(root, now, { ...all, status });
  const settled = view("已靠港");
  assert.equal(settled.sessions.length, summary.finished);
  assert.equal(settled.summary.counts.closed, 1);
  assert.equal(settled.summary.counts.idle, 1);
  assert.equal(settled.summary.counts.finished, 1);
  assert.equal(view("本轮结束").sessions.length, 1);
  assert.equal(view("空闲 / 休眠").sessions.length, 2);
  assert.equal(
    view("执行中").sessions.length +
      view("待处理").sessions.length +
      settled.sessions.length,
    root.total,
  );
});

test("雷达、摘要、状态和时间都来自同一份可见会话，工作区提示不计为活跃", () => {
  const root = sample(),
    data = radarData(root, now, all);
  assert.equal(root.total, 6);
  assert.equal(data.sessions.length, data.summary.total);
  assert.equal(data.summary.total, root.total);
  assert.equal(data.workspaceCount, 3);
  assert.equal(data.providerCount, 3);
  assert.equal(data.machineCount, 2);
  assert.equal(data.recent, 1);
  assert.equal(data.waiting.name, "任务1");
  assert.deepEqual([...data.signalCounts.values()], [0, 1, 1, 1, 1, 2]);
  assert.deepEqual([...data.ageCounts.values()], [1, 2, 1, 1, 1]);
  const shared = data.projects.find(({ node }) => node.name === "共享");
  assert.equal(shared.hostCount, 2);
  assert.deepEqual(shared.periods, [1, 2, 0, 1, 0]);
  for (const [index, period] of ages.entries()) {
    assert.equal(
      sum(data.projects.map((project) => project.periods[index])),
      data.ageCounts.get(period),
    );
  }
  assert.equal(shared.latest, "15 分钟前");
  assert.deepEqual(
    data.sessions.slice(0, 2).map((row) => row.name),
    ["任务0", "任务1"],
  );
  assert.equal(
    sum(
      projectMarks(data.projects)
        .flat()
        .map((dot) => dot.count),
    ),
    5,
  );
});

test("状态、时间、项目、提供方取交集，筛选按钮保留同维度其他选项的可用数量", () => {
  const root = sample(),
    project = JSON.stringify(["共享"]);
  const attention = radarData(root, now, { ...all, project, status: "待处理" });
  assert.equal(attention.sessions.length, 2);
  assert.deepEqual([...attention.ageCounts.values()], [1, 1, 0, 0, 0]);
  assert.deepEqual([...attention.signalCounts.values()], [0, 1, 1, 1, 1, 0]);
  const query = { project, status: "异常", age: ages[1], provider: "B" };
  const narrow = radarData(root, now, query);
  assert.deepEqual(
    narrow.sessions.map((row) => row.name),
    ["任务1"],
  );
  assert.equal(narrow.recent, 0);
  assert.deepEqual(narrow.projects[0].periods, [0, 1, 0, 0, 0]);
  assert.equal(narrow.summary.need, 1);
  const noHits = radarData(root, now, { ...query, provider: "A" });
  assert.equal(noHits.sessions.length, 0);
  assert.equal(noHits.projects[0].node.key, project);
  assert.equal(noHits.signalCounts.get("执行中"), 1);
  assert.equal(
    radarData(root, now, { ...all, status: "待确认", age: ages[4] }).projects
      .length,
    0,
  );
  assert.equal(
    radarData(root, now, { ...all, age: ages[4] }).sessions[0].name,
    "任务5",
  );
  assert.equal(
    radarData(root, now, { ...all, project: "已删除" }).sessions.length,
    6,
  );
});

test("每个扇区编号与标记均能反解回项目，圆心和角落不会误选", () => {
  for (const length of [1, 2, 3, 4, 5, 6]) {
    const projects = Array.from({ length }, () => ({
      echoes: ages
        .slice(0, 4)
        .flatMap((age) =>
          signals.map((signal) => ({ age, signal, time: now })),
        ),
    }));
    const marks = projectMarks(projects);
    for (let index = 0; index < length; index++) {
      const rim = polar((2 * Math.PI * (index + 0.5)) / length, 180);
      for (const point of [rim, ...marks[index]])
        assert.equal(sectorAt(point.x, point.y, 400, length), index);
    }
  }
  for (const [x, y] of [
    [0, 0],
    [400, 400],
    [200, 200],
    [215, 215],
    [400, 0],
  ])
    assert.equal(sectorAt(x, y, 400, 6), -1);
  assert.equal(sectorAt(310, 200, 400, 0), -1);
});

test("稀疏数据的时间标签留在所属扇区，互不遮挡", () => {
  const groups = projectMarks(radarData(sample(), now, all).projects);
  for (const size of [190, 248, 390]) {
    const labels = timeLabels(groups, size, now);
    assert.ok(labels.length > 0);
    for (const [i, { rect, index }] of labels.entries()) {
      assert.equal(
        sectorAt(
          rect.left + rect.width / 2,
          rect.top + rect.height / 2,
          size,
          groups.length,
        ),
        index,
      );
      for (const { rect: other } of labels.slice(i + 1)) {
        assert.ok(
          rect.left >= other.left + other.width ||
            other.left >= rect.left + rect.width ||
            rect.top >= other.top + other.height ||
            other.top >= rect.top + rect.height,
        );
      }
      for (const dot of groups.flat()) {
        const x = (dot.x * size) / 400,
          y = (dot.y * size) / 400;
        assert.ok(
          x < rect.left ||
            x > rect.left + rect.width ||
            y < rect.top ||
            y > rect.top + rect.height,
        );
      }
    }
  }
});

function many(count) {
  return Array.from({ length: 6 }, (_, index) => ({
    node: { key: "<unsafe>" + index, total: count + index },
    echoes: Array.from({ length: count + index }, (_, i) => ({
      hostId: "h" + (i % 12),
      provider: "p" + (i % 7),
      age: ages[i % 4],
      signal: signals[Math.floor(i / 4) % signals.length],
      time: now - i * 1000,
    })),
  }));
}
function checkIcon(svg) {
  assert.equal(findSvgIconProblem(svg), null);
  assert.doesNotMatch(svg, /NaN|Infinity|unsafe/);
}

test("一万余会话在盘上只合并同时间段同状态的点，图形通过 Paseo 的大小与内容校验", () => {
  const inks = [chartInk(true), chartInk(false)];
  for (const ink of inks) checkIcon(scanArt(ink));
  for (const projects of [many(2200), many(27), many(1), []]) {
    const marks = projectMarks(projects);
    for (const ink of inks) {
      checkIcon(dialArt(projects, projects[0]?.node.key, ink));
      checkIcon(signalArt(marks, -1, ink));
      checkIcon(signalArt(marks, 0, ink));
    }
    for (const [index, points] of marks.entries()) {
      for (const age of ages.slice(0, 4))
        for (const kind of signals) {
          const count = projects[index].echoes.filter(
            (echo) => echo.age === age && echo.signal === kind,
          ).length;
          const byBand = points.filter(
            (dot) =>
              dot.kind === kind &&
              Math.floor((Math.hypot(dot.x - 200, dot.y - 200) - 41) / 32) ===
                ages.indexOf(age),
          );
          assert.equal(sum(byBand.map((dot) => dot.count)), count);
        }
    }
  }
  const dense = projectMarks(many(2200));
  assert.equal(timeLabels(dense, 390, now).length, 0);
  assert.equal(dense.flat().length, 6 * 4 * signals.length);
});

test("主机和提供方连线保留折叠来源的所有会话，两端总数与每条带宽一致", () => {
  for (const projects of [
    many(2200),
    many(5),
    radarData(sample(), now, all).projects,
    [],
  ]) {
    for (const kind of ["主机", "提供方"]) {
      const rows = sourceRows(projects, kind, new Map([["a", "主机甲"]]));
      const totals = projects.map(({ node }) => node.total);
      const layout = linkLayout(rows, totals, 52);
      assert.equal(layout.total, sum(totals));
      assert.equal(sum(rows.map((row) => row.total)), layout.total);
      if (layout.total > 1000) {
        assert.equal(rows.length, 6);
        assert.equal(rows.at(-1).combined, kind === "主机" ? 7 : 2);
      }
      for (const [target, count] of totals.entries())
        assert.equal(sum(rows.map((row) => row.parts[target])), count);
      for (const [side, ports] of [
        ["source", layout.left],
        ["target", layout.right],
      ]) {
        for (const [index, port] of ports.entries()) {
          assert.ok(
            port.height >= 52 - 1e-5 &&
              port.top + port.height <= layout.height + 1e-5,
          );
          const lines = layout.paths.filter((path) => path[side] === index);
          assert.ok(
            Math.abs(
              sum(lines.map((line) => line.thickness)) - port.thickness,
            ) < 1e-5,
          );
        }
      }
      for (const dark of [true, false]) {
        const { threads } = chartInk(dark);
        checkIcon(linkArt(layout, 112, -1, -1, threads));
        checkIcon(linkArt(layout, 632, 0, 1, threads));
      }
    }
  }
});

test("没有会话的项目不占雷达扇区，全部为空时仍保留项目", () => {
  const hosts = [{ serverId: "a", label: "a", status: "online" }];
  const ref = (hostId, id) => ({ hostId, id, key: hostId + ":" + id });
  const folder = (id, name) => ({
    ref: ref("a", id),
    projectDisplayName: name,
    directory: "/repo/" + id,
    labels: [],
    name: "folder",
    lastPromptAt: null,
  });
  const folders = [folder("busy", "忙"), folder("quiet", "空")];
  const session = {
    workspace: folders[0].ref,
    ref: ref("a", "s"),
    title: "任务",
    provider: "A",
    status: "running",
    attentionReason: null,
    requiresAttention: false,
    lastActivityAt: new Date(now).toISOString(),
  };
  const config = schema.parse({});
  const root = visibleRoot(build(hosts, folders, [session], config), config);
  assert.equal(root.children.length, 2);
  assert.deepEqual(
    radarData(root, now, all).projects.map(({ node }) => node.name),
    ["忙"],
  );
  const empty = visibleRoot(build(hosts, folders, [], config), config);
  assert.ok(empty.children.length > 0);
  assert.equal(
    radarData(empty, now, all).projects.length,
    empty.children.length,
  );
});
