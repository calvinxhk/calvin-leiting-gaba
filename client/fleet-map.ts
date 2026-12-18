import type { Ink } from "./chart-ink";
import { fleetItems } from "./foresight";
import type { Host, NodeRow } from "./model";
import { signals, type Signal } from "./signals";

// The fleet map is drawn in a 400 × 400 frame. Hosts ride the outer orbit,
// projects the inner ones, and each session is a satellite of its project.
export const mapSize = 400;
const mid = mapSize / 2;
export const stationOrbit = 160;
export const stationLimit = 12;
export const planetLimit = 10;
export const satelliteLimit = 12;

type HostInfo = Pick<Host, "serverId" | "label" | "status">;
export type Parts = Record<Signal, number>;

export type Station = {
  id: string;
  label: string;
  status: Host["status"];
  x: number;
  y: number;
  r: number;
  total: number;
  need: number;
  running: number;
  error: number;
  parts: Parts;
  projects: number;
};

export type Planet = {
  project: NodeRow;
  key: string;
  name: string;
  x: number;
  y: number;
  r: number;
  total: number;
  need: number;
  running: number;
  error: number;
  parts: Parts;
  // The most urgent signal among its sessions.
  tone: Signal;
  hosts: Map<string, number>;
  // Milliseconds since its latest activity.
  latest?: number;
  // One per session, most urgent first, up to the limit.
  satellites: Signal[];
};

export type Route = {
  host: string;
  project: string;
  count: number;
  need: number;
  running: number;
  error: number;
};

export type FleetMap = {
  stations: Station[];
  planets: Planet[];
  routes: Route[];
  total: number;
  // Hosts and projects left off the map, and the sessions they hold.
  hiddenHosts: number;
  hiddenProjects: number;
  hiddenSessions: number;
};

export type MapFocus = { kind: "host" | "project"; key: string } | null;

export function blankParts(): Parts {
  return Object.fromEntries(signals.map((name) => [name, 0])) as Parts;
}

export function needOf(parts: Parts) {
  return parts.待回答 + parts.待确认 + parts.异常;
}

export function toneOf(parts: Parts): Signal {
  return signals.find((name) => parts[name] > 0) ?? "空闲 / 休眠";
}

export const round = (value: number) => Math.round(value * 10) / 10;
export const turn = 2 * Math.PI;

function wrapAngle(angle: number) {
  return ((angle % turn) + turn) % turn;
}

// Push neighbours on a circle apart until each pair has at least `gap`
// between them. The order around the circle never changes.
export function spread(angles: readonly number[], gap: number) {
  const count = angles.length;
  if (count < 2) return angles.map(wrapAngle);
  const room = Math.min(gap, turn / count);
  const order = angles
    .map((angle, index) => ({ angle: wrapAngle(angle), index }))
    .sort((a, b) => a.angle - b.angle || a.index - b.index);
  const placed = order.map((item) => item.angle);
  for (let pass = 0; pass < 80; pass++) {
    let moved = false;
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      let diff = placed[j] - placed[i];
      if (j === 0) diff += turn;
      if (diff < room - 1e-6) {
        const push = (room - diff) / 2;
        placed[i] -= push;
        placed[j] += push;
        moved = true;
      }
    }
    if (!moved) break;
  }
  const result = new Array<number>(count);
  order.forEach((item, rank) => (result[item.index] = wrapAngle(placed[rank])));
  return result;
}

