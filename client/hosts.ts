import {
  branchRow,
  build,
  compareNames,
  hostLabel,
  projectVisible,
  sortChildren,
  visibleRoot,
  type A,
  type Config,
  type Host,
  type NodeRow,
  type W,
} from "./model";

export const connectionNames: Record<Host["status"], string> = {
  idle: "未连接",
  connecting: "连接中",
  online: "在线",
  offline: "离线",
  error: "连接异常",
};

type HostProfile = Config["hostProfiles"][string];
export type Machine = Host & HostProfile & { original: string };

export function setHostProfile(
  config: Config,
  serverId: string,
  profile: HostProfile,
): Config {
  const hostProfiles = { ...config.hostProfiles };
  const alias = profile.alias.trim();
  const note = profile.note.trim();
  if (alias || note || profile.pinned)
    hostProfiles[serverId] = { alias, note, pinned: profile.pinned };
  else delete hostProfiles[serverId];
  return { ...config, hostProfiles };
}

// A server ID identifies one daemon, not necessarily a physical machine.
// A new daemon with the same name must never take over a saved selection.
export function hostDirectory(
  hosts: readonly Host[],
  profiles: Config["hostProfiles"] = {},
): Machine[] {
  const machines = Array.from(
    new Map(hosts.map((host) => [host.serverId, host])).values(),
    (host) => {
      const profile = profiles[host.serverId];
      const alias = profile?.alias.trim() || "";
      return {
        ...host,
        alias,
        original: host.label,
        label: alias || host.label.trim() || host.serverId,
        note: profile?.note || "",
        pinned: profile?.pinned ?? false,
      };
    },
  );
  return machines
    .map((host) => ({ ...host, label: hostLabel(machines, host.serverId) }))
    .sort(
      (left, right) =>
        Number(right.pinned) - Number(left.pinned) ||
        compareNames(left.label, right.label) ||
        left.serverId.localeCompare(right.serverId),
    );
}

// A host already owns its folders and sessions in the full tree. Only the
// project totals and their order depend on which host is in scope.
export function hostRoot(all: NodeRow, hostId: string, config: Config) {
  const projects: NodeRow[] = [];
  for (const project of all.children) {
    const host = project.children.find((node) => node.h?.serverId === hostId);
    if (host)
      projects.push(branchRow(project.key, project.name, "product", [host]));
  }
  const root = branchRow(all.key, all.name, all.level, projects);
  sortChildren(root, config);
  return root;
}

export function fleetView(
  hosts: Machine[],
  ws: W[],
  agents: A[],
  config: Config,
) {
  const all = build(hosts, ws, agents, config);
  const selected = hosts.find((host) => host.serverId === config.hostScope);
  const scoped = config.hostScope
    ? hostRoot(all, config.hostScope, config)
    : all;
  const root = visibleRoot(scoped, config);
  return {
    all,
    scoped,
    root,
    selected,
    scopeName: config.hostScope ? selected?.label || "主机已移除" : "全部主机",
    online: hosts.filter((host) => host.status === "online").length,
  };
}

// Match the totals the user will see when selecting this host, including
// project visibility and the per-scope empty-project rule.
export function hostCounts(all: NodeRow, config: Config) {
  const counts = new Map<
    string,
    { projects: number; sessions: number; need: number; running: number }
  >();
  for (const project of all.children) {
    for (const machine of project.children) {
      if (
        !machine.h ||
        !projectVisible({ ...project, total: machine.total }, config)
      )
        continue;
      const id = machine.h.serverId;
      const count = counts.get(id) ?? {
        projects: 0,
        sessions: 0,
        need: 0,
        running: 0,
      };
      count.projects++;
      count.sessions += machine.total;
      count.need += machine.need;
      count.running += machine.counts.running;
      counts.set(id, count);
    }
  }
  return counts;
}
