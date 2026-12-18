import { arc } from "./fleet-map";

// The overview uses everyday words. GitHub terms appear in the details
// alongside the links that take the viewer to the matching records.
export const routes = {
  opened: {
    name: "提出改动",
    unit: "项改动",
    short: "项",
    detail: "本人在这段时间提出的改动（PR），包括草稿。",
    icon: "pull",
    planet: "火星",
    hues: ["#ffcf98", "#fa794c", "#a8324e", "#391e4a"],
  },
  merged: {
    name: "获得采纳",
    unit: "项改动",
    short: "项",
    detail:
      "本人提出、在这段时间合并的改动（PR），包括更早提出的改动。合并后不一定已上线。",
    icon: "resolved",
    planet: "木星",
    hues: ["#ffedcb", "#e99c83", "#986488", "#40275b"],
  },
  commits: {
    name: "更新代码",
    unit: "次提交",
    short: "次",
    detail:
      "默认分支上由本人署名的代码提交（Commit），按作者时间统计，包含合并提交。",
    icon: "commit",
    planet: "土星",
    hues: ["#fff0bc", "#f8b366", "#a9594b", "#41274b"],
  },
  issues: {
    name: "记录问题",
    unit: "条记录",
    short: "条",
    detail: "本人在这段时间创建的问题或需求（Issue），包括已关闭的记录。",
    icon: "circle",
    planet: "海王星",
    hues: ["#afffea", "#4cdbeb", "#4772ec", "#271a69"],
  },
} as const;
export type Metric = keyof typeof routes;
export const metrics = Object.keys(routes) as Metric[];
const round = (value: number) => Math.round(value * 100) / 100;

function sky(dark: boolean) {
  let seed = 2026;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const dust = Array.from({ length: 108 }, (_, i) => {
    const x = round(random() * 600),
      y = round(random() * 171);
    return i % 17 === 0
      ? `<path transform="translate(${x} ${y})" d="M0 -5L1 -1L4 0L1 1L0 5L-1 1L-4 0L-1 -1Z"/>`
      : `<circle cx="${x}" cy="${y}" r="${round(0.45 + random() * 1.05)}" opacity="${round(0.25 + random() * 0.75)}"/>`;
  }).join("");
  const colors = dark
    ? ["#07142d", "#1b3262", "#3869a0", "#ffaf82"]
    : ["#4887d0", "#86b9e6", "#ffd7b1", "#fff3cb"];
  return `<defs>
    <linearGradient id="horizon" x1="0" y1="0" x2="0" y2="1">
      <stop stop-color="${colors[0]}"/><stop offset=".53" stop-color="${colors[1]}"/>
      <stop offset=".75" stop-color="${colors[2]}"/><stop offset="1" stop-color="${colors[3]}"/>
    </linearGradient>
    <radialGradient id="dawn">
      <stop stop-color="#fff9da"/><stop offset=".16" stop-color="#ffd29b" stop-opacity=".88"/>
      <stop offset=".58" stop-color="#e695b5" stop-opacity=".31"/><stop offset="1" stop-color="#bd8fd5" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="mist" x1="0" x2="1" y1="0" y2="0">
      <stop stop-color="#7e7cec" stop-opacity="0"/><stop offset=".55" stop-color="#9981eb" stop-opacity=".33"/><stop offset="1" stop-color="#bceaff" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <path fill="url(#horizon)" d="M0 0H600V198H0Z"/>
  <ellipse cx="313" cy="183" rx="228" ry="172" fill="url(#dawn)"/>
  <path fill="url(#mist)" d="M-55 146Q109 74 230 55T490 -32Q399 55 242 90T-55 157Z"/>
  <path fill="url(#mist)" d="M48 110Q267 77 388 -26L454 -14Q279 74 48 110Z"/>
  <g fill="#f9fbff">${dust}</g>
  <g fill="none" stroke="#b2d4ff" stroke-opacity=".3">
    <path d="M136 0Q245 113 584 147"/><path d="M264 -8Q351 71 625 102"/>
    <path d="M322 77L351 46L385 49L420 12"/>
  </g>
  <g fill="#d2edff"><circle cx="322" cy="77" r="1.8"/><circle cx="351" cy="46" r="2"/><circle cx="385" cy="49" r="1.6"/><circle cx="420" cy="12" r="1.7"/></g>
  <circle cx="313" cy="180" r="19" fill="#fff5d2" />
  <circle cx="88" cy="37" r="14" fill="#465e94"/><path d="M80 25A14 14 0 1 1 79 48Q100 41 80 25Z" fill="#f9dead"/>
  <circle cx="120" cy="18" r="3" fill="#ffd4a1"/>`;
}

