import type { Ink } from "./chart-ink";

// A fuel gauge sweeps three quarters of a turn and opens at the bottom, where
// the selected period sits. Angles run clockwise from the top, in a 200 box.
export const sweep = 1.5 * Math.PI;
const start = -0.75 * Math.PI;

export type Band = { inner: number; outer: number; cells: number };
// The tower meter and the two compact context/quarter-circle meters.
export const bands = {
  outer: { inner: 75, outer: 90, cells: 40 },
  mini: { inner: 56, outer: 96, cells: 16 },
  // Beside a line of text there is room for eight cells and no more.
  tiny: { inner: 46, outer: 98, cells: 8 },
} satisfies Record<string, Band>;
const hubRadius = 64;

const round = (value: number) => Math.round(value * 100) / 100;
export const angleAt = (fraction: number) => start + sweep * fraction;
export function spot(angle: number, radius: number) {
  return {
    x: round(100 + Math.sin(angle) * radius),
    y: round(100 - Math.cos(angle) * radius),
  };
}
const point = (angle: number, radius: number) => {
  const { x, y } = spot(angle, radius);
  return x + " " + y;
};

// The share of a cell's pitch left dark between it and the next cell.
const gap = 0.34;
export function cellSpan(band: Band, index: number) {
  const pitch = sweep / band.cells;
  const from = start + pitch * (index + gap / 2);
  const to = from + pitch * (1 - gap);
  return { from, to, middle: (from + to) / 2 };
}

function wedge(band: Band, index: number) {
  const { from, to } = cellSpan(band, index);
  return (
    "M" +
    point(from, band.outer) +
    "A" +
    band.outer +
    " " +
    band.outer +
    " 0 0 1 " +
    point(to, band.outer) +
    "L" +
    point(to, band.inner) +
    "A" +
    band.inner +
    " " +
    band.inner +
    " 0 0 0 " +
    point(from, band.inner) +
    "Z"
  );
}

function track(band: Band, fill: string) {
  let cells = "";
  for (let index = 0; index < band.cells; index++) cells += wedge(band, index);
  return '<path d="' + cells + '" fill="' + fill + '"/>';
}

// Quarter marks around the selected period.
function scale(ink: Ink) {
  let ticks = "";
  for (let index = 0; index <= 20; index++) {
    const angle = angleAt(index / 20);
    ticks +=
      "M" + point(angle, index % 5 ? 96.5 : 94) + "L" + point(angle, 99.5);
  }
  return (
    '<path d="' +
    ticks +
    '" stroke="' +
    ink.tick +
    '" stroke-opacity=".5" stroke-width="1"/>'
  );
}

function hub(radius: number, ink: Ink) {
  return (
    '<circle cx="100" cy="100" r="' +
    radius +
    '" fill="' +
    ink.hub +
    '" stroke="' +
    ink.hubEdge +
    '" stroke-opacity=".8"/>'
  );
}

export type Face = "single" | "mini" | "tiny";
// One drawing per face and appearance. The host keeps every distinct SVG it
// is handed, so nothing that changes with a reading is drawn here.
const faces = new WeakMap<Ink, Partial<Record<Face, string>>>();
export function fuelFace(ink: Ink, face: Face) {
  let drawn = faces.get(ink);
  if (!drawn) faces.set(ink, (drawn = {}));
  return (drawn[face] ??=
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">' +
    (face === "mini" || face === "tiny"
      ? // A small gauge sits on the host's own surfaces, where the cell
        // colour of the chart cards would disappear.
        track(bands[face], ink.edge)
      : scale(ink) + track(bands.outer, ink.cell) + hub(hubRadius, ink)) +
    "</svg>");
}

// How many cells a reading lights, and how bright the last one is. Even a
// tiny positive reserve lights part of the first cell.
export function litCells(amount: number | undefined, cells: number) {
  if (!amount || amount <= 0) return { full: 0, part: 0 };
  const exact = (Math.min(100, amount) / 100) * cells;
  const full = Math.floor(exact + 1e-6);
  const part = exact - full;
  if (!full && part < 0.35) return { full: 0, part: 0.35 };
  return { full, part: part < 0.12 ? 0 : part };
}

// How the deck divides its width. Gauges stand side by side like an
// instrument cluster. Telemetry sits beside them when there is room for
// both, and below them otherwise.
export const moduleNarrow = 226;
export const moduleWide = 344;
const telemetryMin = 330;
const between = 12;
export function deckPlan(width: number, accounts: number) {
  if (!accounts) return { beside: false, columns: 0, module: 0, wide: false };
  const cluster = (size: number) => accounts * size + (accounts - 1) * between;
  // One account has room to lay its windows out beside the gauge.
  const preferred = accounts === 1 ? moduleWide : moduleNarrow;
  const beside = width >= cluster(preferred) + between + telemetryMin;
  if (beside) {
    const spare = width - cluster(preferred) - between - telemetryMin;
    // Share spare width with the gauges until each can show its windows
    // beside it, and give the rest to the telemetry.
    const module = Math.min(
      preferred < moduleWide && spare >= accounts * (moduleWide - preferred)
        ? moduleWide
        : preferred,
      preferred + Math.floor(spare / accounts),
    );
    return { beside, columns: accounts, module, wide: module >= moduleWide };
  }
  const columns = Math.min(
    accounts,
    Math.max(1, Math.floor((width + between) / (moduleNarrow + between))),
  );
  const module = Math.floor((width - (columns - 1) * between) / columns);
  return { beside, columns, module, wide: module >= moduleWide };
}
