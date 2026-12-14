const shortTime = new Intl.DateTimeFormat("zh-CN", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const shortDate = new Intl.DateTimeFormat("zh-CN", {
  month: "2-digit",
  day: "2-digit",
});

export function activity(date: string | null | undefined) {
  if (!date || !Number.isFinite(Date.parse(date))) return "";
  const value = new Date(date);
  return value.toDateString() === new Date().toDateString()
    ? shortTime.format(value)
    : shortDate.format(value);
}

// Triage reads better as distance than as a clock: "3 分钟前" needs no
// comparison with the current time. Older activity falls back to the date.
export function elapsed(date: string | null | undefined, now = Date.now()) {
  const time = date ? Date.parse(date) : NaN;
  if (!Number.isFinite(time)) return "";
  const minutes = Math.floor((now - time) / 60000);
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return minutes + " 分钟前";
  if (minutes < 60 * 24) return Math.floor(minutes / 60) + " 小时前";
  if (minutes < 60 * 24 * 7) return Math.floor(minutes / 60 / 24) + " 天前";
  return shortDate.format(new Date(time));
}

const fullTime = new Intl.DateTimeFormat("zh-CN", {
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
export function exactTime(date: string | null | undefined) {
  const time = date ? Date.parse(date) : NaN;
  return Number.isFinite(time) ? fullTime.format(new Date(time)) : "";
}
