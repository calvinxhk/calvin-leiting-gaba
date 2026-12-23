import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { findSvgIconProblem } from "@getpaseo/plugin";

const { outputFiles } = await build({
  stdin: {
    contents: [
      'export * from "./client/workline-art";',
      'export * from "./client/workline-model";',
      'export * from "./client/themes";',
      'export * from "./client/chart-ink";',
      'export { worklineIcon } from "./client/header-buttons";',
      'export { namedRequest } from "./server/naming";',
      'export { namingSettings } from "./shared/naming";',
    ].join("\n"),
    resolveDir: process.cwd(),
  },
  write: false,
  bundle: true,
  platform: "node",
  format: "esm",
});
const {
  worklineMap,
  worklineArt,
  orbitOf,
  craftLimit,
  workline,
  orbitThemes,
  chartInk,
  worklineIcon,
  namedRequest,
  namingSettings,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

test("命名钩子：未填名称时不再用首条消息命名，显式名称和 Paseo 模式保持原样", () => {
  const source = { kind: "worktree", cwd: "/repo", action: "branch-off" };
  const prompted = {
    source,
    firstAgentContext: { prompt: "Release 点点 1.0.9 version bump" },
  };
  assert.deepEqual(namedRequest(prompted, "own"), { source });
  // A blank title is no name; the message still stays out of it.
  assert.deepEqual(namedRequest({ ...prompted, title: "  " }, "own"), {
    source,
    title: "  ",
  });
  assert.equal(namedRequest({ ...prompted, title: "2.0" }, "own"), undefined);
  assert.equal(namedRequest({ source }, "own"), undefined);
  assert.equal(namedRequest(prompted, "paseo"), undefined);
  // With no project there is no branch or folder name to fall back on.
  const managed = { ...prompted, source: { kind: "managed_directory" } };
  const named = namedRequest(managed, "own");
  assert.match(named.title, /^从头开始 /);
  assert.equal(named.firstAgentContext, undefined);
  assert.equal(namedRequest(managed, "paseo"), undefined);
  // The setting defaults to the user naming workspaces.
  assert.deepEqual(namingSettings.schema.parse({}), { workspace: "own" });
  assert.equal(namingSettings.scope, "host");
});

const now = Date.parse("2026-12-18T12:00:00Z");
const hour = 3_600_000;
const craft = (key, signal, hoursAgo) => ({
  key,
  signal,
  time: now - hoursAgo * hour,
});

test("航迹图：按最近活动分三条轨道，待处理和航行中优先上图，超过上限给出数量", () => {
  assert.equal(orbitOf(now - hour, now), 0);
  assert.equal(orbitOf(now - 30 * hour, now), 1);
  assert.equal(orbitOf(now - 200 * hour, now), 2);
  assert.equal(orbitOf(0, now), 2);
  const { bodies, hidden } = worklineMap(
    [
      craft("a", "执行中", 1),
      craft("b", "待回答", 50),
      craft("c", "本轮结束", 300),
      craft("d", "空闲 / 休眠", 2),
    ],
    now,
  );
  assert.equal(hidden, 0);
  const at = Object.fromEntries(bodies.map((body) => [body.key, body]));
  assert.deepEqual(
    ["a", "b", "c", "d"].map((key) => at[key].orbit),
    [0, 1, 2, 0],
  );
  // Two crafts on one orbit sit on opposite sides of the station.
  const [x1, y1] = [at.a.x - 200, at.a.y - 200];
  const [x2, y2] = [at.d.x - 200, at.d.y - 200];
  assert.ok(Math.abs(x1 + x2) < 1 && Math.abs(y1 + y2) < 1);
  assert.ok(at.b.r > at.a.r);

  const many = Array.from({ length: craftLimit + 8 }, (_, k) =>
    craft("idle" + k, "空闲 / 休眠", k),
  );
  many.push(craft("late", "待确认", 9999));
  const crowded = worklineMap(many, now);
  assert.equal(crowded.bodies.length, craftLimit);
  assert.equal(crowded.hidden, 9);
  assert.ok(crowded.bodies.some((body) => body.key === "late"));
  for (const dark of [true, false]) {
    const svg = worklineArt(crowded.bodies, chartInk(dark));
    assert.equal(findSvgIconProblem(svg), null);
    assert.ok(svg.length < 40_000);
  }
  assert.equal(findSvgIconProblem(worklineIcon.svg), null);
});

test("工作线数据：按主机和 ID 定位，隐藏后台助手，待处理在前，计数互斥", () => {
  const ref = (hostId, id) => ({ hostId, id, key: hostId + "/" + id });
  const ws = [
    { ref: ref("mini", "w1"), title: "2.0", directory: "/r" },
    { ref: ref("lab", "w1"), title: "同 ID 另一台", directory: "/r" },
  ];
  const agent = (id, fields) => ({
    ref: ref("mini", id),
    workspace: ref("mini", "w1"),
    title: id,
    status: "idle",
    attentionReason: null,
    requiresAttention: false,
    createdAt: new Date(now - 5 * hour).toISOString(),
    lastActivityAt: new Date(now - hour).toISOString(),
    backgroundWork: { count: 0 },
    ...fields,
  });
  const agents = [
    agent("done", { lastActivityAt: new Date(now).toISOString() }),
    agent("busy", { status: "running" }),
    agent("broken", { status: "error" }),
    agent("helper", { background: true, status: "running" }),
    { ...agent("elsewhere"), workspace: ref("lab", "w1") },
  ];
  const line = workline(ws, agents, "mini", "w1");
  assert.equal(line.workspace, ws[0]);
  assert.deepEqual(
    line.legs.map((leg) => leg.name),
    ["broken", "busy", "done"],
  );
  assert.deepEqual(line.counts, { running: 1, need: 1, finished: 1, all: 3 });
  assert.equal(line.last, now);
  assert.equal(workline(ws, agents, "mini", "missing"), undefined);

  const preview = agent("preview", {
    backgroundWork: { count: 1 },
    activity: {
      status: "idle",
      hasPrompt: true,
      working: false,
      jobs: [{ service: "preview" }],
    },
  });
  const helper = agent("helper", {
    background: true,
    status: "running",
    parentAgentId: "preview",
  });
  const withPreview = (child) =>
    workline(ws, [preview, child], "mini", "w1").legs;
  assert.deepEqual(
    withPreview(helper).map((leg) => leg.state),
    ["running"],
  );
  assert.equal(withPreview({ ...helper, status: "idle" })[0].state, "finished");
});

// WCAG relative luminance, so the themes are checked the same way a reader
// would measure them.
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

test("星港主题：深空与晨港各一套，文字在各层底色上都可读", () => {
  assert.deepEqual(
    orbitThemes.map((theme) => [theme.id, theme.appearance]),
    [
      ["deep-space", "dark"],
      ["harbour-dawn", "light"],
    ],
  );
  for (const { name, colors } of orbitThemes) {
    assert.ok(name.startsWith("星港 · "));
    for (const value of Object.values(colors))
      assert.match(value, /^#[0-9A-F]{6}$/);
    const papers = [
      colors.background,
      colors.raised,
      colors.control,
      colors.sidebar,
      colors.sidebarHover,
      colors.sidebarSelected,
      colors.surface3,
    ];
    for (const paper of papers) {
      assert.ok(contrast(colors.foreground, paper) >= 7, name + " " + paper);
      assert.ok(contrast(colors.mutedForeground, paper) >= 4.5, name + paper);
    }
    for (const paper of [colors.background, colors.raised, colors.sidebar])
      assert.ok(contrast(colors.foregroundExtraMuted, paper) >= 4.5, name);
    assert.ok(contrast(colors.accent, colors.background) >= 4.5, name);
    assert.ok(contrast(colors.border, colors.background) >= 1.3, name);
  }
});
