import type { Period } from "./outcomes";

export const day = 86_400_000;
export const stepDays = { "7": 1, "30": 5, "90": 10 } as const;
export const stamp = (time: number) =>
  new Date(time).toISOString().replace(/\.\d+Z$/, "Z");

// GitHub includes both ends to the second. Model each leg as (start, end]
// so periods are equal in length and never share boundary events.
export type Leg = { start: number; end: number };
export function range({ start, end }: Leg) {
  return stamp(start + 1000) + ".." + stamp(end);
}

export function flightWindow(days: Period, asOf: number) {
  const end = Math.floor(asOf / 1000) * 1000;
  const span = Number(days) * day;
  const start = end - span;
  const step = stepDays[days] * day;
  const legs = Array.from({ length: span / step }, (_, index) => ({
    start: start + index * step,
    end: start + (index + 1) * step,
  }));
  return {
    current: { start, end },
    previous: { start: start - span, end: start },
    legs,
  };
}

export const searches = {
  opened: "is:pr author:@me created:",
  merged: "is:pr author:@me is:merged merged:",
  issues: "is:issue author:@me created:",
};

export const ageBands = ["recent", "week", "older"] as const;
export type AgeBand = (typeof ageBands)[number];

export function waitingQuery(asOf: number, band?: AgeBand) {
  const waiting = "is:pr author:@me is:open draft:false";
  const cut = {
    recent: ">" + stamp(asOf - day),
    week: range({ start: asOf - 7 * day, end: asOf - day }),
    older: "<=" + stamp(asOf - 7 * day),
  };
  return waiting + (band ? " created:" + cut[band] : "");
}
