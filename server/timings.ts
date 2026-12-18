import { flightWindow, range, searches, type Leg } from "../shared/flight";
import type { Period, Report, Timings } from "../shared/outcomes";

export type Run = (args: string[]) => Promise<{ stdout: string }>;

type Page = Leg & { expected?: number; cursor?: string; seen: number };
type Match = { id: string; createdAt: string; mergedAt: string };
type Connection = {
  issueCount: number;
  nodes: Match[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
};

function query(pages: Page[]) {
  const fields = pages.map((part, i) => {
    const q = searches.merged + range(part) + " sort:created-asc";
    const after = part.cursor ? ",after:" + JSON.stringify(part.cursor) : "";
    return `p${i}:search(type:ISSUE,query:"${q}",first:100${after}) {
      issueCount pageInfo { endCursor hasNextPage }
      nodes { ... on PullRequest { id createdAt mergedAt } }
    }`;
  });
  return [
    "api",
    "graphql",
    "--hostname",
    "github.com",
    "-f",
    "query=query OrbitTimings { viewer { login } " + fields.join(" ") + " }",
  ];
}

// Search exposes at most 1,000 nodes per query. Bisect dense intervals
// rather than treating the accessible prefix as a representative sample.
function bisect(part: Leg) {
  const middle = Math.floor((part.start + part.end) / 2000) * 1000;
  if (middle <= part.start) throw Error("indivisible interval");
  return [
    { start: part.start, end: middle, seen: 0 },
    { start: middle, end: part.end, seen: 0 },
  ];
}

export async function collectTimings(
  run: Run,
  days: Period,
  report: Report,
): Promise<Timings> {
  const { trend } = report.flow;
  if (!trend || !report.merged.total) return null;
  const queue: Page[] = [];
  flightWindow(days, report.asOf).legs.forEach((part, i) => {
    const expected = trend[i];
    if (expected > 1000) queue.push(...bisect(part));
    else if (expected) queue.push({ ...part, expected, seen: 0 });
  });
  const seconds: number[] = [];
  const ids = new Set<string>();
  try {
    // Bound each response and the work done by a single dashboard visit.
    // Never return a median when even one page is missing.
    const deadline = Date.now() + 22_000;
    while (queue.length) {
      if (Date.now() > deadline) return null;
      const batch = queue.splice(0, 10);
      const groups = [batch.slice(0, 5), batch.slice(5)].filter(
        (g) => g.length,
      );
      const replies = await Promise.all(
        groups.map(async (parts) => {
          const { stdout } = await run(query(parts));
          const { data, errors } = JSON.parse(stdout);
          if (errors?.length || data?.viewer?.login !== report.login)
            throw Error("stale data");
          return parts.map((part, i) => ({
            part,
            page: data["p" + i] as Connection,
          }));
        }),
      );
      for (const { part, page } of replies.flat()) {
        const { issueCount, nodes, pageInfo } = page;
        if (
          !Number.isSafeInteger(issueCount) ||
          issueCount < 0 ||
          (part.expected !== undefined && part.expected !== issueCount)
        )
          return null;
        if (issueCount > 1000) {
          queue.push(...bisect(part));
          continue;
        }
        if (
          !Array.isArray(nodes) ||
          nodes.length !== Math.min(100, issueCount - part.seen)
        )
          return null;
        for (const item of nodes) {
          const start = Date.parse(item.createdAt);
          const end = Date.parse(item.mergedAt);
          if (
            !item.id ||
            ids.has(item.id) ||
            !Number.isFinite(end - start) ||
            start > end ||
            end <= part.start ||
            end > part.end
          )
            return null;
          seconds.push((end - start) / 1000);
          ids.add(item.id);
        }
        const seen = part.seen + nodes.length;
        const more = seen < issueCount;
        if (pageInfo.hasNextPage !== more) return null;
        if (pageInfo.hasNextPage) {
          const cursor = pageInfo.endCursor;
          if (!cursor || cursor === part.cursor) return null;
          queue.push({ ...part, seen, cursor, expected: issueCount });
        }
      }
    }
    if (seconds.length !== report.merged.total) return null;
    seconds.sort((a, b) => a - b);
    const mid = Math.floor(seconds.length / 2);
    const medianSeconds =
      seconds.length % 2 ? seconds[mid] : (seconds[mid - 1] + seconds[mid]) / 2;
    const underHour = seconds.filter((t) => t < 3600).length;
    const longer = seconds.filter((t) => t >= 86400).length;
    return {
      medianSeconds,
      underHour,
      longer,
      oneTo24Hours: seconds.length - underHour - longer,
    };
  } catch {
    return null;
  }
}
