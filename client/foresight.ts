import type { HostUsage } from "./activity";
import { connectionNames } from "./hosts";
import { tasks, turnActive, type Host, type NodeRow } from "./model";
import { lastActive, signal, signals, type Signal } from "./signals";
import {
  contextLoad,
  limitingWindow,
  depleted,
  creditPool,
  hasBackupCredits,
  planLabel,
  remaining,
  crowded,
  paceOf,
  span,
  type QuotaAccount,
  type QuotaWindow,
} from "./usage";

// The tower looks ahead. The sidebar already lists every session; here a
// session only appears as the one to open for a reason worth acting on.
export type Severity = "danger" | "warning" | "info";
export const kinds = [
  "燃料",
  "异常",
  "等你",
  "上下文",
  "停滞",
  "登录",
  "主机",
  "沉寂",
] as const;
export type Kind = (typeof kinds)[number];
export type Lead = {
  key: string;
  kind: Kind;
  severity: Severity;
  title: string;
  detail: string;
  alternate?: string;
  // When it happens. Problems already on the table are due now.
  due: number;
  target?: NodeRow;
  // The reading behind it lives in the fuel deck.
  fuel?: string;
};

export const stallAfter = 3_600_000;
export const quietAfter = 7 * 86_400_000;
// A quota that runs out within this span needs attention before anything else.
const soon = 3_600_000;

type Item = {
  row: NodeRow;
  project: string;
  host: string;
  provider: string;
  kind: Signal;
  // Milliseconds since the last activity, by the host's clock. Missing when
  // the host gave no usable time.
  age?: number;
};

export function fleetItems(projects: readonly NodeRow[], now: number) {
  const items: Item[] = [];
  for (const project of projects)
    for (const row of tasks(project)) {
      const agent = row.a!;
      items.push({
        row,
        project: project.name,
        host: agent.ref.hostId,
        provider: agent.provider?.trim() || "未标注",
        kind: signal(row),
        age:
          lastActive(row.time, now) === "时间未知"
            ? undefined
            : Math.max(0, now - row.time),
      });
    }
  return items;
}

const quoted = (row: NodeRow) => "「" + row.name + "」";

// A group that holds a clearly larger share of the subset than of the whole
// fleet: errors piling up on one host, or questions waiting in one project.
export function skew(
  subset: readonly Item[],
  all: readonly Item[],
  pick: (item: Item) => string,
) {
  if (subset.length < 2) return;
  const totals = new Map<string, number>();
  for (const item of all)
    totals.set(pick(item), (totals.get(pick(item)) ?? 0) + 1);
  // One host or one project can't stand out from itself.
  if (totals.size < 2) return;
  const counts = new Map<string, number>();
  for (const item of subset)
    counts.set(pick(item), (counts.get(pick(item)) ?? 0) + 1);
  let found: { value: string; count: number; lift: number } | undefined;
  for (const [value, count] of counts) {
    const share = count / subset.length;
    const lift = share / ((totals.get(value) ?? count) / all.length);
    if (count < 2 || share < 0.5 || lift < 1.5) continue;
    if (
      !found ||
      count > found.count ||
      (count === found.count && lift > found.lift)
    )
      found = { value, count, lift };
  }
  return found;
}

function oldest(items: readonly Item[]) {
  return items.reduce<Item | undefined>(
    (best, item) =>
      item.age !== undefined && (!best || item.age > (best.age ?? -1))
        ? item
        : best,
    undefined,
  );
}

export function accountName(account: QuotaAccount) {
  return account.name + (account.plan ? " " + planLabel(account.plan) : "");
}

type Forecast = {
  severity: Severity;
  due: number;
  window: QuotaWindow;
  text: string;
  note: string;
};

