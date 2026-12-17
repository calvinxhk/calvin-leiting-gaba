import { test } from "node:test";
import assert from "node:assert/strict";
import { build as bundle } from "esbuild";

const { outputFiles } = await bundle({
  stdin: {
    contents: `
    export * from "./client/fleet-map";
    export { chartInk } from "./client/chart-ink";
    export { build, schema, visibleRoot } from "./client/model";
    export { findSvgIconProblem, PLUGIN_SVG_ICON_MAX_BYTES } from "@getpaseo/plugin";
    `,
    resolveDir: process.cwd(),
  },
  platform: "node",
  bundle: true,
  format: "esm",
  write: false,
});
const {
  fleetMap,
  fleetArt,
  satelliteArt,
  sweepArt,
  spread,
  stationOrbit,
  stationLimit,
  planetLimit,
  satelliteLimit,
  chartInk,
  build,
  schema,
  visibleRoot,
  findSvgIconProblem,
  PLUGIN_SVG_ICON_MAX_BYTES,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

const now = Date.parse("2026-12-15T02:00:00Z");
const minute = 60_000;
const ref = (hostId, id) => ({ hostId, id, key: hostId + ":" + id });

// hosts: [id, label, status]; sessions: [host, project, status, attention]
function fleet(hosts, sessions) {
  const machines = hosts.map(([serverId, label, status = "online"]) => ({
    serverId,
    label,
    status,
  }));
  const folders = new Map();
  const agents = sessions.map(([host, project, status, attention], order) => {
    const key = host + "/" + project;
    if (!folders.has(key))
      folders.set(key, {
        ref: ref(host, "folder" + folders.size),
        projectDisplayName: project,
        directory: "/repo/" + folders.size,
        labels: [],
        name: "folder",
        lastPromptAt: null,
      });
    return {
      workspace: folders.get(key).ref,
      ref: ref(host, "agent-" + order),
      title: "任务" + order,
      provider: "Codex",
      status,
      attentionReason: attention ?? null,
      requiresAttention: !!attention,
      createdAt: new Date(now - 86_400_000).toISOString(),
      lastActivityAt: new Date(now - (order + 1) * minute).toISOString(),
    };
  });
  const config = schema.parse({});
  const root = visibleRoot(
    build(machines, [...folders.values()], agents, config),
    config,
  );
  return { root, machines };
}

const hosts = [
  ["a", "构建机"],
  ["b", "工作站"],
  ["c", "测试机", "connecting"],
  ["x", "归档机", "offline"],
];
const sessions = [
  ["a", "网站", "running"],
  ["a", "网站", "running"],
  ["b", "网站", "idle", "permission"],
  ["a", "工具", "error", "error"],
  ["b", "工具", "idle", "finished"],
  ["a", "只在构建机", "running"],
  ["a", "只在构建机", "closed"],
];

test("星图按主机顺序把主机放在外圈，项目、航线和会话数都对得上", () => {
  const { root, machines } = fleet(hosts, sessions);
  const map = fleetMap(root.children, machines, now);
  assert.equal(map.total, sessions.length);
  assert.deepEqual(
    map.stations.map((s) => [s.label, s.status, s.total]),
    [
      ["构建机", "online", 5],
      ["工作站", "online", 2],
      ["测试机", "connecting", 0],
      ["归档机", "offline", 0],
    ],
  );
  // Hosts sit evenly on one orbit, the first straight up.
  for (const station of map.stations)
    assert.ok(
      Math.abs(Math.hypot(station.x - 200, station.y - 200) - stationOrbit) <
        0.2,
    );
  assert.deepEqual([map.stations[0].x, map.stations[0].y], [200, 40]);
  // A host that is not online is drawn small and counts nothing.
  assert.equal(map.stations[3].r, 8);
  const build0 = map.stations[0];
  assert.equal(build0.need, 1);
  assert.equal(build0.running, 3);
  assert.equal(build0.error, 1);
  assert.equal(build0.projects, 3);

  assert.deepEqual(
    map.planets.map((p) => [p.name, p.total, p.tone]).sort(),
    [
      ["只在构建机", 2, "执行中"],
      ["工具", 2, "异常"],
      ["网站", 3, "待确认"],
    ].sort(),
  );
  // Every session rides exactly one route.
  assert.equal(
    map.routes.reduce((sum, route) => sum + route.count, 0),
    map.total,
  );
  const site = map.routes.filter(
    (route) =>
      route.project === map.planets.find((p) => p.name === "网站").key,
  );
  assert.deepEqual(
    site.map((r) => [r.host, r.count, r.need, r.running]).sort(),
    [
      ["a", 2, 0, 2],
      ["b", 1, 1, 0],
    ],
  );
  // A project on one host leans towards it.
  const solo = map.planets.find((p) => p.name === "只在构建机");
  assert.ok(solo.y < 200 && Math.abs(solo.x - 200) < 60, JSON.stringify(solo));
  // Planets stay inside the host orbit and clear of the core.
  for (const planet of map.planets) {
    const distance = Math.hypot(planet.x - 200, planet.y - 200);
    assert.ok(distance > 40 && distance + planet.r < stationOrbit - 10);
  }
  // Satellites: one per session, most urgent first.
  assert.deepEqual(
    map.planets.find((p) => p.name === "工具").satellites,
    ["异常", "本轮结束"],
  );
  assert.equal(map.hiddenHosts, 0);
  assert.equal(map.hiddenProjects, 0);
});

test("环上的间隔不足时依次推开，不改变先后顺序", () => {
  const angles = [0.1, 0.12, 0.14, 3];
  const placed = spread(angles, 0.5);
  const order = (list) =>
    list
      .map((angle, index) => ({ angle, index }))
      .sort((a, b) => a.angle - b.angle)
      .map(({ index }) => index);
  assert.deepEqual(order(placed.map((a) => (a + 1) % (2 * Math.PI))), [
    0, 1, 2, 3,
  ]);
  const sorted = [...placed].sort((a, b) => a - b);
  for (let i = 0; i < sorted.length; i++) {
    const next = sorted[(i + 1) % sorted.length] + (i + 1 === sorted.length ? 2 * Math.PI : 0);
    assert.ok(next - sorted[i] >= 0.5 - 1e-3, JSON.stringify(sorted));
  }
  // Already wide apart: nothing moves.
  assert.deepEqual(
    spread([0, 2, 4], 0.5).map((a) => Math.round(a * 1000)),
    [0, 2000, 4000],
  );
});

test("主机和项目很多时只画出上限，其余计数说明，图形仍是合规的小文件", () => {
  const many = Array.from({ length: 50 }, (_, i) => [
    "h" + i,
    "主机" + i,
    i % 7 ? "online" : "offline",
  ]);
  const work = [];
  for (let i = 0; i < 4000; i++)
    work.push([
      "h" + ((i * 7) % 50 || 1),
      "项目" + (i % 30),
      ["running", "idle", "error", "closed"][i % 4],
      i % 4 === 2 ? "error" : i % 9 === 0 ? "permission" : null,
    ]);
  const { root, machines } = fleet(many, work);
  const map = fleetMap(root.children, machines, now);
  assert.equal(map.stations.length, stationLimit);
  assert.equal(map.hiddenHosts, 50 - stationLimit);
  // The offline ones go first.
  assert.ok(map.stations.every((s) => s.status === "online"));
  assert.equal(map.planets.length, planetLimit);
  assert.equal(map.hiddenProjects, 30 - planetLimit);
  assert.equal(
    map.planets.reduce((sum, p) => sum + p.total, 0) + map.hiddenSessions,
    map.total,
  );
  for (const planet of map.planets)
    assert.ok(planet.satellites.length <= satelliteLimit);
  for (const dark of [true, false]) {
    const ink = chartInk(dark);
    const focuses = [
      null,
      { kind: "host", key: map.stations[0].id },
      { kind: "project", key: map.planets[0].key },
    ];
    for (const focus of focuses) {
      const svg = fleetArt(map, ink, focus);
      assert.equal(findSvgIconProblem(svg), null);
      assert.ok(
        Buffer.byteLength(svg) < PLUGIN_SVG_ICON_MAX_BYTES,
        String(Buffer.byteLength(svg)),
      );
      assert.ok(!/NaN|undefined|Infinity/.test(svg));
    }
    for (const planet of map.planets) {
      const { svg, side } = satelliteArt(planet, ink);
      assert.equal(findSvgIconProblem(svg), null);
      assert.ok(side > planet.r * 2);
    }
    assert.equal(findSvgIconProblem(sweepArt(ink)), null);
  }
});

test("选中主机时只点亮它的航线，其他航线变暗", () => {
  const { root, machines } = fleet(hosts, sessions);
  const map = fleetMap(root.children, machines, now);
  const ink = chartInk(true);
  const calm = fleetArt(map, ink);
  const lit = fleetArt(map, ink, { kind: "host", key: "b" });
  assert.notEqual(calm, lit);
  // Two routes leave 工作站; each is drawn with a glow and a bright line.
  const bright = lit.match(/stroke-opacity="1" stroke-linecap/g) ?? [];
  assert.ok(bright.length >= 2, String(bright.length));
  assert.ok(lit.includes('stroke-opacity="0.1"'));
  // An empty fleet still draws the sky and the core.
  const empty = fleetMap([], machines, now);
  assert.equal(empty.total, 0);
  assert.equal(empty.planets.length, 0);
  assert.equal(findSvgIconProblem(fleetArt(empty, ink)), null);
});
