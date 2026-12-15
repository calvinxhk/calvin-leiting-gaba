import type { getPaseoClient } from "@getpaseo/plugin/client";

type ClientForHost = typeof getPaseoClient;
type Report = Awaited<
  ReturnType<ReturnType<ClientForHost>["providers"]["listUsage"]>
>;
type Source = Report["providers"][number];
type SourceWindow = Source["windows"][number];

const amount = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
const moment = (value: string | null | undefined) => {
  const time = value ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? time : undefined;
};

// What a host knows about a session's latest turn. Tokens and cost arrive when
// the turn ends. The context reading moves while the reply streams.
export type Usage = {
  input?: number;
  cached?: number;
  output?: number;
  cost?: number;
  contextUsed?: number;
  contextMax?: number;
};
type Reading = {
  inputTokens?: number;
  cachedInputTokens?: number;
  outputTokens?: number;
  totalCostUsd?: number;
  contextWindowUsedTokens?: number;
  contextWindowMaxTokens?: number;
};

export function contextLoad(usage: Usage | undefined) {
  if (!usage?.contextMax || usage.contextUsed === undefined) return;
  return Math.min(1, usage.contextUsed / usage.contextMax);
}

const percent = (usage: Usage | undefined) => {
  const load = contextLoad(usage);
  return load === undefined ? undefined : Math.round(load * 100);
};

// A streaming reply reports only its context, many times a second. Keep the
// last turn's tokens beside it, and hand back the earlier object until the
// reading moves by a whole percent, so nothing redraws in between.
export function usageOf(
  reading: Reading | null | undefined,
  previous?: Usage,
): Usage | undefined {
  if (!reading) return;
  const next: Usage = {
    input: amount(reading.inputTokens) ?? previous?.input,
    cached: amount(reading.cachedInputTokens) ?? previous?.cached,
    output: amount(reading.outputTokens) ?? previous?.output,
    cost: amount(reading.totalCostUsd) ?? previous?.cost,
    contextUsed:
      amount(reading.contextWindowUsedTokens) ?? previous?.contextUsed,
    contextMax: amount(reading.contextWindowMaxTokens) ?? previous?.contextMax,
  };
  if (Object.values(next).every((value) => value === undefined)) return;
  if (
    previous &&
    previous.input === next.input &&
    previous.cached === next.cached &&
    previous.output === next.output &&
    previous.cost === next.cost &&
    percent(previous) === percent(next)
  )
    return previous;
  return next;
}

// Claude counts cache reads apart from fresh input. Codex reports them as a
// part of it. Other providers are read by which of the two is larger.
export function promptTokens(usage: Usage, provider: string) {
  const input = usage.input ?? 0;
  const cached = usage.cached ?? 0;
  const apart =
    /^claude/i.test(provider) || (!/^codex/i.test(provider) && cached > input);
  return apart ? input + cached : Math.max(input, cached);
}

export type SessionUsage = {
  key: string;
  name: string;
  provider: string;
  usage: Usage | undefined;
};
export type Load = {
  key: string;
  name: string;
  load: number;
  used: number;
  max: number;
};

export const crowded = 0.8;
export const filling = 0.6;

// Totals over the sessions in view. Tokens are each session's latest turn,
// not a history: the host keeps no running count per session.
export function fleetUsage(sessions: SessionUsage[]) {
  let prompt = 0,
    cached = 0,
    output = 0,
    cost = 0,
    metered = 0,
    priced = 0;
  const loads: Load[] = [];
  for (const { key, name, provider, usage } of sessions) {
    if (!usage) continue;
    if (usage.input !== undefined || usage.output !== undefined) {
      metered++;
      prompt += promptTokens(usage, provider);
      cached += usage.cached ?? 0;
      output += usage.output ?? 0;
    }
    if (usage.cost) {
      priced++;
      cost += usage.cost;
    }
    const load = contextLoad(usage);
    if (load !== undefined)
      loads.push({
        key,
        name,
        load,
        used: usage.contextUsed!,
        max: usage.contextMax!,
      });
  }
  loads.sort(
    (left, right) =>
      right.load - left.load || left.name.localeCompare(right.name),
  );
  return {
    prompt,
    cached,
    output,
    cost,
    metered,
    priced,
    hit: prompt ? Math.min(1, cached / prompt) : undefined,
    loads,
    crowded: loads.filter(({ load }) => load >= crowded).length,
  };
}
export type FleetUsage = ReturnType<typeof fleetUsage>;

