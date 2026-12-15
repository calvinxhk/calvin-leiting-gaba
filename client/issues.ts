import type { NodeRow } from "./model";

// Only an explicitly connected public repository is queried. Never infer a
// network destination from a working directory, title or Git remote.
const owner = "[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?";
const name = "[a-z0-9_.-]{1,100}";
const repository = new RegExp("^(" + owner + ")/(" + name + ")$", "i");
export function repoName(value: string) {
  const trimmed = value
    .trim()
    .replace(/^https:\/\/github\.com\//i, "")
    .replace(/\/$/, "");
  const match = repository.exec(trimmed);
  return match && !/^\.{1,2}$/.test(match[2]) && !match[1].includes("--")
    ? trimmed.toLowerCase()
    : "";
}

export type IssueRef = { repo: string; number: number };
export function issueUrl(ref: IssueRef) {
  const repo = repoName(ref.repo);
  return repo && Number.isSafeInteger(ref.number) && ref.number > 0
    ? "https://github.com/" + repo + "/issues/" + ref.number
    : "";
}

// Links in visible session titles work offline too. They aren't evidence
// of an issue's title, status, or visibility on GitHub.
const mentions = new RegExp(
  "(?:^|[^a-z0-9_./@-])(?:https://github\\.com/(" +
    owner +
    "/" +
    name +
    ")/issues/|(" +
    owner +
    "/" +
    name +
    ")#)([1-9][0-9]{0,14})(?![a-z0-9_-])",
  "gi",
);
export function issueMentions(sessions: readonly NodeRow[], projectRepo = "") {
  const result = new Map<string, IssueRef & { session: NodeRow }>();
  for (const session of sessions) {
    if (!session.a?.title) continue;
    // A short reference is meaningful only within a linked project.
    if (projectRepo) {
      for (const hit of session.a.title.matchAll(
        /\bissue\s*#([1-9][0-9]{0,14})(?![a-z0-9_-])/gi,
      )) {
        const ref = { repo: projectRepo, number: Number(hit[1]) };
        const url = issueUrl(ref);
        if (url && !result.has(url)) result.set(url, { ...ref, session });
      }
    }
    for (const hit of session.a.title.matchAll(mentions)) {
      const ref = { repo: repoName(hit[1] || hit[2]), number: Number(hit[3]) };
      const url = issueUrl(ref);
      if (url && !result.has(url)) result.set(url, { ...ref, session });
    }
  }
  return result;
}

export type Issue = IssueRef & {
  title: string;
  labels: string[];
  updated: string;
};
export function readIssues(repo: string, body: unknown) {
  if (!Array.isArray(body)) throw Error("GitHub 返回的列表格式有误。");
  const issues = new Map<number, Issue>();
  for (const item of body) {
    if (
      !item ||
      typeof item !== "object" ||
      "pull_request" in item ||
      item.state !== "open" ||
      typeof item.title !== "string" ||
      !item.title.trim() ||
      !issueUrl({ repo, number: item.number })
    )
      continue;
    const labels: string[] = [];
    if (Array.isArray(item.labels))
      for (const label of item.labels) {
        const value = typeof label === "string" ? label : label?.name;
        if (typeof value === "string" && value.trim())
          labels.push(value.trim());
      }
    issues.set(item.number, {
      repo,
      number: item.number,
      title: item.title.replace(/\s+/g, " ").trim().slice(0, 256),
      labels,
      updated:
        typeof item.updated_at === "string" &&
        Number.isFinite(Date.parse(item.updated_at))
          ? item.updated_at
          : "",
    });
  }
  return [...issues.values()];
}

export function rankIssues(
  issues: Issue[],
  refs: ReturnType<typeof issueMentions>,
) {
  return issues
    .map((issue) => {
      const session = refs.get(issueUrl(issue))?.session;
      const urgent = issue.labels.find((label) =>
        /(?:^|[\s:/_-])(p[01]|urgent|critical|blocker|high)(?:$|[\s:/_-])|紧急|高优先级/i.test(
          label,
        ),
      );
      const bug = issue.labels.find((label) =>
        /\bbug\b|缺陷|故障/i.test(label),
      );
      const help = issue.labels.find((label) =>
        /good first issue|help wanted|需要帮助/i.test(label),
      );
      const label = urgent || bug || help;
      const why = [session && "会话提及", label && "标签 " + label]
        .filter(Boolean)
        .join(" · ");
      return {
        issue,
        session,
        reason: why || "最近更新",
        priority: (session ? 8 : 0) + (urgent ? 4 : bug ? 2 : help ? 1 : 0),
      };
    })
    .sort(
      (a, b) =>
        b.priority - a.priority ||
        (Date.parse(b.issue.updated) || 0) -
          (Date.parse(a.issue.updated) || 0) ||
        b.issue.number - a.issue.number,
    );
}

export async function fetchIssues(value: string, signal: AbortSignal) {
  const repo = repoName(value);
  if (!repo) throw Error("请输入 GitHub 上的所有者和仓库名。");
  // Browsers support redirect and referrer policies in addition to the
  // shared React Native fetch options.
  const options = {
    method: "GET",
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
    headers: { Accept: "application/vnd.github+json" },
    signal,
  } as const;
  const response = await fetch(
    "https://api.github.com/repos/" +
      repo +
      "/issues?state=open&sort=updated&direction=desc&per_page=50",
    options,
  );
  if (response.status === 404)
    throw Error("找不到公开仓库，请核对名称和可见性。");
  if (response.status === 403 || response.status === 429)
    throw Error("GitHub 暂时限制了访问，请稍后刷新。");
  if (!response.ok) throw Error("GitHub 读取失败（" + response.status + "）。");
  return readIssues(repo, await response.json());
}