// The one reading per plan worth a line: spent, spent before the reset at the
// current pace, or close to the limit with no pace to go by.
export function quotaForecast(
  account: QuotaAccount,
  now: number,
): Forecast | undefined {
  if (account.problem) return;
  const backup = hasBackupCredits(account) ? creditPool(account) : undefined;
  let found: Forecast | undefined;
  const rank = { danger: 0, warning: 1, info: 2 };
  for (const window of account.windows) {
    if (
      window.used === undefined ||
      (window.resetsAt !== undefined && window.resetsAt <= now)
    )
      continue;
    const pace = paceOf(window, now);
    const reserve = "剩余 " + remaining(window.used);
    const reset =
      window.resetsAt === undefined
        ? ""
        : span(window.resetsAt - now) + "后重置";
    let next: Forecast | undefined;
    if (pace.verdict === "empty")
      next = {
        severity: backup ? "info" : "danger",
        due: now,
        window,
        text: window.name + " 已用尽",
        note: [backup && "点数余额 " + backup.value, reset]
          .filter(Boolean)
          .join(" · "),
      };
    else if (
      pace.verdict === "over" &&
      pace.runsOutAt !== undefined &&
      (window.resetsAt === undefined || pace.runsOutAt < window.resetsAt)
    )
      next = {
        severity: pace.runsOutAt - now <= soon ? "danger" : "warning",
        due: pace.runsOutAt,
        window,
        text: window.name + " · 预计 " + span(pace.runsOutAt - now) + "后用尽",
        note: [reserve, reset].filter(Boolean).join(" · "),
      };
    else if (window.tone === "danger")
      next = {
        severity: "warning",
        due: window.resetsAt ?? now,
        window,
        text: window.name + " · " + reserve,
        note: reset,
      };
    else if (pace.verdict === "tight" && window.tone === "warning")
      next = {
        severity: "info",
        due: window.resetsAt ?? now,
        window,
        text: window.name + " · " + reserve,
        note: reset,
      };
    if (
      next &&
      (!found ||
        rank[next.severity] < rank[found.severity] ||
        (next.severity === found.severity && next.due < found.due))
    )
      found = next;
  }
  return found;
}

// Where the next session has room: the plan furthest from its limits, on the
// online host of that plan with the least work running right now.
export function roomiest(
  accounts: readonly QuotaAccount[],
  items: readonly Item[],
  online: ReadonlySet<string>,
  now: number,
  except: QuotaAccount,
) {
  let found: { account: QuotaAccount; host: string; used: number } | undefined;
  for (const account of accounts) {
    if (account === except || account.problem || account.partial) continue;
    if (quotaForecast(account, now)) continue;
    const window = limitingWindow(account);
    if (!window || (window.resetsAt !== undefined && window.resetsAt <= now))
      continue;
    const used = window.used!;
    const hosts = account.hosts.filter((id) => online.has(id));
    if (!hosts.length) continue;
    const busy = (id: string) =>
      items.filter((item) => item.host === id && item.kind === "执行中").length;
    const host = hosts.reduce((best, id) =>
      busy(id) < busy(best) ? id : best,
    );
    if (!found || used < found.used) found = { account, host, used };
  }
  return found;
}

export type Scene = {
  projects: readonly NodeRow[];
  usage: ReadonlyMap<string, HostUsage>;
  accounts: readonly QuotaAccount[];
  hosts: readonly Pick<Host, "serverId" | "label" | "status">[];
  now: number;
};

const severities: Record<Severity, number> = { danger: 0, warning: 1, info: 2 };

