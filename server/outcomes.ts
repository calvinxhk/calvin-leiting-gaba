import type { RpcInput } from "@getpaseo/plugin";
import { type Outcomes, type Period, outcomes } from "../shared/outcomes";

// One fixed read-only request to the installation's GitHub CLI. No tokens,
// repo names, checkout paths, commit text, or issue bodies are requested.
const query = `query Orbit($from:DateTime!, $to:DateTime!, $opened:String!, $merged:String!, $completed:String!) {
  viewer { login contributionsCollection(from:$from, to:$to) { totalCommitContributions } }
  opened: search(query:$opened, type:ISSUE, first:1) { issueCount }
  merged: search(query:$merged, type:ISSUE, first:1) { issueCount }
  completed: search(query:$completed, type:ISSUE, first:1) { issueCount }
}`;

export function githubArgs(days: Period, now: number) {
  const stamp = (time: number) =>
    new Date(time).toISOString().replace(/\.\d+Z$/, "Z");
  const from = stamp(now - Number(days) * 86_400_000);
  const to = stamp(now);
  const range = from + ".." + to;
  return [
    "api",
    "graphql",
    "--hostname",
    "github.com",
    "-f",
    "query=" + query,
    "-f",
    "from=" + from,
    "-f",
    "to=" + to,
    "-f",
    "opened=is:pr author:@me created:" + range,
    "-f",
    "merged=is:pr author:@me is:merged merged:" + range,
    "-f",
    "completed=is:issue assignee:@me is:closed reason:completed closed:" +
      range,
  ];
}

async function fetchCounts(
  run: Run,
  days: Period,
  now: number,
): Promise<Outcomes> {
  try {
    const { stdout } = await run(githubArgs(days, now));
    const { data, errors } = JSON.parse(stdout);
    if (errors?.length) return { status: "failed" };
    return outcomes.output.parse({
      status: "ready",
      login: data.viewer.login,
      asOf: now,
      commits: data.viewer.contributionsCollection.totalCommitContributions,
      opened: data.opened.issueCount,
      merged: data.merged.issueCount,
      completed: data.completed.issueCount,
    });
  } catch (error) {
    const problem = error as { code?: string; stderr?: string };
    if (problem?.code === "ENOENT") return { status: "missing" };
    if (
      /gh auth login|not logged|bad credentials|HTTP 401/i.test(
        problem?.stderr ?? "",
      )
    )
      return { status: "login" };
    // Keep subprocess output and the local environment out of client errors.
    return { status: "failed" };
  }
}

type Run = (args: string[]) => Promise<{ stdout: string }>;
export function createOutcomes(run: Run) {
  const cache = new Map<Period, Extract<Outcomes, { status: "ready" }>>();
  const pending = new Map<Period, Promise<Outcomes>>();
  let sequence = 0;
  let identity: { login?: string; sequence: number } = { sequence: 0 };
  return async ({ days, refresh }: RpcInput<typeof outcomes>) => {
    const now = Date.now();
    const cached = cache.get(days);
    if (!refresh && cached && now - cached.asOf < 300_000) return cached;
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
}