export function fleetMap(
  projects: readonly NodeRow[],
  hosts: readonly HostInfo[],
  now: number,
): FleetMap {
  const perHost = new Map<string, Parts>();
  const hostProjects = new Map<string, Set<string>>();
  const lists = projects
    .map((project) => ({ project, items: fleetItems([project], now) }))
    .filter(({ items }) => items.length);
  let total = 0;
  for (const { project, items } of lists)
    for (const item of items) {
      total++;
      const parts = perHost.get(item.host) ?? blankParts();
      parts[item.kind]++;
      perHost.set(item.host, parts);
      const set = hostProjects.get(item.host) ?? new Set<string>();
      set.add(project.key);
      hostProjects.set(item.host, set);
    }

  // Keep the host order people know. With too many, drop the quiet ones.
  const sum = (id: string) =>
    Object.values(perHost.get(id) ?? {}).reduce((a, b) => a + b, 0);
  let shown = [...hosts];
  if (shown.length > stationLimit) {
    const keep = new Set(
      [...shown]
        .sort(
          (a, b) =>
            Number(b.status === "online") - Number(a.status === "online") ||
            sum(b.serverId) - sum(a.serverId),
        )
        .slice(0, stationLimit)
        .map((host) => host.serverId),
    );
    shown = shown.filter((host) => keep.has(host.serverId));
  }
  const busiestHost = Math.max(1, ...shown.map((host) => sum(host.serverId)));
  const angleOf = new Map<string, number>();
  const stations: Station[] = shown.map((host, index) => {
    const angle = -Math.PI / 2 + (turn * index) / shown.length;
    angleOf.set(host.serverId, angle);
    const parts = perHost.get(host.serverId) ?? blankParts();
    const count = sum(host.serverId);
    return {
      id: host.serverId,
      label: host.label,
      status: host.status,
      x: round(mid + Math.cos(angle) * stationOrbit),
      y: round(mid + Math.sin(angle) * stationOrbit),
      r: round(
        host.status === "online" ? 9 + 6 * Math.sqrt(count / busiestHost) : 8,
      ),
      total: count,
      need: needOf(parts),
      running: parts.执行中,
      error: parts.异常,
      parts,
      projects: hostProjects.get(host.serverId)?.size ?? 0,
    };
  });

  const ranked = [...lists].sort(
    (a, b) =>
      b.items.length - a.items.length ||
      a.project.name.localeCompare(b.project.name, "zh-CN"),
  );
  const drawn = ranked.slice(0, planetLimit);
  const hiddenSessions = ranked
    .slice(planetLimit)
    .reduce((count, { items }) => count + items.length, 0);
  const biggest = Math.max(1, ...drawn.map(({ items }) => items.length));
  const routes = new Map<string, Route>();
  const bare = drawn.map(({ project, items }, index) => {
    const parts = blankParts();
    const hostCounts = new Map<string, number>();
    let latest: number | undefined;
    let x = 0,
      y = 0;
    for (const item of items) {
      parts[item.kind]++;
      hostCounts.set(item.host, (hostCounts.get(item.host) ?? 0) + 1);
      if (item.age !== undefined && (latest === undefined || item.age < latest))
        latest = item.age;
      const angle = angleOf.get(item.host);
      if (angle === undefined) continue;
      x += Math.cos(angle);
      y += Math.sin(angle);
      const key = item.host + "\n" + project.key;
      const route = routes.get(key) ?? {
        host: item.host,
        project: project.key,
        count: 0,
        need: 0,
        running: 0,
        error: 0,
      };
      route.count++;
      if (item.kind === "执行中") route.running++;
      if (item.kind === "异常") route.error++;
      if (
        item.kind === "异常" ||
        item.kind === "待回答" ||
        item.kind === "待确认"
      )
        route.need++;
      routes.set(key, route);
    }
    // A project leans toward the hosts that carry its sessions.
    const pull = Math.hypot(x, y);
    const wish =
      pull > 0.05 * items.length
        ? Math.atan2(y, x)
        : -Math.PI / 2 + (turn * (index + 0.5)) / drawn.length;
    const satellites = items
      .map((item) => item.kind)
      .sort((a, b) => signals.indexOf(a) - signals.indexOf(b))
      .slice(0, satelliteLimit);
    return {
      project,
      key: project.key,
      name: project.name,
      total: items.length,
      need: needOf(parts),
      running: parts.执行中,
      error: parts.异常,
      parts,
      tone: toneOf(parts),
      hosts: hostCounts,
      latest,
      satellites,
      wish,
    };
  });

  // Up to six planets share one orbit. More split across two.
  const two = bare.length > 6;
  const byWish = bare
    .map((planet, index) => ({ planet, index }))
    .sort((a, b) => a.planet.wish - b.planet.wish || a.index - b.index);
  const ringOf = new Map<number, number>();
  byWish.forEach(({ index }, rank) => ringOf.set(index, two ? rank % 2 : 0));
  const radii = two ? [70, 114] : [94];
  const angles = new Array<number>(bare.length);
  for (let ring = 0; ring < radii.length; ring++) {
    const members = bare
      .map((planet, index) => ({ planet, index }))
      .filter(({ index }) => ringOf.get(index) === ring);
    const gap = Math.min(1.05, (turn / Math.max(members.length, 1)) * 0.92);
    const placed = spread(
      members.map(({ planet }) => planet.wish),
      // The inner orbit is shorter, so it needs a wider angle per planet.
      ring === 0 && two ? gap * 1.15 : gap,
    );
    members.forEach(({ index }, k) => (angles[index] = placed[k]));
  }
  const planets: Planet[] = bare.map(({ wish: _, ...planet }, index) => {
    const radius = radii[ringOf.get(index) ?? 0];
    return {
      ...planet,
      x: round(mid + Math.cos(angles[index]) * radius),
      y: round(mid + Math.sin(angles[index]) * radius),
      r: round(7 + 8 * Math.sqrt(planet.total / biggest)),
    };
  });

  return {
    stations,
    planets,
    routes: [...routes.values()],
    total,
    hiddenHosts: hosts.length - stations.length,
    hiddenProjects: ranked.length - drawn.length,
    hiddenSessions,
  };
}

