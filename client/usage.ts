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
  // Keep a separate, unabridged count for balances which have no known cap.
  value: string;
  unit: "usd" | "credits" | "requests" | "tokens";
  left: number;
  exhausted: boolean;
  resetsAt?: number;
  tone: Tone;
};
export type QuotaAccount = {
  key: string;
  provider: string;
  name: string;
  plan: string;
  windows: QuotaWindow[];
  balances: Balance[];
  // A headline period is stale or lacks a usable reading.
  partial?: boolean;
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
  if (id === "individual_limit") return "个人支出上限";
  const span = spans.find(([seconds]) => seconds === durationSeconds)?.[1];
  const detail = label.includes(" · ")
    ? label.slice(label.indexOf(" · ") + 3)
    : "";
  if (span) return detail ? span + " · " + detail : span;
  if (durationSeconds && durationSeconds > 0) {
    const hours = durationSeconds / 3600;
    const name =
      hours % 24 === 0
        ? hours / 24 + " 天"
        : hours >= 1
          ? hours + " 小时"
          : Math.ceil(durationSeconds / 60) + " 分钟";
    return detail ? name + " · " + detail : name;
  }
  const name = label.trim() || id;
  if (name === "Primary limit") return "主要周期";
  if (name === "Secondary limit") return "次要周期";
  return /^\d+$/.test(name) ? "周期 " + name : name;
}

export function toneOf(used: number | undefined): Tone {
  return used === undefined || used < 70
    ? "ok"
    : used < 90
      ? "warning"
      : "danger";
}

function windowOf(source: SourceWindow): QuotaWindow {
  // Prefer the host's explicit remaining figure when both are available.
  const reserve = amount(source.remainingPct);
  const used = reserve === undefined ? amount(source.usedPct) : 100 - reserve;
  const bounded =
    used === undefined ? undefined : Math.min(100, Math.max(0, used));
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
// Credits are spendable units, not token telemetry. "38.6k" obscures the
// actual balance, and a balance with no cap cannot be made into a percentage.
function balanceOf(
  source: NonNullable<Source["balances"]>[number],
): Balance | undefined {
  const show = (value: number) => {
    if (source.unit === "usd")
      return value > 0 && value < 0.01
        ? "<$0.01"
        : "$" +
            value.toLocaleString("en-US", {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            });
    return (
      (value > 0 && value < 0.01
        ? "<0.01"
        : value.toLocaleString("en-US", { maximumFractionDigits: 2 })) +
      units[source.unit]
    );
  };
  const used = amount(source.used);
  const limit = amount(source.limit);
  const left =
    amount(source.remaining) ??
    (limit !== undefined && used !== undefined
      ? Math.max(0, limit - used)
      : undefined);
  if (left === undefined) return;
  const value = show(left);
  return {
    id: source.id,
    unit: source.unit,
    left,
    value,
    label:
      source.id === "credits" || source.label.toLowerCase() === "credits"
        ? "点数余额"
        : source.id.startsWith("individual_limit_")
          ? "支出限额"
          : source.label,
    resetsAt: moment(source.resetsAt),
    exhausted: left === 0,
    text: "剩余 " + value + (limit ? " / " + show(limit) : ""),
    tone:
      left === 0
        ? "danger"
        : source.tone === "danger" || source.tone === "warning"
          ? source.tone
          : limit
            ? toneOf(100 - (100 * left) / limit)
            : "ok",
  };
}

export type HostQuota = {
  providers: readonly Source[];
  fetchedAt?: number;
  failed: boolean;
};

// null follows all sources, including new ones. An explicit list keeps its
// IDs while a host is disconnected or a provider temporarily has no report.
export type FuelSelection = {
  hosts: string[] | null;
  providers: string[] | null;
};

// Filter the original reports, before a newer reading from a second machine
// can replace the selected machine's figures for a shared account.
export function selectedReports(
  reports: ReadonlyMap<string, HostQuota>,
  selection: FuelSelection,
) {
  if (!selection.hosts && !selection.providers) return reports;
  const hosts = selection.hosts && new Set(selection.hosts);
  const providers = selection.providers && new Set(selection.providers);
  const visible = new Map<string, HostQuota>();
  for (const [id, report] of reports) {
    if (hosts && !hosts.has(id)) continue;
    visible.set(
      id,
      providers
        ? {
            ...report,
            providers: report.providers.filter((p) =>
              providers.has(p.providerId.toLowerCase()),
            ),
          }
        : report,
    );
  }
  return visible;
}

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
      ({ id, text, unit }, index) =>
        id === right.balances[index]!.id &&
        unit === right.balances[index]!.unit &&
        // Independent credit pools can have exactly the same weekly reset.
        ((anchored && unit !== "credits") ||
          text === right.balances[index]!.text),
    ) &&
    (anchored ||
      left.windows.every(
        ({ used, resetsAt }, index) =>
          used === right.windows[index]!.used &&
          resetsAt === right.windows[index]!.resetsAt,
      ))
  );
}

