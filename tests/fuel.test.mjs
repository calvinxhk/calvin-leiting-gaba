import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents:
      'export * from "./client/fuel-art"; export { toneOf } from "./client/usage"; export { chartInk } from "./client/chart-ink"; export { findSvgIconProblem } from "@getpaseo/plugin";',
    resolveDir: process.cwd(),
  },
  platform: "node",
  bundle: true,
  format: "esm",
  write: false,
});
const {
  bands,
  cellSpan,
  angleAt,
  sweep,
  toneOf,
  litCells,
  fuelFace,
  deckPlan,
  moduleNarrow,
  moduleWide,
  chartInk,
  findSvgIconProblem,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

test("仪表底盘是宿主接受的图形，同一外观只画一次", () => {
  for (const dark of [true, false]) {
    const ink = chartInk(dark);
    for (const face of ["single", "mini", "tiny"]) {
      const svg = fuelFace(ink, face);
      assert.equal(findSvgIconProblem(svg), null, face);
      // The host keeps every distinct drawing, so a face never varies.
      assert.equal(fuelFace(ink, face), svg);
      assert.ok(svg.length < 16_000, face + " " + svg.length);
    }
    assert.notEqual(fuelFace(ink, "tiny"), fuelFace(ink, "single"));
  }
  assert.notEqual(
    fuelFace(chartInk(true), "single"),
    fuelFace(chartInk(false), "single"),
  );
});

test("分段格依次排满四分之三圈，互不重叠", () => {
  for (const band of Object.values(bands)) {
    let previous = angleAt(0);
    for (let index = 0; index < band.cells; index++) {
      const { from, to, middle } = cellSpan(band, index);
      assert.ok(from >= previous - 1e-9, "cell " + index);
      assert.ok(to > from && middle > from && middle < to);
      previous = to;
    }
    assert.ok(previous <= angleAt(1) + 1e-9);
  }
  assert.ok(Math.abs(angleAt(1) - angleAt(0) - sweep) < 1e-9);
  assert.equal(angleAt(0.5), 0);
});

test("余量换成亮格，剩余三成转黄，一成转红", () => {
  assert.deepEqual(litCells(undefined, 40), { full: 0, part: 0 });
  assert.deepEqual(litCells(0, 40), { full: 0, part: 0 });
  // A fraction of a percent left still lights a sliver.
  assert.deepEqual(litCells(0.4, 40), { full: 0, part: 0.35 });
  assert.deepEqual(litCells(50, 40), { full: 20, part: 0 });
  assert.deepEqual(litCells(100, 40), { full: 40, part: 0 });
  assert.deepEqual(litCells(180, 40), { full: 40, part: 0 });
  const { full, part } = litCells(79, 40);
  assert.equal(full, 31);
  assert.ok(Math.abs(part - 0.6) < 1e-6);
  // A sliver of the next cell is not drawn.
  assert.deepEqual(litCells(50.2, 40), { full: 20, part: 0 });
  assert.deepEqual([0, 69, 70, 89, 90, 100].map(toneOf), [
    "ok",
    "ok",
    "warning",
    "warning",
    "danger",
    "danger",
  ]);
  assert.equal(toneOf(undefined), "ok");
  assert.deepEqual(litCells(100 - 90, 40), { full: 4, part: 0 });
});

test("燃料舱按宽度排布：放得下就并排，放不下仪表在上、遥测在下", () => {
  assert.deepEqual(deckPlan(726, 0), {
    beside: false,
    columns: 0,
    module: 0,
    wide: false,
  });
  // A laptop: three gauges fill the row, telemetry goes below.
  const laptop = deckPlan(726, 3);
  assert.deepEqual(
    [laptop.beside, laptop.columns, laptop.wide],
    [false, 3, false],
  );
  assert.equal(laptop.module * 3 + 24, 726);
  // Two plans have room to spell their windows out beside the gauge.
  const pair = deckPlan(726, 2);
  assert.deepEqual([pair.beside, pair.columns, pair.wide], [false, 2, true]);
  // One plan shares the row with the telemetry.
  const single = deckPlan(726, 1);
  assert.deepEqual([single.beside, single.wide], [true, true]);
  assert.ok(single.module >= moduleWide);
  // A wide monitor fits everything on one line.
  const wide = deckPlan(1418, 3);
  assert.deepEqual([wide.beside, wide.columns, wide.wide], [true, 3, true]);
  assert.equal(wide.module, moduleWide);
  // A phone stacks the gauges one per row.
  const phone = deckPlan(358, 3);
  assert.deepEqual([phone.beside, phone.columns, phone.wide], [false, 1, true]);
  assert.equal(phone.module, 358);
  const narrow = deckPlan(288, 2);
  assert.deepEqual([narrow.columns, narrow.wide], [1, false]);
  assert.ok(moduleNarrow < moduleWide);
});
