import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { findSvgIconProblem } from "../node_modules/@getpaseo/plugin/dist/icons.js";

const result = await build({
  stdin: {
    contents: `
      export * as actors from "./client/sky-glyphs";
      export { skyPlate } from "./client/sky-paint";
      export { valleyPlate } from "./client/valley-art";
    `,
    resolveDir: process.cwd(),
  },
  platform: "node",
  bundle: true,
  write: false,
  format: "esm",
});
const { actors, skyPlate, valleyPlate } = await import(
  "data:text/javascript;base64," +
    Buffer.from(result.outputFiles[0].contents).toString("base64")
);

// Each layer goes through Paseo's icon loader separately. A definition in
// the sky, another actor or an earlier render cannot supply a missing fill.
function checkPlate({ svg }) {
  assert.equal(findSvgIconProblem(svg), null);
  assert.doesNotMatch(
    svg,
    /NaN|Infinity|undefined|<image|<animate|<script|href=/i,
  );
  const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const [, id] of svg.matchAll(/url\(#([^)]+)\)/g))
    assert.ok(ids.includes(id), "缺少渐变 " + id);
  for (const [gradient] of svg.matchAll(
    /<linearGradient[^]*?<\/linearGradient>/g,
  )) {
    let previous = -1;
    for (const [, value] of gradient.matchAll(/offset="([^"]+)"/g)) {
      const offset = Number(value);
      assert.ok(offset >= 0 && offset <= 1 && offset > previous);
      previous = offset;
    }
  }
  for (const [, value] of svg.matchAll(/opacity="([^"]+)"/g))
    assert.ok(Number(value) >= 0 && Number(value) <= 1);
}

test("每个状态角色的动静图层都能单独加载，忙碌与休息的剪影可区分", () => {
  for (const actor of Object.values(actors)) checkPlate(actor);
  assert.notEqual(actors.waitingClock.svg, actors.quietClock.svg);
  assert.notEqual(actors.fireball.svg, actors.restingSpark.svg);
});

test("昼夜天空能适应窄屏和宽屏，切走全部主机时为主机名让出纸飞机的位置", () => {
  for (const dark of [false, true]) {
    const paper = dark ? "#101726" : "#f9fdfe";
    for (const width of [220, 298, 320, 430, 768, 1024]) {
      for (const height of [92, 146, 200]) {
        const full = skyPlate(dark, paper, height / width, true);
        const scoped = skyPlate(dark, paper, height / width, false);
        checkPlate(full);
        checkPlate(scoped);
        assert.doesNotMatch(scoped.svg, /stroke-dasharray/);
        assert.match(full.svg, /stroke-dasharray/);
      }
    }
  }
});

test("列表占满时山谷退入雾中，空白足够时露出完整日景或夜景", () => {
  for (const dark of [false, true]) {
    const draw = (space, visible = 1) =>
      valleyPlate(dark, dark ? "#101726" : "#f9fdfe", space, visible);
    for (const visible of [0.25, 0.75, 1, 1.5]) {
      for (const space of [0, 0.01, 0.22, 0.5, 0.99, 1, 1.5])
        checkPlate(draw(Math.min(space, visible), visible));
    }
    assert.match(draw(0, 0.25).svg, /offset="0\.75"[^>]*stop-opacity="1"/);
    assert.match(draw(0).svg, /offset="1"[^>]*stop-opacity="0\.94"/);
    assert.match(draw(0.5).svg, /-fog"/);
    assert.doesNotMatch(draw(1).svg, /-fog"/);
    assert.equal(draw(1).svg, draw(1.5).svg);
  }
});