function world(metric: Metric) {
  const [lit, mid, shade, night] = routes[metric].hues;
  const ring = metric === "commits";
  const stripes = metric === "commits" || metric === "merged";
  return `<defs>
    <radialGradient id="globe" cx=".24" cy=".18" r=".9">
      <stop stop-color="${lit}"/><stop offset=".38" stop-color="${mid}"/>
      <stop offset=".78" stop-color="${shade}"/><stop offset="1" stop-color="${night}"/>
    </radialGradient>
    <radialGradient id="halo">
      <stop offset=".62" stop-color="${lit}" stop-opacity=".55"/><stop offset="1" stop-color="${mid}" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="planet"><circle r="62" cx="0" cy="0"/></clipPath>
  </defs>
  <g transform="translate(489 85) rotate(-17)">
    <circle r="99" fill="url(#halo)"/>
    ${ring ? `<ellipse rx="109" ry="19" fill="none" stroke="${mid}" stroke-width="12" stroke-opacity=".68"/>` : ""}
    <circle r="62" fill="url(#globe)" stroke="${lit}" stroke-opacity=".82" stroke-width="1.5" />
    <g clip-path="url(#planet)">
      ${
        stripes
          ? `<g fill="none">${Array.from({ length: 18 }, (_, i) => {
              const y = i * 7 - 66;
              return `<path d="M-68 ${y} Q-12 ${y + 12} 70 ${y}" stroke="${[lit, mid, shade, night][i % 4]}" stroke-opacity="${i % 2 ? ".18" : ".34"}" stroke-width="${[2, 5, 1, 6][i % 4]}"/>`;
            }).join("")}</g>`
          : `<path d="M-56 -26L-19 -14 -5 -19 19 -6 10 2 -11 -5 -17 5 -37 3 -49 -9Z M-18 17L8 11 12 19 22 22 10 33 6 50 -6 39Z M35 -31L49 -12 57 -10 43 6 26 -20Z" fill="${shade}" opacity=".35"/>`
      }
      ${metric === "merged" ? `<ellipse cx="-22" cy="16" rx="17" ry="8" fill="${lit}" opacity=".6"/><ellipse cx="-21" cy="17" rx="12" ry="6" fill="${shade}"/>` : ""}
      <path d="M-61 31Q7 58 40 -53L70 -26 65 55 -35 70Z" fill="${night}" opacity=".27"/>
      <path d="M-62 -4A62 62 0 0 1 23 -58Q-42 -65 -62 -4" fill="${lit}"/>
    </g>
    ${
      ring
        ? `<g fill="none">
      <path d="M-109 0A109 19 0 0 0 109 0" stroke="${mid}" stroke-width="11"/>
      <path d="M-117 0A117 26 0 0 0 117 0" stroke="${lit}" stroke-width="2.5"/>
      <path d="M-114 0A114 22 0 0 0 114 0" stroke="#fff2c3" stroke-width="3"/>
      <ellipse rx="121" ry="30" stroke="#ffdb9f" stroke-width="1.2" stroke-opacity=".5"/>
    </g>`
        : ""
    }
    <circle cx="66" cy="62" r="9" fill="url(#globe)"/>
    <circle cx="-79" cy="-44" r="6" fill="url(#globe)"/>
  </g>`;
}

