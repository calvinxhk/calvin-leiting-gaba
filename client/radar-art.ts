import {
  ages,
  needsAction,
  signals,
  type RadarProject,
  type Signal,
} from "./radar-data";

import type { Ink } from "./chart-ink";

// All paths are computed locally. No host, session or project text enters SVG.
export const turn = 2 * Math.PI;
const round = (value: number) => Math.round(value * 10) / 10;
export function polar(angle: number, radius: number) {
  return {
    x: round(200 + Math.sin(angle) * radius),
    y: round(200 - Math.cos(angle) * radius),
  };
}

export function sectorAt(x: number, y: number, size: number, count: number) {
  if (!size || !count) return -1;
  const dx = x / size - 0.5,
    dy = y / size - 0.5;
  const distance = Math.hypot(dx, dy);
  if (distance < 0.105 || distance > 0.5) return -1;
  const angle = (Math.atan2(dx, -dy) + turn) % turn;
  return Math.floor((angle / turn) * count);
}

function point(angle: number, radius: number) {
  const { x, y } = polar(angle, radius);
  return x + " " + y;
}
function arc(start: number, end: number, radius: number) {
  return (
    "M" +
    point(start, radius) +
    " A" +
    radius +
    " " +
    radius +
    " 0 " +
    Number(end - start > Math.PI) +
    " 1 " +
    point(end, radius)
  );
}

function vector(paths: string) {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">' +
    paths +
    "</svg>"
  );
}

function grid(ink: Ink) {
  const ticks = [0, 1]
    .map((major) => {
      const paths: string[] = [];
      for (let index = 0; index < 120; index++) {
        if (Number(index % 5 === 0) !== major) continue;
        const angle = (turn * index) / 120;
        paths.push(
          "M" + point(angle, major ? 181 : 185) + "L" + point(angle, 189),
        );
      }
      return (
        '<path d="' +
        paths.join("") +
        '" stroke="' +
        ink.tick +
        '" stroke-opacity="' +
        (major ? 0.64 : 0.27) +
        '"/>'
      );
    })
    .join("");
  const rings = [169, 137, 105, 73, 41]
    .map(
      (radius, index) =>
        '<circle cx="200" cy="200" r="' +
        radius +
        '" fill="' +
        ink.ring +
        '" fill-opacity=".065" stroke="' +
        ink.ringEdge +
        '" stroke-opacity="' +
        (index ? 0.37 : 0.66) +
        '" ' +
        (index && index < 4 ? 'stroke-dasharray="3 4"' : "") +
        "/>",
    )
    .join("");
  return ticks + rings;
}
// The dial's rings and ticks only change with the appearance.
const backgrounds = new WeakMap<Ink, string>();
function background(ink: Ink) {
  let art = backgrounds.get(ink);
  if (!art) backgrounds.set(ink, (art = grid(ink)));
  return art;
}

export const scanArt = (ink: Ink) =>
  vector(
    Array.from(
      { length: 24 },
      (_, index) =>
        '<path d="' +
        arc((index - 24) * 0.042, (index - 23) * 0.042 + 0.001, 168) +
        'L200 200Z" fill="' +
        ink.trace +
        '" fill-opacity="' +
        (index * 0.008).toFixed(3) +
        '"/>',
    ).join("") +
      '<path d="M200 200V32" stroke="' +
      ink.trace +
      '" stroke-width="1.7" stroke-opacity=".82"/>',
  );

export type Blip = {
  kind: Signal;
  count: number;
  x: number;
  y: number;
  time?: number;
};