export function foresight({
  projects,
  usage,
  accounts,
  hosts,
  now,
}: Scene): Lead[] {
  const leads: Lead[] = [];
  const items = fleetItems(projects, now);
  const names = new Map(hosts.map((host) => [host.serverId, host.label]));
  const label = (id: string) => names.get(id) ?? id;
  const online = new Set(
    hosts.filter((host) => host.status === "online").map((h) => h.serverId),
  );

  const usable = accounts.some(
    (account) => !account.problem && !account.partial && !depleted(account),
  );
  for (const account of accounts) {
    if (account.problem) {
      leads.push({
        key: "login:" + account.key,
        kind: account.problem.startsWith("登录") ? "登录" : "燃料",
        severity: usable ? "info" : "warning",
        title: [accountName(account), account.hosts.map(label).join("、")].join(
          " · ",
        ),
        detail: account.problem,
        due: now,
        fuel: account.key,
      });
      continue;
    }
    const forecast = quotaForecast(account, now);
    if (!forecast) continue;
    const spare =
      forecast.severity !== "info" &&
      roomiest(accounts, items, online, now, account);
    leads.push({
      key: "quota:" + account.key,
      kind: "燃料",
      severity: forecast.severity,
      title: accountName(account) + " " + forecast.text,
      detail: forecast.note,
      alternate: spare
        ? [
            label(spare.host),
            accountName(spare.account),
            "剩余 " + remaining(spare.used),
          ].join(" · ")
        : undefined,
      due: forecast.due,
      fuel: account.key,
    });
  }

  const errors = items.filter((item) => item.kind === "异常");
  if (errors.length) {
    const latest = errors.reduce((best, item) =>
      (item.age ?? Infinity) < (best.age ?? Infinity) ? item : best,
    );
    const host = skew(errors, items, (item) => item.host);
    const cluster = host ?? skew(errors, items, (item) => item.provider);
    leads.push({
      key: "error",
      kind: "异常",
      severity: "danger",
      title:
        errors.length === 1
          ? quoted(latest.row) + "报异常"
          : errors.length + " 个会话报异常",
      detail: cluster
        ? (host ? label(host.value) : cluster.value) +
          " · " +
          cluster.count +
          "/" +
          errors.length +
          " 异常"
        : errors.length === 1
          ? latest.project
          : latest.project + " · " + latest.row.name,
      due: now,
      target: latest.row,
    });
  }

  const waiting = items.filter(
    (item) => item.kind === "待回答" || item.kind === "待确认",
  );
  if (waiting.length) {
    const first = oldest(waiting) ?? waiting[0];
    const project = skew(waiting, items, (item) => item.project);
    const parts = [
      waiting.length > 1 ? first.row.name : "",
      first.age === undefined
        ? ""
        : (waiting.length === 1 ? "已等 " : "最长等待 ") + span(first.age),
      project ? project.value + " · " + project.count + " 个" : "",
    ].filter(Boolean);
    leads.push({
      key: "waiting",
      kind: "等你",
      severity: "warning",
      title:
        waiting.length === 1
          ? quoted(first.row) +
            (first.kind === "待确认" ? "等你确认" : "等你回答")
          : waiting.length + " 个会话在等你回答或确认",
      detail: parts.join(" · "),
      due: now,
      target: first.row,
    });
  }

  const full = items
    .filter((item) => !item.row.counts.closed)
    .map((item) => {
      const agent = item.row.a!;
      return {
        item,
        load: contextLoad(usage.get(agent.ref.hostId)?.get(agent.ref.id)),
      };
    })
    .filter(({ load }) => load !== undefined && load >= crowded)
    .sort((left, right) => right.load! - left.load!);
  if (full.length) {
    const { item, load } = full[0];
    const percent = "剩余 " + remaining(load! * 100);
    leads.push({
      key: "context",
      kind: "上下文",
      severity: load! >= 0.95 ? "danger" : "warning",
      title:
        full.length === 1
          ? quoted(item.row) + "上下文 " + percent
          : full.length + " 个会话上下文逼近上限",
      detail:
        (full.length === 1 ? item.project : item.row.name + " · " + percent) +
        " · " +
        item.kind,
      due: now,
      target: item.row,
    });
  }

  // A turn that has said nothing for an hour. Leftover shells and subagents
  // keep a session busy without its own turn moving, so they don't count.
  const stalled = items.filter(
    (item) =>
      item.kind === "执行中" &&
      turnActive(item.row.a!) &&
      item.age !== undefined &&
      item.age >= stallAfter,
  );
  if (stalled.length) {
    const first = oldest(stalled)!;
    leads.push({
      key: "stalled",
      kind: "停滞",
      severity: "warning",
      title:
        stalled.length === 1
          ? quoted(first.row) + "已停滞 " + span(first.age!)
          : stalled.length + " 个会话停滞超过 1 小时",
      detail:
        stalled.length === 1
          ? first.project
          : first.row.name + " · 最长 " + span(first.age!),
      due: now,
      target: first.row,
    });
  }

  const away = hosts.filter((host) => host.status !== "online");
  if (away.length)
    leads.push({
      key: "hosts",
      kind: "主机",
      severity: "info",
      title:
        away.length === 1
          ? away[0].label + connectionNames[away[0].status]
          : away.length + " 台主机未连接",
      detail:
        away.length === 1
          ? ""
          : away
              .map((host) => host.label + " · " + connectionNames[host.status])
              .join("　"),
      due: now,
    });

  const quiet = items.filter(
    (item) =>
      (item.kind === "本轮结束" || item.kind === "空闲 / 休眠") &&
      item.age !== undefined &&
      item.age >= quietAfter,
  );
  if (quiet.length) {
    const project = skew(quiet, items, (item) => item.project);
    leads.push({
      key: "quiet",
      kind: "沉寂",
      severity: "info",
      title: quiet.length + " 个会话沉寂超过 7 天",
      detail: project ? project.value + " · " + project.count + " 个" : "",
      due: now,
    });
  }

  return leads.sort(
    (left, right) =>
      severities[left.severity] - severities[right.severity] ||
      left.due - right.due ||
      kinds.indexOf(left.kind) - kinds.indexOf(right.kind),
  );
}