export type Tone = "ok" | "warning" | "danger";
export type QuotaWindow = {
  id: string;
  name: string;
  // Percent used, 0 to 100. Missing when the provider reports no figure.
  used?: number;
  resetsAt?: number;
  duration?: number;
  runsOutAt?: number;
  tone: Tone;
  summary: boolean;
};
export type Balance = {
  id: string;
  label: string;
  text: string;
  tone: Tone;
};
export type QuotaAccount = {
  key: string;
  provider: string;
  name: string;
  plan: string;
  windows: QuotaWindow[];
  balances: Balance[];
  // Why there is nothing to show, in the provider's own words.
  problem?: string;
  hosts: string[];
  fetchedAt?: number;
};

const spans: [number, string][] = [
  [18000, "5 小时"],
  [86400, "每日"],
  [604800, "每周"],
  [2592000, "每月"],
];

// Hosts label their windows in English. Name the common ones by their length
// and keep a model or tier the host appended to the label.
function windowName({ id, label, durationSeconds }: SourceWindow) {
  const span = spans.find(([seconds]) => seconds === durationSeconds)?.[1];
  const detail = label.includes(" · ")
    ? label.slice(label.indexOf(" · ") + 3)
    : "";
  if (span) return detail ? span + " · " + detail : span;
  return label || id;
}

export function toneOf(used: number | undefined): Tone {
  return used === undefined || used < 70
    ? "ok"
    : used < 90
      ? "warning"
      : "danger";
}

function windowOf(source: SourceWindow): QuotaWindow {
  const used =
    amount(source.usedPct) ??
    (amount(source.remainingPct) === undefined
      ? undefined
      : 100 - source.remainingPct!);
  const bounded = used === undefined ? undefined : Math.min(100, used);
  return {
    id: source.id,
    name: windowName(source),
    used: bounded,
    resetsAt: moment(source.resetsAt),
    duration: source.durationSeconds
      ? source.durationSeconds * 1000
      : undefined,
    runsOutAt: moment(source.runsOutAt),
    tone:
      source.tone === "danger" || source.tone === "warning"
        ? source.tone
        : toneOf(bounded),
    summary: !!source.summary,
  };
}

const units = { tokens: " tokens", credits: " 点", requests: " 次", usd: "" };
function balanceOf(source: NonNullable<Source["balances"]>[number]): Balance {
  const show = (value: number) =>
    source.unit === "usd" ? money(value) : compact(value) + units[source.unit];
  const remaining = amount(source.remaining);
  const used = amount(source.used);
  const limit = amount(source.limit);
  return {
    id: source.id,
    label: source.label,
    text:
      remaining !== undefined
        ? "剩 " + show(remaining) + (limit ? " / " + show(limit) : "")
        : used !== undefined
          ? "已用 " + show(used) + (limit ? " / " + show(limit) : "")
          : "—",
    tone:
      source.tone === "danger" || source.tone === "warning"
        ? source.tone
        : "ok",
  };
}

export type HostQuota = {
  providers: readonly Source[];
  fetchedAt?: number;
  failed: boolean;
};

// Hosts ask the provider on their own clocks, so one account can read a point
// apart between two of them. A window resets at the same moment wherever it
// is read, which makes the reset times the account's fingerprint.
const drift = 120_000;
type Tank = Pick<QuotaAccount, "windows" | "balances">;
function sameTank(left: Tank, right: Tank) {
  if (
    left.windows.length !== right.windows.length ||
    left.balances.length !== right.balances.length
  )
    return false;
  let anchored = false;
  for (const [index, window] of left.windows.entries()) {
    const other = right.windows[index]!;
    if (window.id !== other.id) return false;
    if (window.resetsAt === undefined || other.resetsAt === undefined) continue;
    if (Math.abs(window.resetsAt - other.resetsAt) > drift) return false;
    anchored = true;
  }
  // Nothing to tell the two apart by time: the figures have to agree.
  return (
    left.balances.every(
      ({ id, text }, index) =>
        id === right.balances[index]!.id &&
        (anchored || text === right.balances[index]!.text),
    ) &&
    (anchored ||
      left.windows.every(
        ({ used, resetsAt }, index) =>
          used === right.windows[index]!.used &&
          resetsAt === right.windows[index]!.resetsAt,
      ))
  );
}