function sea(dark: boolean) {
  const [back, middle, front, ocean] = dark
    ? ["#605887", "#2b4172", "#111e3c", "#172f55"]
    : ["#b1869c", "#5e7fa9", "#274d7b", "#4189b2"];
  return `<path d="M0 154L54 168 112 150 133 157 157 149 183 166 211 155 239 166 257 164 279 176 332 177 379 161 401 161 464 137 504 161 558 128 600 149V194H0Z" fill="${back}"/>
    <path d="M0 151L51 146 85 153 115 147 149 175 210 167 252 182 368 182 403 174 440 173 478 158 505 159 600 119V197H0Z" fill="${middle}"/>
    <path d="M0 179Q292 185 600 179V222H0Z" fill="${ocean}"/>
    <path d="M0 174L84 181 166 179 197 187 66 192 0 206Z M600 135L539 155 510 179 450 184 426 192 534 193 600 214Z" fill="${front}"/>
    <path d="M205 183H400M225 187H374M279 193H365M256 198H320M304 203H367M279 209H331M241 217H297" stroke="#ffe4b7" stroke-width="2.5" stroke-opacity=".85"/>
    <path d="M24 215H182M141 208H209M179 198H235M358 215H428M390 205H523M455 201H472" stroke="#92ccec" stroke-width="1.3" opacity=".64"/>
    <g transform="translate(55 155)">
      <path d="M-44 33V23L-24 16V-5H-19V12L-15 18H11V5H16V18L30 33Z" fill="${front}"/>
      <path d="M-22 -5V-21M-27 2H-17M-24 10H-8" fill="none" stroke="${front}" stroke-width="2.5"/>
      <circle cx="-22" cy="-22" r="2.5" fill="#ffc083"/>
      <path d="M-14 21H14M-14 24H2" stroke="#ffdfa9" stroke-width="1.8"/>
    </g>`;
}

