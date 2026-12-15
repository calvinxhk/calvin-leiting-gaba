import type { Ink } from "./chart-ink";
import { projectSignals, signals, type RadarProject } from "./radar-data";

export const initialAngle = 0.65;
export const minZoom = 70;
export const maxZoom = 120;
type Point = { x: number; y: number };
type Tile = {
  index: number;
  center: Point;
  roof: Point;
  faces: Point[][];
};

const round = (value: number) => Math.round(value * 10) / 10;
const coord = (point: Point) => round(point.x) + " " + round(point.y);
const loop = (points: Point[]) => "M" + points.map(coord).join("L") + "Z";
const path = (shape: string, fill: string, stroke = fill, weight = 0.5) =>
  '<path d="' +
  shape +
  '" fill="' +
  fill +
  '" stroke="' +
  stroke +
  '" stroke-width="' +
  weight +
  '" stroke-linejoin="round"/>';

function shade(color: string, amount: number, toward: string) {
  const channels = [1, 3, 5].map((start) => {
    const light = parseInt(color.slice(start, start + 2), 16);
    const dark = parseInt(toward.slice(start, start + 2), 16);
    return Math.round(light + (dark - light) * amount)
      .toString(16)
      .padStart(2, "0");
  });
  return "#" + channels.join("");
}

const platform = [
  [-0.35, -0.43],
  [0.35, -0.43],
  [0.43, -0.35],
  [0.43, 0.35],
  [0.35, 0.43],
  [-0.35, 0.43],
  [-0.43, 0.35],
  [-0.43, -0.35],
];
const tower = [
  [-0.235, -0.235],
  [0.235, -0.235],
  [0.235, 0.235],
  [-0.235, 0.235],
];
const thickness = 0.065;
const pitch = 0.67;
const levels = [...signals].reverse();