// The same account is often signed in on several hosts. Show it once, with
// the freshest reading, and name the hosts that share it.
export function quotaAccounts(
  hosts: ReadonlyMap<string, HostQuota>,
  scope = "",
): QuotaAccount[] {
  const accounts: QuotaAccount[] = [];
  for (const [hostId, { providers, fetchedAt }] of hosts) {
    if (scope && scope !== hostId) continue;
    for (const source of providers) {
      const windows = source.windows.map(windowOf);
      const balances = (source.balances ?? []).map(balanceOf);
      const problem =
        source.status === "error"
          ? source.error?.trim() || "读取额度失败"
          : undefined;
      // A provider nobody signed in to has nothing to say.
      if (!problem && !windows.length && !balances.length) continue;
      const plan = source.planLabel ?? "";
      const read = moment(source.fetchedAt) ?? fetchedAt;
      const known =
        !problem &&
        accounts.find(
          (item) =>
            !item.problem &&
            item.provider === source.providerId &&
            item.plan === plan &&
            sameTank(item, { windows, balances }),
        );
      if (!known) {
        accounts.push({
          key: "",
          provider: source.providerId,
          name: source.displayName || source.providerId,
          plan,
          windows,
          balances,
          problem,
          hosts: [hostId],
          fetchedAt: read,
        });
        continue;
      }
      known.hosts.push(hostId);
      if ((read ?? 0) > (known.fetchedAt ?? 0))
        Object.assign(known, { windows, balances, fetchedAt: read });
    }
  }
  // A key that outlives a changing reading, so a gauge on screen keeps its
  // place and its pinned window when the numbers move.
  const taken = new Map<string, number>();
  for (const account of accounts) {
    const base = JSON.stringify([
      account.provider,
      account.plan,
      !!account.problem,
      [...account.hosts].sort()[0],
    ]);
    const seen = taken.get(base) ?? 0;
    taken.set(base, seen + 1);
    account.key = seen ? base + "#" + seen : base;
  }
  return accounts.sort(
    (left, right) =>
      Number(!!left.problem) - Number(!!right.problem) ||
      left.name.localeCompare(right.name) ||
      left.plan.localeCompare(right.plan) ||
      left.key.localeCompare(right.key),
  );
}

// The two windows drawn as rings: the provider's own headline pair, shortest
// first so the inner ring is the one that resets soonest.
export function ringWindows(account: QuotaAccount) {
  const measured = account.windows.filter(({ used }) => used !== undefined);
  const headline = measured.filter(({ summary }) => summary);
  return (headline.length ? headline : measured)
    .slice(0, 2)
    .sort(
      (left, right) =>
        (left.duration ?? Infinity) - (right.duration ?? Infinity),
    );
}

const rank: Record<Tone, number> = { ok: 0, warning: 1, danger: 2 };

// The window to read first: the most pressing tone, then the fullest.
export function pressing<Item extends { tone: Tone; used?: number }>(
  windows: Item[],
) {
  let chosen: Item | undefined;
  for (const item of windows)
    if (
      !chosen ||
      rank[item.tone] > rank[chosen.tone] ||
      (rank[item.tone] === rank[chosen.tone] &&
        (item.used ?? -1) > (chosen.used ?? -1))
    )
      chosen = item;
  return chosen;
}

export type Pace = {
  // How much of the window has passed, 0 to 1.
  elapsed?: number;
  verdict: "unknown" | "spare" | "tight" | "over" | "empty";
  runsOutAt?: number;
};

// Compare what is spent with how much of the window has passed. Spending
// faster than the clock means the quota ends before the window does.
export function paceOf(window: QuotaWindow, now: number): Pace {
  const { used, resetsAt, duration } = window;
  const elapsed =
    resetsAt !== undefined && duration
      ? Math.min(1, Math.max(0, (now - (resetsAt - duration)) / duration))
      : undefined;
  if (used === undefined) return { elapsed, verdict: "unknown" };
  if (used >= 100) return { elapsed, verdict: "empty" };
  if (window.runsOutAt !== undefined && window.runsOutAt > now)
    return { elapsed, verdict: "over", runsOutAt: window.runsOutAt };
  // The first minutes of a window say little about the rest of it.
  if (elapsed === undefined || elapsed < 0.04 || !used)
    return { elapsed, verdict: used ? "unknown" : "spare" };
  const projected = used / elapsed;
  if (projected < 85) return { elapsed, verdict: "spare" };
  if (projected < 100) return { elapsed, verdict: "tight" };
  const start = resetsAt! - duration!;
  return {
    elapsed,
    verdict: "over",
    runsOutAt: start + duration! * ((elapsed * 100) / used),
  };
}