// A busy sector is sampled by grouping only identical status/age pairs.
// Every group stays visible and totals are exact even when the plot is dense.
export function blips(project: RadarProject, index: number, groups: number) {
  const span = turn / groups;
  const dots: Blip[] = [];
  for (let band = 0; band < 4; band++) {
    const radius = 57 + band * 32;
    const slots = Math.min(
      Math.floor(42 / groups),
      Math.floor((span * (radius - 7.5)) / 17) * 2,
    );
    const members = project.echoes.filter((echo) => echo.age === ages[band]);
    const points = signals.flatMap((kind) => {
      const matches = members.filter((echo) => echo.signal === kind);
      if (!matches.length) return [];
      return members.length > slots
        ? [
            {
              kind,
              count: matches.length,
              time: matches.length === 1 ? matches[0].time : undefined,
            },
          ]
        : matches.map(({ time }) => ({ kind, count: 1, time }));
    });
    // Stagger adjacent tracks only when a single track is too crowded.
    const crowded = points.length * 22 > span * radius;
    points.forEach((sample, order) => {
      const offset =
        points.length === 1
          ? 0.38 + ((index + 2 * band) % 3) * 0.12
          : (order + 0.5) / points.length;
      const angle = span * (index + offset);
      const lane = !crowded ? 0 : order % 2 ? 7.5 : -7.5;
      dots.push({ ...sample, ...polar(angle, radius + lane) });
    });
  }
  return dots;
}

function mark({ x, y, kind, count }: Blip, sparse: boolean, ink: Ink) {
  const color = ink.tones[kind];
  const size = count === 1 ? (sparse ? 6 : 4.5) : 6.4;
  const halo = sparse || kind === "执行中" || needsAction(kind);
  const circle = 'cx="' + x + '" cy="' + y + '"';
  const outer =
    halo || count > 1
      ? "<circle " +
        circle +
        ' r="' +
        (size + 4) +
        '" fill="' +
        color +
        '" fill-opacity=".16"/>'
      : "";
  const core = needsAction(kind)
    ? '<rect x="' +
      round(x - size) +
      '" y="' +
      round(y - size) +
      '" width="' +
      size * 2 +
      '" height="' +
      size * 2 +
      '" rx="1.5" ' +
      (kind === "待回答"
        ? 'fill="none" stroke-width="2.5" stroke="'
        : 'fill="') +
      color +
      '" ' +
      (kind === "待确认" || kind === "待回答"
        ? 'transform="rotate(45 ' + x + " " + y + ')"'
        : "") +
      "/>"
    : "<circle " +
      circle +
      ' r="' +
      size +
      '" ' +
      (kind === "空闲 / 休眠"
        ? 'fill="none" stroke="' + color + '" stroke-width="1.6"'
        : 'fill="' + color + '"') +
      "/>";
  return (
    outer +
    core +
    (count > 1
      ? "<circle " + circle + ' r="8.5" stroke="' + color + '" fill="none"/>'
      : "")
  );
}

export function dialArt(projects: RadarProject[], highlight: string, ink: Ink) {
  const span = turn / Math.max(1, projects.length);
  const sectors = projects
    .map(({ node }, index) => {
      const start = span * index,
        end = start + span;
      const selected = node.key === highlight;
      return (
        (selected
          ? '<path d="' +
            arc(start + 0.002, end - 0.002, 169) +
            'L200 200Z" fill="' +
            ink.trace +
            '" fill-opacity=".12"/>'
          : "") +
        '<path d="' +
        arc(start + 0.025, end - 0.025, 175) +
        '" stroke="' +
        (selected ? ink.trace : ink.sector) +
        '" stroke-width="' +
        (selected ? 4 : 2) +
        '" stroke-opacity="' +
        (selected ? 1 : 0.58) +
        '" fill="none"/>' +
        '<path d="M' +
        point(start, 41) +
        "L" +
        point(start, 173) +
        '" stroke="' +
        ink.spoke +
        '" stroke-opacity=".45"/>'
      );
    })
    .join("");
  return vector(background(ink) + sectors);
}

export function projectMarks(projects: RadarProject[]) {
  return projects.map((project, index) =>
    blips(project, index, projects.length),
  );
}

export function signalArt(groups: Blip[][], selected: number, ink: Ink) {
  const sparse = groups.reduce((total, marks) => total + marks.length, 0) <= 10;
  return vector(
    groups
      .map(
        (marks, index) =>
          '<g opacity="' +
          (selected < 0 || selected === index ? 1 : 0.24) +
          '">' +
          marks.map((dot) => mark(dot, sparse, ink)).join("") +
          "</g>",
      )
      .join(""),
  );
}
