import type { RpcInput } from "@getpaseo/plugin";
import {
  type ActivityCount,
  type Outcomes,
  type Period,
  type Report,
  type Timings,
  outcomes,
  timings,
} from "../shared/outcomes";
import {
  ageBands,
  flightWindow,
  range,
  searches,
  waitingQuery,
} from "../shared/flight";
import { collectTimings, type Run } from "./timings";

const scopes = ["total", "public", "private"] as const;
type Scope = (typeof scopes)[number];

const visibility = (scope: Scope) => (scope === "total" ? "" : " is:" + scope);

// Only the login and counts leave gh. Search totals are independent of
// pagination, including periods with more than a thousand matches.
function summaryArgs(days: Period, now: number) {
  const { current, previous, legs } = flightWindow(days, now);
  const period = range(current);
  const fields: string[] = [];
  const add = (name: string, query: string) =>
    fields.push(
      `${name}: search(query:${JSON.stringify(query)}, type:ISSUE, first:1) { issueCount }`,
    );
  for (const [metric, filter] of Object.entries(searches))
    for (const scope of scopes)
      add(metric + "_" + scope, filter + period + visibility(scope));
  add("previous", searches.merged + range(previous));
  legs.forEach((leg, i) => add("leg" + i, searches.merged + range(leg)));
  const opened = searches.opened + period;
  add("accepted", opened + " is:merged");
  add("open", opened + " is:open");
  add("closed", opened + " is:closed is:unmerged");
  add("waiting", waitingQuery(now));
  for (const band of ageBands) add(band, waitingQuery(now, band));
  return [
    "api",
    "graphql",
    "--hostname",
    "github.com",
    "-f",
    `query=query Orbit { viewer { login } ${fields.join(" ")} }`,
  ];
}

// The contribution calendar can silently omit private work without read:user.
// Search commits by the same viewer and author date on default branches.
// Keep search items (including repository names and messages) inside gh.
async function commitCount(
  run: Run,
  login: string,
  range: string,
  scope: Scope,
) {
  try {
    const { stdout } = await run([
      "api",
      "search/commits",
      "--hostname",
      "github.com",
      "--method",
      "GET",
      "-f",
      "q=author:" + login + " author-date:" + range + visibility(scope),
      "-f",
      "per_page=1",
      "--jq",
      "{total_count, incomplete_results}",
    ]);
    const value = JSON.parse(stdout);
    return value.incomplete_results === false ? value.total_count : undefined;
  } catch (error) {
    // A failed commit search shouldn't hide available PR and issue counts.
    if (failure(error) !== "failed") throw error;
    return undefined;
  }
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

// Search indexes can change between requests. Never infer a private count
// by subtracting an incomplete or inconsistent public count from a total.
function activity([total, visible, hidden]: unknown[]): ActivityCount | null {
  if (!isCount(total)) return null;
  return {
    total,
    breakdown:
      isCount(visible) && isCount(hidden) && visible + hidden === total
        ? { public: visible, private: hidden }
        : null,
  };
}

function failure(error: unknown) {
  const problem = error as { code?: string; stderr?: string };
  if (problem?.code === "ENOENT") return "missing";
  if (
    /gh auth login|not logged|bad credentials|HTTP 401/i.test(
      problem?.stderr ?? "",
    )
  )
    return "login";
  return "failed";
}

async function fetchCounts(
  run: Run,
  days: Period,
  now: number,
): Promise<Outcomes> {
  const { current, legs } = flightWindow(days, now);
  try {
    const { stdout } = await run(summaryArgs(days, now));
    const { data, errors } = JSON.parse(stdout);
    const login = data?.viewer?.login;
    if (
      errors?.length ||
      typeof login !== "string" ||
      !/^[a-z0-9_-]+$/i.test(login)
    )
      return { status: "failed" };
    const count = (key: string) => {
      const value = data[key]?.issueCount;
      return isCount(value) ? value : null;
    };
    const summary = (metric: keyof typeof searches) =>
      activity(scopes.map((scope) => count(metric + "_" + scope)));
    const opened = summary("opened");
    const merged = summary("merged");
    const issues = summary("issues");
    if (!opened || !merged || !issues) return { status: "failed" };

    const trend = legs.map((_, i) => count("leg" + i));
    const accepted = count("accepted"),
      open = count("open"),
      closed = count("closed");
    const [recent, week, older] = ageBands.map(count);
    const flow = {
      previous: count("previous"),
      trend:
        trend.every(isCount) &&
        trend.reduce((a, b) => a + b, 0) === merged.total
          ? trend
          : null,
      cohort:
        accepted !== null &&
        open !== null &&
        closed !== null &&
        accepted + open + closed === opened.total
          ? { merged: accepted, open, closed }
          : null,
      waiting:
        recent !== null &&
        week !== null &&
        older !== null &&
        recent + week + older === count("waiting")
          ? { recent, week, older }
          : null,
    };
    const commits = activity(
      await Promise.all(
        scopes.map((scope) => commitCount(run, login, range(current), scope)),
      ),
    );
    return outcomes.output.parse({
      status: "ready",
      login,
      asOf: now,
      commits,
      opened,
      merged,
      issues,
      flow,
    });
  } catch (error) {
    // Keep subprocess output and the local environment out of client errors.
    return { status: failure(error) };
  }
}

export function createOutcomes(run: Run) {
  const cache = new Map<Period, Report>();
  const durations = new WeakMap<Report, Promise<Timings>>();
  const pending = new Map<Period, Promise<Outcomes>>();
  let sequence = 0;
  let identity: { login?: string; sequence: number } = { sequence: 0 };
  const read = async ({ days, refresh }: RpcInput<typeof outcomes>) => {
    const now = Date.now();
    const cached = cache.get(days);
    if (
      !refresh &&
      cached &&
      now - cached.asOf < 300_000 &&
      cached.commits?.breakdown &&
      cached.opened.breakdown &&
      cached.merged.breakdown &&
      cached.issues.breakdown &&
      Object.values(cached.flow).every((v) => v !== null)
    )
      return cached;
    const current = pending.get(days);
    if (current) return current;
    cache.delete(days);
    const request = ++sequence;
    const result = fetchCounts(run, days, now)
      .then((row) => {
        if (row.status === "failed") return row;
        // A slow result from an earlier account must not restore its numbers
        // after a different period discovers a logout or a new account.
        const login = row.status === "ready" ? row.login : undefined;
        if (identity.login !== login) {
          if (request < identity.sequence) return { status: "failed" } as const;
          cache.clear();
        }
        if (request > identity.sequence)
          identity = { login, sequence: request };
        if (row.status === "ready") cache.set(days, row);
        return row;
      })
      .finally(() => pending.delete(days));
    pending.set(days, result);
    return result;
  };
  const timing = async ({ days, asOf }: RpcInput<typeof timings>) => {
    const report = cache.get(days);
    if (!report || report.asOf !== asOf || Date.now() - asOf > 300_000)
      return null;
    let result = durations.get(report);
    if (!result) {
      result = collectTimings(run, days, report);
      durations.set(report, result);
    }
    const value = await result;
    if (!value) durations.delete(report);
    return cache.get(days) === report ? value : null;
  };
  return { read, timing };
}