export function compact(value: number) {
  if (value < 1000) return String(Math.round(value));
  const [scaled, unit] =
    value < 999_950
      ? [value / 1000, "k"]
      : value < 999_950_000
        ? [value / 1_000_000, "M"]
        : [value / 1_000_000_000, "B"];
  return (scaled < 100 ? scaled.toFixed(1) : Math.round(scaled)) + unit;
}

export function money(value: number) {
  if (value > 0 && value < 0.01) return "<$0.01";
  return "$" + (value < 100 ? value.toFixed(2) : Math.round(value));
}

// "2 小时 14 分" reads faster than a clock when the question is how long.
export function span(milliseconds: number) {
  const minutes = Math.max(0, Math.ceil(milliseconds / 60000));
  if (minutes < 1) return "不到 1 分钟";
  if (minutes < 60) return minutes + " 分钟";
  const hours = Math.floor(minutes / 60);
  if (hours < 24)
    return hours + " 小时" + (minutes % 60 ? " " + (minutes % 60) + " 分" : "");
  const days = Math.floor(hours / 24);
  return days + " 天" + (hours % 24 ? " " + (hours % 24) + " 小时" : "");
}

export function resetLine(window: QuotaWindow, now: number) {
  if (window.resetsAt === undefined) return "";
  return window.resetsAt <= now
    ? "即将重置"
    : span(window.resetsAt - now) + "后重置";
}

export function paceLine(pace: Pace, now: number) {
  if (pace.verdict === "empty") return "额度已用完";
  if (pace.verdict === "over" && pace.runsOutAt !== undefined)
    return "照此速度 " + span(pace.runsOutAt - now) + "后用完";
  if (pace.verdict === "tight") return "勉强撑到重置";
  if (pace.verdict === "spare") return "可撑到重置";
  return "";
}

// One quota request per host, repeated while anything is on screen. Header,
// sidebar and tower are separate React trees and share this store.
export function createQuotaStore(
  clientForHost: ClientForHost,
  interval = 120_000,
) {
  let state: ReadonlyMap<string, HostQuota> = new Map();
  const live = new Map<
    string,
    { listeners: Set<() => void>; stop: () => void; reload: () => void }
  >();
  function watch(hostId: string, listeners: Set<() => void>) {
    let closed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let round = 0;
    function set(next: HostQuota) {
      state = new Map(state).set(hostId, next);
      listeners.forEach((notify) => notify());
    }
    function pause() {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    }
    async function load() {
      const turn = ++round;
      pause();
      try {
        const report = await clientForHost(hostId).providers.listUsage();
        if (closed || turn !== round) return;
        set({
          providers: report.providers,
          fetchedAt: moment(report.fetchedAt),
          failed: false,
        });
      } catch {
        if (closed || turn !== round) return;
        // An older host has no usage report. A newer one may only be busy,
        // so keep what it last said.
        const previous = state.get(hostId);
        set({
          providers: previous?.providers ?? [],
          fetchedAt: previous?.fetchedAt,
          failed: true,
        });
      }
      if (!closed && turn === round) timer = setTimeout(load, interval);
    }
    void load();
    return {
      stop() {
        closed = true;
        pause();
      },
      reload: () => void load(),
    };
  }
  return {
    read: () => state,
    refresh() {
      for (const watcher of live.values()) watcher.reload();
    },
    subscribe(hosts: string[], listener: () => void) {
      for (const hostId of hosts) {
        const watcher = live.get(hostId);
        if (watcher) {
          watcher.listeners.add(listener);
          continue;
        }
        const listeners = new Set([listener]);
        live.set(hostId, { listeners, ...watch(hostId, listeners) });
      }
      return () => {
        for (const hostId of hosts) {
          const watcher = live.get(hostId);
          if (
            !watcher ||
            !watcher.listeners.delete(listener) ||
            watcher.listeners.size
          )
            continue;
          live.delete(hostId);
          watcher.stop();
          const next = new Map(state);
          next.delete(hostId);
          state = next;
        }
      };
    },
  };
}