// Drawing. Only circles and paths, without gradients or ids, so the same
// markup renders in every Paseo client.
export const circle = (
  x: number,
  y: number,
  r: number,
  fill: string,
  opacity: number,
) =>
  '<circle cx="' +
  round(x) +
  '" cy="' +
  round(y) +
  '" r="' +
  round(r) +
  '" fill="' +
  fill +
  '" fill-opacity="' +
  opacity +
  '"/>';

export const ring = (
  x: number,
  y: number,
  r: number,
  stroke: string,
  width: number,
  opacity: number,
  dash = "",
) =>
  '<circle cx="' +
  round(x) +
  '" cy="' +
  round(y) +
  '" r="' +
  round(r) +
  '" fill="none" stroke="' +
  stroke +
  '" stroke-width="' +
  width +
  '" stroke-opacity="' +
  opacity +
  '"' +
  (dash ? ' stroke-dasharray="' + dash + '"' : "") +
  "/>";

export const path = (
  d: string,
  stroke: string,
  width: number,
  opacity: number,
  extra = "",
) =>
  '<path d="' +
  d +
  '" fill="none" stroke="' +
  stroke +
  '" stroke-width="' +
  round(width) +
  '" stroke-opacity="' +
  opacity +
  '" stroke-linecap="round"' +
  extra +
  "/>";

export const filled = (d: string, fill: string, opacity: number, extra = "") =>
  '<path d="' +
  d +
  '" fill="' +
  fill +
  '" fill-opacity="' +
  opacity +
  '"' +
  extra +
  "/>";

export const point = (x: number, y: number, r: number, angle: number) =>
  round(x + Math.cos(angle) * r) + " " + round(y + Math.sin(angle) * r);

export function arc(x: number, y: number, r: number, from: number, to: number) {
  const large = to - from > Math.PI ? 1 : 0;
  return (
    "M" +
    point(x, y, r, from) +
    "A" +
    round(r) +
    " " +
    round(r) +
    " 0 " +
    large +
    " 1 " +
    point(x, y, r, to)
  );
}

export function hexagon(x: number, y: number, r: number) {
  let d = "";
  for (let k = 0; k < 6; k++)
    d += (k ? "L" : "M") + point(x, y, r, -Math.PI / 2 + (k * Math.PI) / 3);
  return d + "Z";
}

export function stationColor(status: Host["status"], ink: Ink) {
  return status === "online"
    ? ink.trace
    : status === "connecting"
      ? ink.tones.待确认
      : ink.soft;
}

// The same dust every time, so the sky does not flicker between renders.
export function dust(ink: Ink) {
  let seed = 7;
  const next = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  let art = "";
  for (let k = 0; k < 90; k++) {
    const angle = next() * turn;
    const distance = 36 + Math.sqrt(next()) * 158;
    const size = 0.35 + next() * 0.85;
    art += circle(
      mid + Math.cos(angle) * distance,
      mid + Math.sin(angle) * distance,
      size,
      ink.star,
      round(0.25 + next() * 0.55),
    );
  }
  return art;
}

