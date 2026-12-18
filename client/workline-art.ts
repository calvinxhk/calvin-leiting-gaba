import type { Ink } from "./chart-ink";
import {
  arc,
  circle,
  dust,
  filled,
  hexagon,
  mapSize,
  path,
  point,
  ring,
  round,
  turn,
} from "./fleet-map";
import type { Signal } from "./signals";

// The workline drawn as a small star system: the workspace is the station at
// the centre and each session is a craft on an orbit. Sessions active in the
// last day fly closest; a day quiet moves them out one orbit, a week to the edge.
export type Craft = { key: string; signal: Signal; time: number };
export type Body = Craft & { x: number; y: number; r: number; orbit: number };

const mid = mapSize / 2;
export const orbits = [84, 126, 168] as const;
export const craftLimit = 30;
const day = 86_400_000;

export function orbitOf(time: number, now: number) {
  const age = now - time;
  if (!Number.isFinite(age) || age < day) return 0;
  return age < 7 * day ? 1 : 2;
}

const urgency: Record<Signal, number> = {
  待回答: 0,
  待确认: 0,
  异常: 0,
  执行中: 1,
  本轮结束: 2,
  "空闲 / 休眠": 3,
};
export const waiting = (signal: Signal) => urgency[signal] === 0;

// Sessions that need the user or are at work always get a place in the sky.
// The rest follow by recency until the sky is full.
export function worklineMap(crafts: readonly Craft[], now: number) {
  const shown = [...crafts]
    .sort(
      (a, b) =>
        urgency[a.signal] - urgency[b.signal] || (b.time || 0) - (a.time || 0),
    )
    .slice(0, craftLimit);
  const lanes: Craft[][] = orbits.map(() => []);
  for (const craft of shown) lanes[orbitOf(craft.time, now)].push(craft);
  const bodies: Body[] = [];
  lanes.forEach((lane, orbit) => {
    lane.sort(
      (a, b) => (a.time || 0) - (b.time || 0) || (a.key < b.key ? -1 : 1),
    );
    // Each orbit starts at its own angle so the crafts do not line up.
    const start = -Math.PI / 2 + orbit * 0.9;
    lane.forEach((craft, k) => {
      const angle = start + (k * turn) / lane.length;
      bodies.push({
        ...craft,
        orbit,
        x: round(mid + Math.cos(angle) * orbits[orbit]),
        y: round(mid + Math.sin(angle) * orbits[orbit]),
        r: waiting(craft.signal) ? 7.5 : 6.5,
      });
    });
  });
  return { bodies, hidden: crafts.length - shown.length };
}

export function worklineArt(bodies: readonly Body[], ink: Ink) {
  let art = circle(mid, mid, 198, ink.space, 1);
  for (const [r, opacity] of [
    [172, 0.05],
    [128, 0.06],
    [86, 0.07],
    [52, 0.09],
  ] as const)
    art += circle(mid, mid, r, ink.nebula, opacity);
  art += dust(ink);
  art += path("M14 200H386M200 14V386", ink.grid, 0.6, 0.18);
  orbits.forEach((r, orbit) => {
    art += ring(
      mid,
      mid,
      r,
      ink.grid,
      0.9,
      orbit === 2 ? 0.4 : 0.55,
      orbit ? "1.5 4" : "",
    );
  });
  let ticks = "";
  for (let k = 0; k < 120; k++) {
    const angle = (k * turn) / 120;
    ticks +=
      "M" +
      point(mid, mid, 188, angle) +
      "L" +
      point(mid, mid, k % 10 ? 191.5 : 197, angle);
  }
  art += path(ticks, ink.grid, 0.8, 0.6);
  // A short wake behind each craft at work, along its orbit.
  for (const body of bodies) {
    if (body.signal !== "执行中") continue;
    const at = Math.atan2(body.y - mid, body.x - mid);
    art += path(
      arc(mid, mid, orbits[body.orbit], at - 0.55, at - 0.06),
      ink.tones.执行中,
      2.4,
      0.45,
    );
  }
  // The station: the workspace itself.
  art += circle(mid, mid, 40, ink.trace, 0.08);
  art += filled(hexagon(mid, mid, 27), ink.panel, 1);
  art += path(hexagon(mid, mid, 27), ink.trace, 1.6, 0.9);
  art += filled(hexagon(mid, mid, 13), ink.trace, 0.85);
  for (const body of bodies) {
    const tone = ink.tones[body.signal];
    art += circle(body.x, body.y, body.r + 2.6, ink.space, 0.95);
    art += circle(body.x, body.y, body.r, tone, 1);
    if (waiting(body.signal))
      art += ring(body.x, body.y, body.r + 5, tone, 1.4, 0.8);
  }
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">' +
    art +
    "</svg>"
  );
}