// Fixed background per theme. The plot is a separate, compact SVG so
// changing the data never regenerates all the stars and terrain.
const skies = new Map<string, { svg: string }>();
export function sceneArt(dark: boolean, metric: Metric, panoramic = false) {
  const id = metric + dark + panoramic;
  let art = skies.get(id);
  if (!art) {
    const terrain = panoramic
      ? "translate(0 222.3) scale(1 .7)"
      : "translate(0 189)";
    const globe = panoramic
      ? "translate(253 225) scale(.46)"
      : "translate(204 196) scale(.55)";
    art = {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600">
        <g transform="${terrain}">${sky(dark)}</g>
        <g transform="${globe}" opacity=".92">${world(metric)}</g>
        <g transform="${terrain}">
          ${sea(dark)}
          <path fill="#091437" opacity="${dark ? ".18" : ".29"}" d="M0 0H600V222H0Z"/>
        </g>
      </svg>`,
    };
    skies.set(id, art);
  }
  return art;
}

export type Dot = { x: number; y: number };
// One dot per equal interval. The baseline is zero. The smoothstep
// between two dots has no overshoot and is shared by the ship and line.
export function plot(counts: number[], width: number, height: number) {
  const high = Math.max(1, ...counts);
  const floor = height - 28;
  const dots = counts.map((value, index) => ({
    x: round(((index + 0.5) * width) / counts.length),
    y: round(floor - (value / high) * (floor - 28)),
  }));
  const trace = dots
    .map((p, index) => {
      if (!index) return `M${p.x} ${p.y}`;
      const last = dots[index - 1];
      const dx = (p.x - last.x) / 3;
      return `C${round(last.x + dx)} ${last.y} ${round(p.x - dx)} ${p.y} ${p.x} ${p.y}`;
    })
    .join("");
  const lane = dots
    .map(
      ({ x, y }) =>
        `<path d="M${x} ${y}V${floor}" stroke="#cefaff" stroke-width="1.3" stroke-opacity=".54" stroke-dasharray="2 4"/>
    <circle cx="${x}" cy="${y}" r="6.4" fill="#55f0ff" fill-opacity=".23"/>
    <circle cx="${x}" cy="${y}" r="3.5" fill="#f7ffff" stroke="#075c7e" stroke-width="1.5"/>`,
    )
    .join("");
  const fill = trace + `V${floor}H${dots[0].x}Z`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${width}">
    <defs><linearGradient id="trail" x1="0" x2="0" y1="0" y2="1">
      <stop stop-color="#61fbff" stop-opacity=".65"/>
      <stop offset="1" stop-color="#367dff" stop-opacity=".08"/>
    </linearGradient></defs>
    <g transform="translate(0 ${(width - height) / 2})" fill="none">
      <path d="M0 ${floor}H${width}" stroke="#e0faff" stroke-opacity=".55"/>
      <path d="${fill}" fill="url(#trail)"/>
      <path d="${trace}" stroke="#031f41" stroke-opacity=".65" stroke-width="6"/>
      <path d="${trace}" stroke="#67f5ff" stroke-width="3"/>
      <path d="${trace}" stroke="#fff" stroke-width="1"/>
      ${lane}
    </g>
  </svg>`;
  return { dots, svg };
}

export function trajectory(dots: Dot[]) {
  const inputs: number[] = [],
    x: number[] = [],
    y: number[] = [],
    headings: string[] = [];
  for (let i = 0; i < dots.length - 1; i++) {
    const a = dots[i],
      b = dots[i + 1];
    for (let j = i ? 1 : 0; j <= 12; j++) {
      const t = j / 12;
      inputs.push(i + t);
      x.push(a.x + (b.x - a.x) * t);
      y.push(a.y + (b.y - a.y) * t * t * (3 - 2 * t));
      headings.push(
        round(
          (Math.atan2((b.y - a.y) * 6 * t * (1 - t), b.x - a.x) * 180) /
            Math.PI,
        ) + "deg",
      );
    }
  }
  return { inputs, x, y, headings };
}

export function orbitRing(
  parts: { count: number; color: string }[],
  track: string,
) {
  let angle = -Math.PI / 2;
  const total = parts.reduce((n, p) => n + p.count, 0);
  const arcs = parts
    .map(({ count, color }) => {
      if (!count) return "";
      const start = angle;
      angle += (2 * Math.PI * count) / total;
      const gap = Math.min(0.035, (angle - start) / 6);
      return `<path d="${arc(60, 60, 46, start + gap, angle - gap)}" stroke="${color}" stroke-width="10"/>`;
    })
    .join("");
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
    <g fill="none"><circle cx="60" cy="60" r="46" stroke="${track}" stroke-width="10"/>${arcs}
    <circle cx="60" cy="60" r="56" stroke="${track}" stroke-width="2" stroke-dasharray="1 4"/>
    </g></svg>`,
  };
}

export const shuttle = {
  svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
  <path fill="#5bddff" opacity=".55" d="M39 40L0 50 39 60Z"/><path fill="#fffadc" d="M40 44L9 50 40 56Z"/>
  <g stroke="#162851" stroke-width="2.6" stroke-linejoin="round">
    <path fill="#e66744" d="M32 44L24 19 36 19 71 43 71 58 36 81 24 81 32 57Z"/>
    <path fill="#5372a1" d="M26 40H53V60H26Z"/>
    <path fill="#fff8dc" d="M35 40Q67 28 96 50Q67 72 35 60Z"/>
    <path fill="#7f99bb" stroke="none" d="M37 53Q66 56 89 51Q65 67 37 59Z"/>
    <path fill="#66dbf5" d="M61 42Q72 41 80 48L61 50Z"/>
  </g>
  <path d="M40 43V58M46 42V58" stroke="#da6039" stroke-width="3"/>
</svg>`,
};