// Model-specific caps can be exhausted independently of a general plan.
// Only the provider's headline windows constrain which plan goes first.
export function limitingWindow(account: QuotaAccount) {
  const measured = account.windows.filter(
    (window) => window.used !== undefined,
  );
  const summary = measured.filter((window) => window.summary);
  return (summary.length ? summary : measured).reduce<QuotaWindow | undefined>(
    (most, window) => (!most || window.used! > most.used! ? window : most),
    undefined,
  );
}

// Codex may report a personal spending cap in credits alongside a real
// credit balance. A cap is not a second pool of money.
export function creditPool(account: QuotaAccount) {
  return account.balances.find(
    (b) => b.unit === "credits" && b.id === "credits",
  );
}

export function hasBackupCredits(account: QuotaAccount) {
  const credits = creditPool(account);
  return (
    !!credits &&
    !credits.exhausted &&
    !account.windows.some(
      (w) => w.id === "individual_limit" && w.used === 100,
    ) &&
    !account.balances.some(
      (b) => b.id.startsWith("individual_limit_") && b.exhausted,
    )
  );
}

export function depleted(account: QuotaAccount) {
  const window = limitingWindow(account);
  if (window) return window.used! >= 100 && !hasBackupCredits(account);
  return (
    !!account.balances.length &&
    account.balances.every((balance) => balance.exhausted)
  );
}

export function balanceHeadline(accounts: readonly QuotaAccount[]) {
  for (const account of accounts) {
    if (account.problem || depleted(account)) continue;
    const balance = hasBackupCredits(account)
      ? creditPool(account)
      : account.balances.find(
          (b) =>
            !b.exhausted &&
            !b.id.startsWith("individual_limit_") &&
            b.id !== "credits",
        );
    if (balance) return { account, balance };
  }
}

export function shortProvider(account: QuotaAccount) {
  switch (account.provider.toLowerCase()) {
    case "codex":
      return "Codex";
    case "claude":
      return "Claude";
    default:
      return account.name;
  }
}

export function planLabel(plan: string) {
  if (/^\d+$/.test(plan)) return "套餐 " + plan;
  // Keep the original identifier for grouping and the expandable details.
  if (/^self_serve_business(?:_|$)/i.test(plan)) return "Business";
  if (/^(pro|plus|team|business|enterprise|free)$/i.test(plan))
    return plan[0].toUpperCase() + plan.slice(1).toLowerCase();
  return plan.replace(/_+/g, " ");
}

// Paseo appends the account label after the provider in usage reports.
export function accountLabel(name: string) {
  const match = /^(.+?) \((.+)\)$/.exec(name);
  return match ? { provider: match[1], account: match[2] } : { provider: name };
}

export function nextAccountReset(account: QuotaAccount) {
  const upcoming = [
    ...account.windows.filter((w) => w.used !== undefined),
    ...account.balances,
  ].map((item) => item.resetsAt ?? Infinity);
  return Math.min(...upcoming);
}

// The provider reports consumption. Every gauge, bar and percentage displays
// fuel left; keep the inversion here so a different surface can't invert twice.
export function fuelLeft(used: number) {
  return Math.min(100, Math.max(0, 100 - used));
}

export function remaining(used?: number) {
  if (used === undefined) return "—";
  const left = fuelLeft(used);
  if (left > 0 && left < 1) return "<1%";
  if (left > 99 && left < 100) return ">99%";
  return Math.round(left) + "%";
}

// Legacy host errors can include shell commands and arbitrary response
// bodies. Only show the state, never forward those messages into the UI.
function reportProblem(source: Source) {
  if (source.status !== "error" && source.status !== "unavailable") return;
  const message = source.error?.trim() ?? "";
  if (/login expired|登录(已)?(过期|失效)/i.test(message)) return "登录已过期";
  if (/login rejected|unauthori[sz]ed|登录被拒绝|HTTP 40[13]/i.test(message))
    return "登录被拒绝";
  if (/timed? ?out|超时/i.test(message)) return "读取超时";
  if (/no quota/i.test(message)) return "暂无读数";
  return source.status === "error" ? "读取失败" : "不可用";
}

