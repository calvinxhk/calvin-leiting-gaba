import type { SourceRow } from "./radar-data";

export const threads = [
  "#56E2CC",
  "#A498FF",
  "#FFB468",
  "#6FB8FF",
  "#FF86A8",
  "#CFD9F5",
];
export type Port = {
  top: number;
  height: number;
  start: number;
  thickness: number;
};

// Fit a common number of pixels per session on both sides. Small totals
// still get a full pressable label even if their ribbon is very thin.
export function linkLayout(
  sources: SourceRow[],
  totals: number[],
  minRow: number,
  minimumHeight = 218,
) {
  const amounts = sources.map((source) => source.total);
  const height = Math.max(
    minimumHeight,
    minRow * Math.max(sources.length, totals.length) + 26,
  );
  function occupied(values: number[], scale: number) {
    return values.reduce(
      (sum, count) => sum + Math.max(minRow, scale * count + 12),
      0,
    );
  }
  const total = totals.reduce((sum, count) => sum + count, 0);
  let low = 0,
    high = Math.min(24, height / Math.max(1, total));
  for (let step = 0; step < 20; step++) {
    const scale = (low + high) / 2;
    if (Math.max(occupied(amounts, scale), occupied(totals, scale)) <= height)
      low = scale;
    else high = scale;
  }
  function pack(values: number[]): Port[] {
    const extra = (height - occupied(values, low)) / Math.max(1, values.length);
    let cursor = 0;
    return values.map((count) => {
      const top = cursor,
        thickness = low * count;
      const span = Math.max(minRow, thickness + 12) + extra;
      cursor += span;
      return {
        top,
        height: span,
        start: top + (span - thickness) / 2,
        thickness,
      };
    });
  }
  const left = pack(amounts),
    right = pack(totals);
  const next = right.map((port) => port.start);
  const paths = sources.flatMap((source, index) => {
    let offset = left[index].start;
    return source.parts.flatMap((count, target) => {
      if (!count) return [];
      const path = {
        source: index,
        target,
        count,
        from: offset,
        to: next[target],
        thickness: count * low,
      };
      offset += path.thickness;
      next[target] += path.thickness;
      return [path];
    });
  });
  return { left, right, height, paths, total };
}

export function linkArt(
  layout: ReturnType<typeof linkLayout>,
  width: number,
  source: number,
  project: number,
) {
  const size = Math.max(layout.height, width);
  const round = (value: number) => Math.round(value * 1000) / 1000;
  const bend = round(width * 0.47);
  const far = round(width - bend);
  const ribbons = layout.paths
    .map((path) => {
      const { from, to, thickness } = path;
      const hot =
        (source < 0 || source === path.source) &&
        (project < 0 || project === path.target);
      const opacity = hot ? (source < 0 && project < 0 ? 0.63 : 0.92) : 0.105;
      const top = round(from),
        bottom = round(from + thickness);
      const start = round(to),
        end = round(to + thickness);
      const d =
        "M0 " +
        top +
        " C" +
        bend +
        " " +
        top +
        " " +
        far +
        " " +
        start +
        " " +
        width +
        " " +
        start +
        " V" +
        end +
        " C" +
        far +
        " " +
        end +
        " " +
        bend +
        " " +
        bottom +
        " 0 " +
        bottom +
        " Z";
      return (
        '<path d="' +
        d +
        '" fill="' +
        threads[path.source] +
        '" fill-opacity="' +
        opacity +
        '"/>'
      );
    })
    .join("");
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
    size +
    " " +
    size +
    '">' +
    ribbons +
    "</svg>"
  );
}