// The banner counts what lies ahead instead of repeating the first line.
export function briefLine(leads: readonly Lead[], online: number) {
  if (!online) return { severity: "info" as Severity, text: "暂无在线主机" };
  const danger = leads.filter((lead) => lead.severity === "danger").length;
  if (danger)
    return {
      severity: "danger" as Severity,
      text: danger + " 项紧急",
    };
  const warning = leads.filter((lead) => lead.severity === "warning").length;
  if (warning)
    return {
      severity: "warning" as Severity,
      text: warning + " 项预警",
    };
  return { severity: "info" as Severity, text: "航行正常" };
}

// The soonest moment a plan's window starts over, among the plans in view.
export function nextReset(accounts: readonly QuotaAccount[], now: number) {
  let soonest: number | undefined;
  for (const account of accounts)
    for (const window of account.windows)
      if (
        !account.problem &&
        window.used !== undefined &&
        window.resetsAt !== undefined &&
        window.resetsAt > now &&
        (soonest === undefined || window.resetsAt < soonest)
      )
        soonest = window.resetsAt;
  return soonest;
}

export type Pulse = {
  key: string;
  name: string;
  total: number;
  need: number;
  error: number;
  running: number;
  hosts: number;
  parts: Record<Signal, number>;
  // Sessions last active within an hour, and within a day.
  hour: number;
  day: number;
  latest?: number;
  quiet: boolean;
};

// One line per project with sessions: what it is made of now and how fresh
// its activity is. Projects that need you come first, then the liveliest.
export function projectPulse(projects: readonly NodeRow[], now: number) {
  const rows: Pulse[] = [];
  for (const project of projects) {
    const items = fleetItems([project], now);
    if (!items.length) continue;
    const parts = Object.fromEntries(
      signals.map((name) => [name, 0]),
    ) as Record<Signal, number>;
    let hour = 0,
      day = 0,
      latest: number | undefined;
    for (const item of items) {
      parts[item.kind]++;
      if (item.age === undefined) continue;
      if (item.age < 3_600_000) hour++;
      if (item.age < 86_400_000) day++;
      if (latest === undefined || item.age < latest) latest = item.age;
    }
    rows.push({
      key: project.key,
      name: project.name,
      total: items.length,
      need: project.need,
      error: project.counts.error,
      running: project.counts.running,
      hosts: new Set(items.map((item) => item.host)).size,
      parts,
      hour,
      day,
      latest,
      quiet: latest === undefined || latest >= quietAfter,
    });
  }
  return rows.sort(
    (left, right) =>
      right.need - left.need ||
      right.hour - left.hour ||
      (left.latest ?? Infinity) - (right.latest ?? Infinity) ||
      left.name.localeCompare(right.name, "zh-CN"),
  );
}

// Highlight the leading project in place, including when the list expands.
export function busiestProject(rows: readonly Pulse[]) {
  return rows.reduce<Pulse | undefined>(
    (best, row) => (row.hour > (best?.hour ?? 0) ? row : best),
    undefined,
  );
}
