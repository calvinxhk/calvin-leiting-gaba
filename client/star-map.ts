import { stageLabels } from "./stages";
import type { Ink } from "./chart-ink";
import type { RadarProject } from "./radar-data";

// Stable stations on a 400-unit square. Adjacent touch targets stay
// separate even when a six-project chart shrinks to a 320px phone.
const layouts: [number, number][][] = [
  [],
  [[200, 180]],
  [
    [96, 231],
    [304, 125],
  ],
  [
    [185, 64],
    [308, 251],
    [85, 225],
  ],
  [
    [128, 77],
    [314, 129],
    [255, 296],
    [73, 246],
  ],
  [
    [194, 50],
    [318, 145],
    [266, 299],
    [104, 279],
    [71, 116],
  ],
  [
    [193, 47],
    [314, 112],
    [323, 247],
    [200, 309],
    [76, 256],
    [71, 115],
  ],
];
export const starsPerPage = layouts.length - 1;

export function constellation(projects: RadarProject[]) {
  const layout = layouts[projects.length];
  const stars = projects.map((project, index) => {
    const [x, y] = layout[index];
    const { node } = project;
    const status = node.counts.error
      ? "异常"
      : node.need
        ? stageLabels.need
        : node.counts.running
          ? stageLabels.running
          : node.total
            ? stageLabels.finished
            : "空项目";
    const hosts = new Set(project.echoes.map((echo) => echo.hostId));
    return {
      x,
      y,
      project,
      hosts,
      status,
      radius: Math.min(14, 5 + Math.sqrt(node.total) * 1.6),
    };
  });
  const links: { a: number; b: number; hosts: string[] }[] = [];
  stars.forEach(({ hosts }, b) => {
    for (let a = 0; a < b; a++) {
      const common = [...hosts].filter((id) => stars[a].hosts.has(id));
      if (common.length) links.push({ a, b, hosts: common });
    }
  });
  return { stars, links };
}
type Field = ReturnType<typeof constellation>;
export function starColor(status: string, ink: Ink) {
  return status === "异常"
    ? ink.tones.异常
    : status === stageLabels.need
      ? ink.tones.待确认
      : status === stageLabels.running
        ? ink.tones.执行中
        : status === stageLabels.finished
          ? ink.tones.本轮结束
          : ink.soft;
}
const n = (value: number) => Math.round(value * 10) / 10;
const dot = (x: number, y: number, r: number, color: string, opacity: number) =>
  '<circle cx="' +
  n(x) +
  '" cy="' +
  n(y) +
  '" r="' +
  n(r) +
  '" fill="' +
  color +
  '" fill-opacity="' +
  opacity +
  '"/>';
const path = (d: string, color: string, width: number, opacity: number) =>
  '<path d="' +
  d +
  '" stroke="' +
  color +
  '" stroke-width="' +
  width +
  '" stroke-opacity="' +
  opacity +
  '" fill="none"/>';

function sky(ink: Ink) {
  let field = "";
  // Deterministic points of light in three magnitudes. No sampled text or
  // workspace values enter the markup.
  for (let layer = 0; layer < 3; layer++) {
    let dust = "";
    for (let i = 1; i <= (layer + 1) * 37; i++) {
      const x = n(
        200 +
          195 *
            Math.sin(i * 80.2 + layer * 23) *
            Math.sqrt(i / ((layer + 1) * 37)),
      );
      const y = n(
        200 +
          195 *
            Math.cos(i * 80.2 + layer * 23) *
            Math.sqrt(i / ((layer + 1) * 37)),
      );
      dust += "M" + x + " " + y + "h" + (layer === 0 ? 1.8 : 1);
    }
    field += path(
      dust,
      ink.ringEdge,
      layer === 0 ? 1.75 : 1,
      layer === 0 ? 0.75 : 0.45,
    );
  }
  for (const r of [88, 141, 185]) {
    field +=
      '<circle cx="200" cy="200" r="' +
      r +
      '" stroke="' +
      ink.ringEdge +
      '" stroke-opacity="0.18" stroke-width="0.8" fill="none"/>';
  }
  let ticks = "";
  for (let i = 0; i < 90; i++) {
    const angle = (Math.PI * i) / 45;
    const point = (r: number) =>
      n(200 + Math.sin(angle) * r) + " " + n(200 + Math.cos(angle) * r);
    ticks += "M" + point(189) + "L" + point(i % 5 ? 192 : 196);
  }
  field += path(ticks, ink.tick, 0.9, 0.45);
  return field + path("M17 200H383M200 17V383", ink.spoke, 0.7, 0.25);
}
export function starArt({ stars, links }: Field, focus: string, ink: Ink) {
  const active = stars.findIndex((star) => star.project.node.key === focus);
  let art = sky(ink);
  for (const { a, b, hosts } of links) {
    const from = stars[a],
      to = stars[b];
    const bright = active === a || active === b;
    const x = n((from.x + to.x) / 2 + (to.y - from.y) * 0.14);
    const y = n((from.y + to.y) / 2 - (to.x - from.x) * 0.14);
    const d =
      "M" +
      from.x +
      " " +
      from.y +
      " Q" +
      x +
      " " +
      y +
      " " +
      to.x +
      " " +
      to.y;
    const color = bright ? ink.trace : ink.spoke;
    const weight = Math.min(2.6, 0.65 + 0.35 * hosts.length);
    art += path(d, color, weight, bright ? 0.94 : active < 0 ? 0.56 : 0.14);
    if (bright) art += path(d, color, weight + 4, 0.12);
  }
  stars.forEach(({ x, y, status, radius: r, hosts }, i) => {
    const color = starColor(status, ink);
    const picked = active === i;
    for (const [layer, opacity] of [
      [3, 0.04],
      [2.35, 0.075],
      [1.7, 0.14],
      [1.25, 0.25],
      [1, 0.92],
    ])
      art += dot(x, y, r * layer, color, opacity);
    art +=
      dot(x, y, r * 0.68, ink.background, 0.88) + dot(x, y, r * 0.4, color, 1);
    const radius = n(r + 11);
    art +=
      '<circle cx="' +
      x +
      '" cy="' +
      y +
      '" r="' +
      radius +
      '" fill="none" stroke="' +
      color +
      '" stroke-width="' +
      (picked ? 2 : 1) +
      '" stroke-opacity="' +
      (picked ? 1 : 0.52) +
      '"/>';
    const satellites = Math.min(12, hosts.size);
    for (let k = 0; k < satellites; k++) {
      const angle = (2 * Math.PI * k) / satellites + i * 1.2 - 1;
      art += dot(
        x + radius * Math.cos(angle),
        y + radius * Math.sin(angle),
        2.6,
        color,
        1,
      );
    }
    if (picked) {
      const t = radius + 7;
      art += path(
        "M" +
          (x - t - 5) +
          " " +
          y +
          "h9 M" +
          (x + t - 4) +
          " " +
          y +
          "h9 M" +
          x +
          " " +
          (y - t - 5) +
          "v9",
        color,
        2,
        1,
      );
    }
  });
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">' +
    art +
    "</svg>"
  );
}
