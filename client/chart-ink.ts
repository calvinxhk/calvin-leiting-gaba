import type { Signal } from "./signals";

// The tower draws its cards in this ink. Night keeps the deep-space
// instrument look. Day uses white cards and darker signal colours, so dots
// and the labels beside them stay readable on paper.
const night = {
  background: "#0A1421",
  panel: "#122031",
  edge: "#2A3B51",
  paper: "#F3F7FE",
  soft: "#ACBFD5",
  trace: "#8FD4FF",
  // Pressed and hovered fills for rows.
  hover: "#273855",
  // Gauge dial.
  tick: "#9FB6EA",
  chip: "#232E55",
  chipEdge: "#5365A1",
  hub: "#131C3B",
  hubEdge: "#586BA3",
  tones: {
    待回答: "#FFAB66",
    待确认: "#FFD072",
    异常: "#FF8296",
    执行中: "#6BC5FF",
    本轮结束: "#7AD8C6",
    "空闲 / 休眠": "#9FADC2",
  } as Record<Signal, string>,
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
  hover: "#E3ECF8",
  tick: "#7088C2",
  chip: "#EEF2FB",
  chipEdge: "#A9B6DD",
  hub: "#F5F7FE",
  hubEdge: "#A6B3DA",
  tones: {
    待回答: "#B2500B",
    待确认: "#8E6600",
    异常: "#C62A4A",
    执行中: "#1767C0",
    本轮结束: "#0D7C6A",
    "空闲 / 休眠": "#606F84",
  },
  fuel: { ok: "#0B8C96", warning: "#B5620A", danger: "#C62A4A" },
  cell: "#DFE6F1",
  tokens: { cached: "#7FBFC9", fresh: "#1764BE", output: "#6E5CE6" },
};

export function chartInk(dark: boolean): Ink {
  return dark ? night : day;
}
