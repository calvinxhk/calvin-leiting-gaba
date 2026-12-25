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

import {
  assignTones,
  guessIcon,
  mixedTone,
  type FleetTone,
  type MachineIcon,
  type ZoneTone,
} from "./zones";

export const connectionNames: Record<Host["status"], string> = {
  idle: "未连接",
  connecting: "连接中",
  online: "在线",
  offline: "离线",
  error: "连接异常",
};

type HostProfile = Config["hostProfiles"][string];
export type Machine = Host &
  HostProfile & {
    original: string;
    // What the zone wears: the user's choice, or one assigned to it.
    tone: ZoneTone;
    icon: MachineIcon;
  };

export function setHostProfile(
  config: Config,
  serverId: string,
  profile: HostProfile,
): Config {
  const hostProfiles = { ...config.hostProfiles };
  const alias = profile.alias.trim();
  const note = profile.note.trim();
  const { pinned, color, glyph } = profile;
  if (alias || note || pinned || color || glyph)
    hostProfiles[serverId] = {
      alias,
      note,
      pinned,
      ...(color && { color }),
      ...(glyph && { glyph }),
    };
  else delete hostProfiles[serverId];
  return { ...config, hostProfiles };
}

// Where the order of the hosts themselves is kept in `Config.manual`.
export const hostListKey = "hosts";

// A server ID identifies one daemon, not necessarily a physical machine.
// A new daemon with the same name must never take over a saved selection.
export function hostDirectory(
  hosts: readonly Host[],
  profiles: Config["hostProfiles"] = {},
  // Hosts in the order the user dragged them to. Later ones follow by name.
  order: readonly string[] = [],
  // One colour for every machine, or a colour each.
  fleet: FleetTone = mixedTone,
): Machine[] {
  const rank = new Map(order.map((id, index) => [id, index]));
  const place = (id: string) => rank.get(id) ?? order.length;
  const tones = assignTones(hosts, (id) => profiles[id]?.color, fleet);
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
        color: profile?.color,
        glyph: profile?.glyph,
        tone: tones.get(host.serverId)!,
        icon: profile?.glyph ?? guessIcon(alias + " " + host.label),
      };
    },
  );
  return machines
    .map((host) => ({ ...host, label: hostLabel(machines, host.serverId) }))
    .sort(
      (left, right) =>
        Number(right.pinned) - Number(left.pinned) ||
        place(left.serverId) - place(right.serverId) ||
        compareNames(left.label, right.label) ||
        left.serverId.localeCompare(right.serverId),
    );
}

// A host already owns its folders and sessions in the full tree. Only the
// project totals and their order depend on which hosts are in scope.
export function hostRoot(
  all: NodeRow,
  hostIds: readonly string[],
  config: Config,
) {
  const ids = new Set(hostIds);
  const projects: NodeRow[] = [];
  for (const project of all.children) {
    const machines = project.children.filter(
      (node) => !!node.h && ids.has(node.h.serverId),
    );
    if (machines.length)
      projects.push(branchRow(project.key, project.name, "product", machines));
  }
  const root = branchRow(all.key, all.name, all.level, projects);
  sortChildren(root, config);
  return root;
}

// Whether a host is in the saved scope. An empty scope holds every host.
export function inScope(config: Pick<Config, "hostScopes">, hostId: string) {
  return !config.hostScopes.length || config.hostScopes.includes(hostId);
}

export function fleetView(
  hosts: Machine[],
  ws: W[],
  agents: A[],
  config: Config,
) {
  const all = build(hosts, ws, agents, config);
  const scopes = config.hostScopes;
  // In directory order, so the header leads with the same host as the picker.
  const selection = hosts.filter((host) => scopes.includes(host.serverId));
  const scoped = scopes.length ? hostRoot(all, scopes, config) : all;
  const root = visibleRoot(scoped, config);
  return {
    all,
    scoped,
    root,
    selection,
    scopeName: !scopes.length
      ? "全部主机"
      : !selection.length
        ? "主机已移除"
        : selection[0].label +
          (selection.length > 1 ? " +" + (selection.length - 1) : ""),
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