function sky(ink: Ink, two: boolean) {
  let art = circle(mid, mid, 198, ink.space, 1);
  // A soft glow towards the core, in place of a gradient.
  for (const [r, opacity] of [
    [170, 0.05],
    [130, 0.06],
    [92, 0.07],
    [58, 0.08],
  ] as const)
    art += circle(mid, mid, r, ink.nebula, opacity);
  art += dust(ink);
  art += path("M14 200H386M200 14V386", ink.grid, 0.6, 0.22);
  for (const r of two ? [70, 114] : [94])
    art += ring(mid, mid, r, ink.grid, 0.8, 0.5, "1.5 4");
  art += ring(mid, mid, stationOrbit, ink.grid, 0.9, 0.55);
  art += ring(mid, mid, 186, ink.grid, 0.7, 0.4);
  let ticks = "";
  for (let k = 0; k < 120; k++) {
    const angle = (k * turn) / 120;
    ticks +=
      "M" +
      point(mid, mid, 188, angle) +
      "L" +
      point(mid, mid, k % 5 ? 191.5 : 196, angle);
  }
  return art + path(ticks, ink.grid, 0.8, 0.6);
}

function related(map: FleetMap, focus: MapFocus) {
  const hosts = new Set<string>();
  const projects = new Set<string>();
  if (!focus) return { hosts, projects };
  if (focus.kind === "host") hosts.add(focus.key);
  else projects.add(focus.key);
  for (const route of map.routes)
    if (route.host === focus.key && focus.kind === "host")
      projects.add(route.project);
    else if (route.project === focus.key && focus.kind === "project")
      hosts.add(route.host);
  return { hosts, projects };
}

function brackets(x: number, y: number, r: number, color: string) {
  const t = r + 7;
  const d = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]
    .map(
      ([sx, sy]) =>
        "M" +
        round(x + sx * t) +
        " " +
        round(y + sy * (t - 5)) +
        "V" +
        round(y + sy * t) +
        "H" +
        round(x + sx * (t - 5)),
    )
    .join("");
  return path(d, color, 1.6, 1);
}

export function fleetArt(map: FleetMap, ink: Ink, focus: MapFocus = null) {
  const two = map.planets.length > 6;
  let art = sky(ink, two);
  const near = related(map, focus);
  const stationAt = new Map(map.stations.map((s) => [s.id, s]));
  const planetAt = new Map(map.planets.map((p) => [p.key, p]));
  const heaviest = Math.max(1, ...map.routes.map((route) => route.count));

  // Routes first, so every body sits on top of its lines.
  const lit: string[] = [];
  for (const route of map.routes) {
    const from = stationAt.get(route.host);
    const to = planetAt.get(route.project);
    if (!from || !to) continue;
    const cx = mid + ((from.x + to.x) / 2 - mid) * 0.5;
    const cy = mid + ((from.y + to.y) / 2 - mid) * 0.5;
    const d =
      "M" +
      from.x +
      " " +
      from.y +
      "Q" +
      round(cx) +
      " " +
      round(cy) +
      " " +
      to.x +
      " " +
      to.y;
    const color = route.error
      ? ink.tones.异常
      : route.need
        ? ink.tones.待回答
        : route.running
          ? ink.tones.执行中
          : ink.grid;
    const width = 0.7 + 2.4 * Math.sqrt(route.count / heaviest);
    const on =
      !!focus &&
      (focus.kind === "host"
        ? route.host === focus.key
        : route.project === focus.key);
    if (on)
      lit.push(path(d, color, width + 5, 0.16) + path(d, color, width, 1));
    else
      art += path(
        d,
        color,
        width,
        focus ? 0.1 : route.need || route.running ? 0.62 : 0.4,
      );
  }
  art += lit.join("");

  // The core: the port every host reports to.
  art += circle(mid, mid, 34, ink.trace, 0.06);
  art += circle(mid, mid, 27, ink.space, 0.92);
  art += ring(mid, mid, 27, ink.trace, 1.4, 0.9);
  art += ring(mid, mid, 33, ink.trace, 0.8, 0.45, "2 3");

  for (const planet of map.planets) {
    const { x, y, r, tone } = planet;
    const color = ink.tones[tone];
    const dim = !!focus && !near.projects.has(planet.key);
    const fade = dim ? 0.25 : 1;
    for (const [layer, opacity] of [
      [2.5, 0.05],
      [1.8, 0.09],
      [1.35, 0.2],
    ] as const)
      art += circle(x, y, r * layer, color, round(opacity * fade));
    art += circle(x, y, r, color, round(0.95 * fade));
    art += circle(x, y, r * 0.58, ink.space, round(0.82 * fade));
    art += circle(x, y, r * 0.3, color, fade);
    // Each slice of the rim is one kind of session.
    let start = -Math.PI / 2;
    for (const name of signals) {
      const share = planet.parts[name] / planet.total;
      if (!share) continue;
      const end = start + share * turn;
      const gapped = share < 1 ? 0.08 : 0;
      art += path(
        share >= 1
          ? fullCircle(x, y, r + 3.5)
          : arc(x, y, r + 3.5, start + gapped / 2, end - gapped / 2),
        ink.tones[name],
        2,
        round(0.95 * fade),
      );
      start = end;
    }
    if (focus?.kind === "project" && focus.key === planet.key)
      art += brackets(x, y, r + 4, color);
  }

  for (const station of map.stations) {
    const { x, y, r, status } = station;
    const color = stationColor(status, ink);
    const dim = !!focus && !near.hosts.has(station.id);
    const fade = dim ? 0.3 : 1;
    const online = status === "online";
    art += circle(x, y, r * 2.1, color, round(0.07 * fade));
    art += circle(x, y, r * 1.45, color, round(0.12 * fade));
    art += filled(
      hexagon(x, y, r),
      ink.space,
      0.95,
      ' stroke="' +
        color +
        '" stroke-width="1.6" stroke-opacity="' +
        fade +
        '"' +
        (online ? "" : ' stroke-dasharray="2.5 2"'),
    );
    art += filled(
      hexagon(x, y, r * 0.5),
      color,
      round((online ? 0.9 : 0.35) * fade),
    );
    if (station.total) {
      let start = -Math.PI / 2;
      for (const name of signals) {
        const share = station.parts[name] / station.total;
        if (!share) continue;
        const end = start + share * turn;
        const gapped = share < 1 ? 0.1 : 0;
        art += path(
          share >= 1
            ? fullCircle(x, y, r + 5)
            : arc(x, y, r + 5, start + gapped / 2, end - gapped / 2),
          ink.tones[name],
          2.2,
          round(0.95 * fade),
        );
        start = end;
      }
    }
    if (focus?.kind === "host" && focus.key === station.id)
      art += brackets(x, y, r + 6, color);
  }
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">' +
    art +
    "</svg>"
  );
}

