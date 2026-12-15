import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { findSvgIconProblem } from "../node_modules/@getpaseo/plugin/dist/icons.js";

const { outputFiles } = await build({
  stdin: {
    contents:
      'export * from "./client/city-art"; export { chartInk } from "./client/chart-ink";',
    resolveDir: process.cwd(),
  },
  write: false,
  bundle: true,
  platform: "node",
  format: "esm",
});
const { cityScene, cityHit, initialAngle, minZoom, maxZoom, chartInk } =
  await import(
    "data:text/javascript;base64," +
      Buffer.from(outputFiles[0].text).toString("base64")
  );

const night = chartInk(true);

function project(total, index) {
  const unit = Math.floor(total / 7);
  return {
    node: {
      total,
      key: "project" + index,
      name: '<unsafe-project & "name">',
      counts: {
        running: total - 6 * unit,
        input: unit,
        finished: unit,
        permission: unit,
        error: unit,
        idle: unit,
        closed: unit,
      },
    },
  };
}

test("手机上的空项目只有底座，柱高与总数成比例，编号可选中对应项目", () => {
  const totals = [1, 0, 19, 2];
  const projects = totals.map(project);
  const scene = cityScene(projects, 319, 203, initialAngle, 100, "", night);
  const heights = [];
  for (const tile of scene.tiles) {
    const { index, center, roof } = tile;
    heights[index] = center.y - roof.y;
    assert.equal(cityHit(scene.tiles, roof.x, roof.y), index);
    assert.equal(cityHit(scene.tiles, center.x, center.y), index);
    assert.equal(tile.faces.at(-1).length === 8, !totals[index]);
  }
  assert.ok(heights[0] > 0);
  assert.equal(heights[1], 0);
  assert.ok(Math.abs(heights[2] / heights[0] - 19) < 1e-6);
  assert.ok(Math.abs(heights[3] / heights[0] - 2) < 1e-6);
  assert.equal(cityHit(scene.tiles, 0, 0), -1);
  assert.equal(cityHit(scene.tiles, NaN, NaN), -1);
  const active = cityScene(
    projects,
    319,
    203,
    initialAngle,
    100,
    "project2",
    night,
  );
  assert.notEqual(active.svg, scene.svg);
  assert.deepEqual(active.tiles, scene.tiles);
});

test("正视、侧视和跨越各象限时，底座、分层和柱顶始终有界且命中同一编号", () => {
  for (let count = 1; count <= 9; count++) {
    const projects = Array.from({ length: count }, (_, index) =>
      project(index % 3 === 0 ? 0 : index === 1 ? 10000 : 17, index),
    );
    const [width, height] = count <= 4 ? [266, 168] : [440, 318];
    for (const zoom of [minZoom, 100, maxZoom]) {
      for (let degrees = -180; degrees <= 180; degrees += 5) {
        const angle = (degrees * Math.PI) / 180;
        const { tiles, svg } = cityScene(
          projects,
          width,
          height,
          angle,
          zoom,
          "project3",
          night,
        );
        assert.equal(tiles.length, count);
        assert.equal(findSvgIconProblem(svg), null);
        assert.doesNotMatch(
          svg,
          /NaN|Infinity|undefined|unsafe-project|transform=|<text/,
        );
        for (const { index, faces, roof } of tiles) {
          assert.equal(
            cityHit(tiles, roof.x, roof.y),
            index,
            JSON.stringify({ count, index, degrees, zoom }),
          );
          for (const face of faces)
            for (const point of face) {
              assert.ok(point.x >= 0 && point.x <= width);
              assert.ok(point.y >= 0 && point.y <= height);
            }
        }
      }
    }
  }
});

test("上层与下层、顶面与可见侧面直接共用顶点，复杂度不随会话数增长", () => {
  const scene = (count) =>
    cityScene(
      Array.from({ length: 9 }, (_, index) => project(count, index)),
      690,
      490,
      initialAngle,
      maxZoom,
      "project3",
      night,
    );
  const dense = scene(70000);
  assert.equal(dense.svg, scene(7).svg);
  assert.equal(findSvgIconProblem(dense.svg), null);
  for (const tile of dense.tiles) {
    const deck = tile.faces.findIndex((face) => face.length === 8);
    const walls = tile.faces.slice(deck + 1, -1);
    const roof = tile.faces.at(-1);
    assert.equal(walls.length, 12);
    for (let index = 0; index < walls.length; index++) {
      const wall = walls[index],
        above = walls[index + 2] ?? roof;
      assert.ok(above.includes(wall[2]) && above.includes(wall[3]));
    }
  }
});

test("图表未测量、列表为空时跳过绘图，重叠区域按前后顺序选择", () => {
  assert.equal(cityScene([], 300, 190, 0, 100, "", night), null);
  assert.equal(cityScene([project(1, 0)], 0, 0, 0, 100, "", night), null);
  assert.equal(cityScene([project(1, 0)], 300, 190, NaN, 100, "", night), null);
  const scene = cityScene([project(0, 0)], 300, 190, 0, 100, "", night);
  const tile = scene.tiles[0];
  assert.equal(
    cityHit([tile, { ...tile, index: 1 }], tile.roof.x, tile.roof.y),
    1,
  );
});

test("浅色立体图换用白昼配色，几何与命中区域和深色一致", () => {
  const projects = [project(14, 0), project(0, 1), project(21, 2)];
  const draw = (ink) =>
    cityScene(projects, 319, 203, initialAngle, 100, "project2", ink);
  const dark = draw(night);
  const day = draw(chartInk(false));
  assert.equal(findSvgIconProblem(day.svg), null);
  assert.deepEqual(day.tiles, dark.tiles);
  assert.notEqual(day.svg, dark.svg);
  for (const color of [night.deck, night.ground, night.shadow])
    assert.doesNotMatch(day.svg, new RegExp(color, "i"));
});
