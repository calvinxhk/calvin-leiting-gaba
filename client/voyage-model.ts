import {
  flightWindow,
  range,
  searches,
  waitingQuery,
  type AgeBand,
  type Leg,
} from "../shared/flight";
import type { Period, Report } from "../shared/outcomes";
import type { Metric } from "./voyage-art";

export const amount = (count: number) => count.toLocaleString("en-US");

export function comparison(
  total: number,
  previous: number | null,
  days: Period,
) {
  if (previous === null) return "上期数据暂不可用";
  const diff = total - previous;
  if (!diff) return "与前 " + days + " 天持平";
  return (
    "比前 " +
    days +
    " 天" +
    (diff > 0 ? "多 " : "少 ") +
    amount(Math.abs(diff)) +
    " 项"
  );
}

export function elapsed(seconds: number) {
  // "一半用时不超过…" is an upper bound, including an even-sized
  // cohort whose two middle values average to a fractional second.
  const step = seconds < 3600 ? 1 : seconds < 86400 ? 60 : 3600;
  seconds = Math.ceil(seconds / step) * step;
  if (seconds < 60) return Math.max(1, seconds) + " 秒";
  const [base, unit, small, divisor] =
    seconds < 3600
      ? ([60, "分", "秒", 1] as const)
      : seconds < 86400
        ? ([3600, "小时", "分", 60] as const)
        : ([86400, "天", "小时", 3600] as const);
  const rest = Math.floor((seconds % base) / divisor);
  return (
    Math.floor(seconds / base) +
    " " +
    unit +
    (rest ? " " + rest + " " + small : unit === "分" ? "钟" : "")
  );
}

export function dayLabel(time: number) {
  const t = new Date(time);
  return t.getMonth() + 1 + "/" + t.getDate();
}
const pad = (n: number) => String(n).padStart(2, "0");
export function dateLabel(time: number) {
  const t = new Date(time);
  return dayLabel(time) + " " + pad(t.getHours()) + ":" + pad(t.getMinutes());
}

export function periodLink(
  report: Report,
  days: Period,
  metric: Metric,
  leg?: Leg,
) {
  const span = range(leg ?? flightWindow(days, report.asOf).current);
  const search =
    metric === "commits"
      ? "author:" + report.login + " author-date:" + span
      : searches[metric].replace("@me", report.login) + span;
  const path =
    metric === "commits"
      ? "search?type=commits&"
      : metric === "issues"
        ? "issues?"
        : "pulls?";
  return "https://github.com/" + path + "q=" + encodeURIComponent(search);
}
export function waitingLink(report: Report, band?: AgeBand) {
  const search =
    waitingQuery(report.asOf, band).replace("@me", report.login) +
    " sort:created-asc";
  return "https://github.com/pulls?q=" + encodeURIComponent(search);
}