// A full circle as two arcs, since one arc cannot close on itself.
function fullCircle(x: number, y: number, r: number) {
  return arc(x, y, r, 0, Math.PI) + arc(x, y, r, Math.PI, turn - 1e-4);
}

// Satellites ride a small orbit around their project. They live in their own
// frame so the ones with work in progress can turn.
export function satelliteArt(planet: Planet, ink: Ink) {
  const orbit = planet.r + 8;
  const side = Math.ceil(orbit + 4) * 2;
  const c = side / 2;
  let art = ring(c, c, orbit, ink.tones[planet.tone], 0.6, 0.45, "1 2.5");
  const count = planet.satellites.length;
  planet.satellites.forEach((name, k) => {
    const angle = -Math.PI / 2 + (k * turn) / count;
    const x = c + Math.cos(angle) * orbit;
    const y = c + Math.sin(angle) * orbit;
    art += circle(x, y, 2.6, ink.space, 0.9);
    art += circle(x, y, 1.9, ink.tones[name], 1);
  });
  return {
    side,
    svg:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
      side +
      " " +
      side +
      '">' +
      art +
      "</svg>",
  };
}

// The tower's sweep: a beam with a fading tail, turned as a whole.
export function sweepArt(ink: Ink) {
  let art = "";
  const slices = 14;
  const width = (Math.PI / 180) * 3.2;
  for (let k = 0; k < slices; k++) {
    const to = -k * width;
    const from = to - width;
    art += filled(
      "M200 200L" +
        point(mid, mid, 186, from) +
        "A186 186 0 0 1 " +
        point(mid, mid, 186, to) +
        "Z",
      ink.trace,
      round(0.2 * (1 - k / slices) ** 1.6),
    );
  }
  art += path("M200 200L" + point(mid, mid, 186, 0), ink.trace, 1.2, 0.75);
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">' +
    art +
    "</svg>"
  );
}