// A failed refresh can leave old providers in the store. Never offer their
// cached values, or carry a previous period's consumption across a reset.
export function quotaAccounts(
  hosts: ReadonlyMap<string, HostQuota>,
  scope = "",
  now = Date.now(),
): QuotaAccount[] {
  const accounts: QuotaAccount[] = [];
  for (const [hostId, { providers, fetchedAt, failed }] of hosts) {
    if (scope && scope !== hostId) continue;
    for (const source of providers) {
      const name = source.displayName?.trim() || source.providerId;
      const plan = source.planLabel?.trim() || "";
      const read = moment(source.fetchedAt) ?? fetchedAt;
      let problem = failed ? "刷新失败" : reportProblem(source);
      // An unconfigured provider reports no login and no problem.
      if (
        source.status === "unavailable" &&
        !source.error &&
        !source.windows.length &&
        !source.balances?.length
      )
        continue;
      const active = (item: { resetsAt?: string | null }) => {
        const reset = moment(item.resetsAt);
        return !item.resetsAt || (reset !== undefined && reset > now);
      };
      const windows = problem
        ? []
        : source.windows.filter(active).map(windowOf);
      const measured = windows.some((w) => w.used !== undefined);
      // Most plans run on period quotas and never buy credits. An empty
      // credit pool beside a readable quota reads as "out of fuel", so only
      // show credits that can actually be spent, or that are the only fuel.
      const balances = problem
        ? []
        : (source.balances ?? [])
            .filter(active)
            .map(balanceOf)
            .filter(
              (balance): balance is Balance =>
                balance !== undefined &&
                !(measured && balance.id === "credits" && balance.exhausted),
            );
      const partial =
        !problem &&
        source.windows.some(
          (w) =>
            w.summary &&
            (!active(w) ||
              (amount(w.usedPct) === undefined &&
                amount(w.remainingPct) === undefined)),
        );
      if (
        !problem &&
        !windows.some((w) => w.used !== undefined) &&
        !balances.length
      ) {
        if (!source.windows.length && !source.balances?.length) continue;
        problem =
          source.windows.some((w) => !active(w)) ||
          source.balances?.some((b) => !active(b))
            ? "重置后待更新"
            : "暂无读数";
      }
      const known =
        !problem &&
        accounts.find(
          (item) =>
            !item.problem &&
            !item.hosts.includes(hostId) &&
            item.provider === source.providerId &&
            item.plan === plan &&
            item.name === name &&
            item.partial === partial &&
            sameTank(item, { windows, balances }),
        );
      if (!known) {
        accounts.push({
          key: "",
          provider: source.providerId,
          name,
          plan,
          windows,
          balances,
          problem,
          partial,
          hosts: [hostId],
          fetchedAt: read,
        });
        continue;
      }
      known.hosts.push(hostId);
      if ((read ?? 0) > (known.fetchedAt ?? 0))
        Object.assign(known, { windows, balances, partial, fetchedAt: read });
    }
  }
  const taken = new Map<string, number>();
  for (const account of accounts) {
    const base = JSON.stringify([
      account.provider,
      account.name,
      account.plan,
      !!account.problem,
      [...account.hosts].sort()[0],
    ]);
    const seen = taken.get(base) ?? 0;
    taken.set(base, seen + 1);
    account.key = seen ? base + "#" + seen : base;
  }
  const tier = (account: QuotaAccount) =>
    account.problem
      ? 4
      : depleted(account)
        ? 3
        : account.partial
          ? 2
          : (limitingWindow(account)?.used ?? 100) < 100
            ? 0
            : 1;
  return accounts.sort(
    (left, right) =>
      tier(left) - tier(right) ||
      (limitingWindow(left)?.used ?? 0) - (limitingWindow(right)?.used ?? 0) ||
      left.name.localeCompare(right.name) ||
      left.plan.localeCompare(right.plan) ||
      left.key.localeCompare(right.key),
  );
}

// Data worth offering at a glance. A balance-only account has no percentage.
export function headline(accounts: readonly QuotaAccount[]) {
  for (const account of accounts) {
    if (account.problem || account.partial || depleted(account)) continue;
    const window = limitingWindow(account);
    if (window && window.used! < 100) return { account, window };
  }
}

// In the compact popover, prefer the provider's two headline periods.
export function primaryWindows(account: QuotaAccount, byReset = false) {
  const measured = account.windows.filter(({ used }) => used !== undefined);
  const summary = measured.filter(({ summary }) => summary);
  const candidates = !byReset && summary.length ? summary : measured;
  return candidates
    .sort(
      (a, b) =>
        (byReset ? (a.resetsAt ?? Infinity) - (b.resetsAt ?? Infinity) : 0) ||
        (a.duration ?? Infinity) - (b.duration ?? Infinity) ||
        (a.resetsAt ?? Infinity) - (b.resetsAt ?? Infinity),
    )
    .slice(0, 2);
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
  if (used === undefined || (resetsAt !== undefined && resetsAt <= now))
    return { elapsed, verdict: "unknown" };
  if (used >= 100) return { elapsed, verdict: "empty" };
  if (window.runsOutAt !== undefined && window.runsOutAt > now)
    return resetsAt !== undefined && window.runsOutAt >= resetsAt
      ? { elapsed, verdict: "spare" }
      : { elapsed, verdict: "over", runsOutAt: window.runsOutAt };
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
    ? "重置后待更新"
    : span(window.resetsAt - now) + "后重置";
}

export function paceLine(pace: Pace, now: number) {
  if (pace.verdict === "empty") return "已用尽";
  if (pace.verdict === "over" && pace.runsOutAt !== undefined)
    return "预计 " + span(pace.runsOutAt - now) + "后用尽";
  if (pace.verdict === "tight") return "预计接近上限";
  if (pace.verdict === "spare") return "预计有余量";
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
      if (!closed && turn === round) {
        const now = Date.now();
        const wait = state.get(hostId)?.providers.reduce((delay, source) => {
          for (const item of [...source.windows, ...(source.balances ?? [])]) {
            const reset = moment(item.resetsAt);
            if (reset && reset > now)
              delay = Math.min(delay, reset - now + 100);
          }
          return delay;
        }, interval);
        timer = setTimeout(load, wait);
      }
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
