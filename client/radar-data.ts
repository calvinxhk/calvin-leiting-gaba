import { stageLabels } from "./stages";
import { elapsed } from "./time";
import { branchRow, tasks, type NodeRow } from "./model";

export type RadarFilter = {
  project: string;
  status: string;
  age: string;
  provider: string;
};
export const allFilters: RadarFilter = {
  project: "",
  status: "",
  age: "",
  provider: "",
};

export const ages = [
  "1 小时内",
  "1–6 小时",
  "6–24 小时",
  "24 小时以上",
  "时间未知",
] as const;
export const intervals = ["近 1h", "1–6h", "6–24h", "24h+", "未知"];
export type Age = (typeof ages)[number];
export const signals = [
  "待回答",
  "待确认",
  "异常",
  "执行中",
  "本轮结束",
  "空闲 / 休眠",
] as const;
export type Signal = (typeof signals)[number];

export function needsAction(kind: Signal) {
  return kind === "待回答" || kind === "待确认" || kind === "异常";
}

export function matchesSignal(status: string, kind: Signal) {
  if (!status) return true;
  if (status === "待处理") return needsAction(kind);
  if (status === stageLabels.finished)
    return kind === "本轮结束" || kind === "空闲 / 休眠";
  return status === kind;
}

export function lastActive(time: number, now: number): Age {
  // A small clock difference between a remote daemon and the phone is normal.
  if (!Number.isFinite(time) || time <= 0 || time > now + 300_000)
    return ages[4];
  const hours = (now - time) / 3_600_000;
  return ages[hours < 1 ? 0 : hours < 6 ? 1 : hours < 24 ? 2 : 3];
}

export function signal(row: NodeRow): Signal {
  if (row.counts.input) return "待回答";
  if (row.counts.permission) return "待确认";
  if (row.counts.error) return "异常";
  if (row.counts.running) return "执行中";
  if (row.counts.finished) return "本轮结束";
  return "空闲 / 休眠";
}

// The chart layers and the project row use the same order and counts.
export function projectSignals({ counts }: NodeRow): Record<Signal, number> {
  return {
    待回答: counts.input,
    待确认: counts.permission,
    异常: counts.error,
    执行中: counts.running,
    本轮结束: counts.finished,
    "空闲 / 休眠": counts.idle + counts.closed,
  };
}

export type Echo = {
  age: Age;
  time: number;
  signal: Signal;
  hostId: string;
  provider: string;
};

export type RadarProject = {
  node: NodeRow;
  echoes: Echo[];
  periods: number[];
  hostCount: number;
  latest: string;
};

// The radar and the list use exactly the same deduplicated, visible tree.
// There is one timestamp per session. These are ages, never an event history.
export function radarData(root: NodeRow, now: number, filter: RadarFilter) {
  const selected = root.children.find((node) => node.key === filter.project);
  const ageCounts = new Map<Age, number>(ages.map((age) => [age, 0]));
  const signalCounts = new Map<Signal, number>(
    signals.map((name) => [name, 0]),
  );
  const sessions: NodeRow[] = [];
  const workspaces = new Set<string>();
  const providers = new Set<string>();
  const machines = new Set<string>();
  let recent = 0;
  let waiting: NodeRow | undefined;
  const hasConstraint = filter.status || filter.age || filter.provider;
  const projects: RadarProject[] = [];
  for (const project of root.children) {
    const projectHosts = new Set<string>();
    let newest: NodeRow | undefined;
    const echoes: Echo[] = [];
    const periods = ages.map(() => 0);
    const rows: NodeRow[] = [];
    const inScope = !selected || project === selected;
    for (const row of tasks(project)) {
      if (row.need && (!waiting || row.time < waiting.time)) waiting = row;
      const provider = row.a!.provider?.trim() || "未标注";
      if (filter.provider && filter.provider !== provider) continue;
      const kind = signal(row);
      const age = lastActive(row.time, now);
      if (inScope && (!filter.age || age === filter.age))
        signalCounts.set(kind, signalCounts.get(kind)! + 1);
      if (!matchesSignal(filter.status, kind)) continue;
      if (inScope) ageCounts.set(age, ageCounts.get(age)! + 1);
      periods[ages.indexOf(age)]++;
      if (filter.age && age !== filter.age) continue;
      const agent = row.a!;
      const hostId = agent.ref.hostId;
      projectHosts.add(hostId);
      if (age !== ages[4] && (!newest || row.time > newest.time)) newest = row;
      rows.push(row);
      echoes.push({ age, time: row.time, signal: kind, hostId, provider });
      if (inScope) {
        if (age === ages[0]) recent++;
        sessions.push(row);
        workspaces.add(agent.workspace.key);
        machines.add(hostId);
        providers.add(provider);
      }
    }
    // Keep a selected project reachable if a second filter yields no sessions.
    // Otherwise skip empty sectors: a project without sessions has nothing
    // on the radar, unless no project has any and the sectors are the map.
    if (
      !rows.length &&
      selected !== project &&
      (hasConstraint || root.total > 0)
    )
      continue;
    projects.push({
      node: hasConstraint
        ? branchRow(project.key, project.name, "product", rows)
        : project,
      echoes,
      periods,
      hostCount: projectHosts.size,
      latest: newest ? elapsed(newest.a!.lastActivityAt, now) : "",
    });
  }
  sessions.sort(
    (left, right) => right.need - left.need || right.time - left.time,
  );
  return {
    projects,
    selected,
    sessions,
    now,
    waiting,
    recent,
    ageCounts,
    signalCounts,
    workspaceCount: workspaces.size,
    providerCount: providers.size,
    machineCount: machines.size,
    summary: branchRow("selection", "", "product", sessions),
  };
}

export type RadarData = ReturnType<typeof radarData>;

export type Source = "主机" | "提供方";
export type SourceRow = {
  id: string;
  name: string;
  total: number;
  parts: number[];
  combined?: number;
};

// Limit the number of labels and paths. A folded row carries every remaining
// session so a large fleet still balances on both sides of the diagram.
export function sourceRows(
  projects: RadarProject[],
  by: Source,
  names: ReadonlyMap<string, string>,
): SourceRow[] {
  const sources = new Map<string, SourceRow>();
  projects.forEach(({ echoes }, target) => {
    for (const echo of echoes) {
      const id = by === "主机" ? echo.hostId : echo.provider;
      let source = sources.get(id);
      if (!source) {
        source = {
          id,
          name: by === "主机" ? (names.get(id) ?? id) : id,
          total: 0,
          parts: projects.map(() => 0),
        };
        sources.set(id, source);
      }
      source.total++;
      source.parts[target]++;
    }
  });
  const sorted = Array.from(sources.values()).sort(
    (left, right) =>
      right.total - left.total ||
      left.name.localeCompare(right.name, "zh-CN") ||
      left.id.localeCompare(right.id),
  );
  if (sorted.length <= 6) return sorted;
  const remaining = sorted.splice(5);
  const rest: SourceRow = {
    id: "",
    name: "其余 " + remaining.length + (by === "主机" ? " 台" : " 家"),
    parts: projects.map(() => 0),
    total: 0,
    combined: remaining.length,
  };
  for (const source of remaining) {
    rest.total += source.total;
    source.parts.forEach((count, index) => {
      rest.parts[index] += count;
    });
  }
  return [...sorted, rest];
}
