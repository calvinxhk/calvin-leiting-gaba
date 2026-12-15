import type { Signal } from "./radar-data";

// The overview charts draw on their own card. Night keeps the deep-space
// instrument look. Day uses white cards and darker signal colours, so dots
// and the labels beside them stay readable on paper.
const night = {
  background: "#0A1421",
  panel: "#122031",
  edge: "#2A3B51",
  paper: "#F3F7FE",
  soft: "#ACBFD5",
  trace: "#8FD4FF",
  accent: "#A8BBF6",
  // Pressed, hovered and chosen fills for rows and keys.
  hover: "#273855",
  chosen: "#1C3949",
  keyOn: "#203F50",
  modeOn: "#263958",
  keyDot: "#8393E0",
  // Radar dial.
  tick: "#9FB6EA",
  ring: "#545FA6",
  ringEdge: "#778DC4",
  sector: "#7989DD",
  spoke: "#7891CC",
  chip: "#232E55",
  chipEdge: "#5365A1",
  hub: "#131C3B",
  hubEdge: "#586BA3",
  // Project blocks.
  ground: "#202D4A",
  deck: "#233457",
  deckOn: "#214A5D",
  rim: "#536896",
  wall: "#415987",
  wallOn: "#53BDC2",
  empty: "#7386AC",
  roof: "#D6E5FF",
  // Block walls darken toward this colour as they turn from the light.
  shadow: "#0A1421",
  tones: {
    待回答: "#FFAB66",
    待确认: "#FFD072",
    异常: "#FF8296",
    执行中: "#6BC5FF",
    本轮结束: "#7AD8C6",
    "空闲 / 休眠": "#9FADC2",
  } as Record<Signal, string>,
  // Heat map, from no sessions to the busiest cell.
  heat: ["#18213A", "#233B57", "#2D526C", "#316479", "#6DBBC5", "#92E1D6"],
  threads: ["#56E2CC", "#A498FF", "#FFB468", "#6FB8FF", "#FF86A8", "#CFD9F5"],
  // Fuel gauges: a reserve that is fine, running low, and nearly spent.
  fuel: { ok: "#5FD9CF", warning: "#FFB95E", danger: "#FF7B90" },
  // An unlit gauge cell, and the three parts of a turn's tokens.
  cell: "#1C2B43",
  tokens: { cached: "#3E8F9A", fresh: "#8FD4FF", output: "#B7A6FF" },
};

export type Ink = typeof night;

const day: Ink = {
  background: "#FFFFFF",
  panel: "#F1F5FB",
  edge: "#D7E0EC",
  paper: "#14233A",
  soft: "#55667F",
  trace: "#1764BE",
  accent: "#5B6FD0",
  hover: "#E3ECF8",
  chosen: "#DCEEF9",
  keyOn: "#D9EEF5",
  modeOn: "#E0E9F8",
  keyDot: "#7C8CDB",
  tick: "#7088C2",
  ring: "#6C7BC4",
  ringEdge: "#97A6D4",
  sector: "#8090DA",
  spoke: "#A2B0D6",
  chip: "#EEF2FB",
  chipEdge: "#A9B6DD",
  hub: "#F5F7FE",
  hubEdge: "#A6B3DA",
  ground: "#D3DDEB",
  deck: "#E4EAF4",
  deckOn: "#D2ECF4",
  rim: "#A3B2CF",
  wall: "#B9C6DE",
  wallOn: "#58B8C0",
  empty: "#93A3BF",
  roof: "#FFFFFF",
  shadow: "#4A5B7C",
  tones: {
    待回答: "#B2500B",
    待确认: "#8E6600",
    异常: "#C62A4A",
    执行中: "#1767C0",
    本轮结束: "#0D7C6A",
    "空闲 / 休眠": "#606F84",
  },
  heat: ["#EEF3FA", "#D7E6F4", "#B5D4EC", "#86BADF", "#2F7DC0", "#1B5E9E"],
  threads: ["#0E9C86", "#6E5CE6", "#D9761A", "#2B7FD8", "#D94A77", "#7D8BA6"],
  fuel: { ok: "#0B8C96", warning: "#B5620A", danger: "#C62A4A" },
  cell: "#DFE6F1",
  tokens: { cached: "#7FBFC9", fresh: "#1764BE", output: "#6E5CE6" },
};

export function chartInk(dark: boolean): Ink {
  return dark ? night : day;
}