// Android decomposes native View transforms into translation, rotation and
// scale. That loses the shear of an isometric face. Project each corner once
// and use those same points for both adjacent faces and touch hit testing.
export function cityScene(
  projects: RadarProject[],
  width: number,
  height: number,
  angle: number,
  zoom: number,
  highlight: string,
  ink: Ink,
) {
  if (
    !projects.length ||
    width <= 16 ||
    height <= 16 ||
    ![width, height, angle, zoom].every(Number.isFinite)
  )
    return null;
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  const rotate = (x: number, y: number) => ({
    x: x * cos - y * sin,
    y: (x * sin + y * cos) * pitch,
  });
  const columns = Math.ceil(Math.sqrt(projects.length));
  const rows = Math.ceil(projects.length / columns);
  const peak = Math.max(1, ...projects.map(({ node }) => node.total));
  const step = 0.43 / peak;
  const cells = projects
    .map(({ node }, index) => {
      const row = Math.floor(index / columns);
      const length = Math.min(columns, projects.length - row * columns);
      const origin = rotate(
        (index % columns) - (length - 1) / 2,
        row - (rows - 1) / 2,
      );
      return { node, index, origin };
    })
    .sort((left, right) => left.origin.y - right.origin.y);
  const outline = platform.map(([x, y]) => rotate(x, y));
  const corners = tower.map(([x, y]) => rotate(x, y));
  const radius = Math.max(...outline.map((point) => point.x));
  const depth = Math.max(...outline.map((point) => point.y));
  const cap = Math.max(...corners.map((point) => point.y));
  // Fit the entire orbit, including the top floor and the lower platform rim.
  const left = Math.min(...cells.map((cell) => cell.origin.x)) - radius;
  const right = Math.max(...cells.map((cell) => cell.origin.x)) + radius;
  const top = Math.min(
    ...cells.map(
      ({ origin, node }) => origin.y - Math.max(depth, cap + step * node.total),
    ),
  );
  const bottom = cells[cells.length - 1].origin.y + depth + thickness;
  const scale =
    (Math.min((width - 14) / (right - left), (height - 14) / (bottom - top)) *
      Math.max(minZoom, Math.min(maxZoom, zoom))) /
    maxZoom;
  const screen = ({ x, y }: Point) => ({
    x: width / 2 + (x - (left + right) / 2) * scale,
    y: height / 2 + (y - (top + bottom) / 2) * scale,
  });
  const size = Math.max(width, height);
  const parts = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
      size +
      " " +
      size +
      '">',
  ];
  const grid = [];
  const line = (x: number, y: number) => coord(screen(rotate(x, y)));
  for (let index = -10; index <= 10; index++) {
    const offset = index * 0.5;
    grid.push(
      "M" +
        line(offset, -5) +
        "L" +
        line(offset, 5) +
        "M" +
        line(-5, offset) +
        "L" +
        line(5, offset),
    );
  }
  parts.push(path(grid.join(""), "none", ink.ground, 0.8));

  const tiles = cells.map(({ node, origin, index }): Tile => {
    const center = screen(origin);
    const plane = (shape: Point[], elevation: number) =>
      shape.map(({ x, y }) => ({
        x: center.x + x * scale,
        y: center.y + (y - elevation) * scale,
      }));
    const active = highlight === node.key;
    const deck = plane(outline, 0);
    const rim = plane(outline, -thickness);
    const faces: Point[][] = [];
    function walls(floor: Point[], roof: Point[], tone: string) {
      for (let side = 0; side < floor.length; side++) {
        const next = (side + 1) % floor.length;
        const start = floor[side],
          end = floor[next];
        // Only the near-facing edges need walls. Drop edge-on faces.
        if (start.x - end.x < 0.1) continue;
        const face = [start, end, roof[next], roof[side]];
        faces.push(face);
        const slope =
          (end.y - start.y) / Math.hypot(end.y - start.y, end.x - start.x);
        parts.push(
          path(loop(face), shade(tone, 0.37 + 0.27 * slope, ink.shadow)),
        );
      }
    }
    const base = active ? ink.trace : ink.rim;
    walls(rim, deck, active ? ink.wallOn : ink.wall);
    faces.push(deck);
    parts.push(
      path(loop(deck), active ? ink.deckOn : ink.deck, base, active ? 2 : 1),
    );
    const counts = projectSignals(node);
    let elevation = 0;
    let floor = plane(corners, 0);
    if (!node.total) {
      parts.push(
        '<path d="' +
          loop(floor) +
          '" fill="' +
          ink.panel +
          '" stroke="' +
          ink.empty +
          '" stroke-dasharray="3 3"/>',
      );
    }
    for (const kind of levels) {
      if (!counts[kind]) continue;
      elevation += step * counts[kind];
      const roof = plane(corners, elevation);
      walls(floor, roof, ink.tones[kind]);
      floor = roof;
    }
    if (node.total) {
      const topKind = signals.find((kind) => counts[kind])!;
      faces.push(floor);
      parts.push(path(loop(floor), ink.tones[topKind], ink.roof, 0.7));
    }
    return {
      index,
      center,
      roof: { x: center.x, y: center.y - elevation * scale },
      faces,
    };
  });
  parts.push("</svg>");
  return { size, svg: parts.join(""), tiles, scale };
}

function contains(face: Point[], x: number, y: number) {
  let inside = false;
  let previous = face[face.length - 1];
  for (const point of face) {
    if (
      point.y > y !== previous.y > y &&
      x <
        point.x +
          ((previous.x - point.x) * (y - point.y)) / (previous.y - point.y)
    )
      inside = !inside;
    previous = point;
  }
  return inside;
}

export function cityHit(tiles: Tile[], x: number, y: number) {
  // Reverse paint order so the front tower wins at shared screen positions.
  for (let index = tiles.length - 1; index >= 0; index--) {
    const tile = tiles[index];
    if (tile.faces.some((face) => contains(face, x, y))) return tile.index;
  }
  return -1;
}
