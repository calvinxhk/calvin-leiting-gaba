import type { NodeRow } from "./model";

export const ages = [
  "1 小时内",
  "1–6 小时",
  "6–24 小时",
  "24 小时以上",
  "时间未知",
] as const;
export type Age = (typeof ages)[number];
export const signals = [
  "待回答",
  "待确认",
  "异常",
  "执行中",
  "本轮结束",
  "空闲 / 休眠",
] as const;
export type Signal = (typeof signals)[number];

export function lastActive(time: number, now: number): Age {
  // A small clock difference between a remote daemon and the phone is normal.
  if (!Number.isFinite(time) || time <= 0 || time > now + 300_000)
    return ages[4];
  const hours = (now - time) / 3_600_000;
  return ages[hours < 1 ? 0 : hours < 6 ? 1 : hours < 24 ? 2 : 3];
}

export function signal(row: NodeRow): Signal {
  if (row.counts.input) return "待回答";
  if (row.counts.permission) return "待确认";
  if (row.counts.error) return "异常";
  if (row.counts.running) return "执行中";
  if (row.counts.finished) return "本轮结束";
  return "空闲 / 休眠";
}
