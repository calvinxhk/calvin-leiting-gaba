import {
  branchRow,
  stageCounts,
  folderTitle,
  shortWorkspaceId,
  sortChildren,
  tasks,
  type Config,
  type NodeRow,
  type W,
} from "./model";
import type { Focus } from "./stages";
import { workspaceCount } from "./workspace-info";

export type Selection = {
  agentKey?: string;
  workspaceKey?: string;
  currentHostId?: string;
};

export type SidebarLine = {
  n: NodeRow;
  parent: NodeRow;
  index: number;
  folded: boolean;
  current: boolean;
  showHost: boolean;
  nested?: boolean;
  // The workspace row a nested session sits under. Its siblings in `parent`
  // are the sessions of that workspace only.
  group?: string;
  // The host section a row sits in when the sidebar leads with hosts.
  section?: string;
};

export function selectedProject(projects: NodeRow[], selection: Selection) {
  if (!selection.agentKey && !selection.workspaceKey) return undefined;
  // The sidebar selection can arrive before the agent snapshot. A matching
  // workspace anchors the project, but only the exact agent gets highlighted.
  let workspaceProject: NodeRow | undefined;
  for (const project of projects) {
    for (const host of project.children) {
      for (const folder of host.children) {
        if (
          selection.agentKey &&
          folder.children.some(
            (child) => child.a?.ref.key === selection.agentKey,
          )
        )
          return project;
        if (
          selection.workspaceKey &&
          folder.folders?.some(
            (workspace) => workspace.ref.key === selection.workspaceKey,
          )
        ) {
          if (!selection.agentKey) return project;
          workspaceProject = project;
        }
      }
    }
  }
  return workspaceProject;
}

// Preserve projects opened by navigation while this sidebar is mounted.
// Only explicit disclosure clicks update the device's saved fold settings.
export function expandProject(opened: ReadonlySet<string>, key?: string) {
  if (!key || opened.has(key)) return opened;
  return new Set(opened).add(key);
}

export function selectedWorkspaceKey(
  project: NodeRow | undefined,
  selection: Selection,
) {
  if (!project) return;
  const ref = selection.agentKey
    ? tasks(project).find((item) => item.a?.ref.key === selection.agentKey)?.w
        ?.ref.key
    : undefined;
  const key = ref ?? selection.workspaceKey;
  return key ? "w:" + key : undefined;
}

export function projectWorkspaces(project: NodeRow): W[] {
  return project.children.flatMap((host) =>
    host.children.flatMap((folder) => folder.folders ?? []),
  );
}

// Presentation groups can combine several native workspaces. Split them by
// their actual refs for selection, ordering, and creating a session.
function branches(project: NodeRow, sessions: NodeRow[], config: Config) {
  const members = new Map<string, NodeRow[]>();
  for (const session of sessions) {
    const key = session.w!.ref.key;
    const list = members.get(key) ?? [];
    list.push(session);
    members.set(key, list);
  }
  const labels = new Map<string, number>();
  const rows = projectWorkspaces(project).map((workspace) => {
    const list = members.get(workspace.ref.key) ?? [];
    const name = folderTitle(workspace);
    const row = branchRow("w:" + workspace.ref.key, name, "folder", list);
    row.w = workspace;
    row.collection = config.collections[workspace.ref.key];
    row.time = Math.max(
      row.time,
      Date.parse(workspace.lastPromptAt || "") || 0,
    );
    const key = JSON.stringify([workspace.ref.hostId, name]);
    labels.set(key, (labels.get(key) ?? 0) + 1);
    return row;
  });
  for (const row of rows) {
    const { hostId, id } = row.w!.ref;
    if (labels.get(JSON.stringify([hostId, row.name]))! > 1)
      row.name += " · #" + shortWorkspaceId(id);
  }
  const parent = branchRow(
    "workspaces:" + project.key,
    project.name,
    "product",
    rows,
  );
  sortChildren(parent, config);
  return parent;
}

// Which sessions a status tab keeps.
export function sessionMatcher(focus: Focus) {
  return (session: NodeRow) => !!session.a && stageCounts(session)[focus] > 0;
}

// A copy of the tree holding only the kept sessions, with every count
// recalculated. Branches left without a session disappear with them.
export function narrowRoot(
  root: NodeRow,
  keep: (session: NodeRow, project: NodeRow) => boolean,
) {
  function prune(node: NodeRow, project: NodeRow): NodeRow | undefined {
    if (node.a) return keep(node, project) ? node : undefined;
    const children = node.children.flatMap(
      (child) => prune(child, project) ?? [],
    );
    if (!children.length) return undefined;
    const copy = branchRow(node.key, node.name, node.level, children);
    copy.h = node.h;
    copy.w = node.w;
    copy.collection = node.collection;
    const occupied = new Set(children.map((child) => child.w?.ref.key));
    copy.folders = node.folders?.filter((workspace) =>
      occupied.has(workspace.ref.key),
    );
    return copy;
  }
  return branchRow(
    root.key,
    root.name,
    root.level,
    root.children.flatMap((project) => prune(project, project) ?? []),
  );
}

// `narrowed` is passed while a status tab is active. Results start
// fully open, whatever the saved folds say, and the set lists what the user
// has closed since.
export function sidebarRows(
  root: NodeRow,
  config: Config,
  selection: Selection,
  opened?: ReadonlySet<string>,
  narrowed?: ReadonlySet<string>,
): SidebarLine[] {
  const currentProject = selectedProject(root.children, selection);
  const activeWorkspace = selectedWorkspaceKey(currentProject, selection);
  const output: SidebarLine[] = [];
  root.children.forEach((project, index) => {
    const selected = project === currentProject;
    const expanded = opened?.has(project.key) ?? selected;
    // Triage wants the sessions themselves, so results skip the workspace
    // level and sit directly under their project.
    const grouped =
      !narrowed &&
      config.workspaceView === "auto" &&
      workspaceCount(project) > 1;
    const folded = narrowed
      ? narrowed.has(project.key)
      : (!project.total && !grouped) ||
        (!expanded && (config.fold[project.key] ?? true));
    const sessions = folded ? [] : tasks(project);
    const currentSession =
      selected && selection.agentKey
        ? sessions.find((child) => child.a?.ref.key === selection.agentKey)
        : undefined;
    const line = {
      n: project,
      parent: root,
      index,
      folded,
      current: selected && !currentSession,
      showHost: false,
    };
    output.push(line);
    if (folded) return;
    const parent = {
      ...project,
      key: "sessions:" + project.key,
      children: sessions,
    };
    sortChildren(parent, config);
    function appendSessions(
      children: NodeRow[],
      nested: boolean,
      group?: string,
    ) {
      const container = { ...parent, children };
      children.forEach((session, sessionIndex) =>
        output.push({
          n: session,
          parent: container,
          index: sessionIndex,
          folded: false,
          current: session === currentSession,
          showHost: !nested && project.children.length > 1,
          nested,
          group,
        }),
      );
    }
    if (!grouped) return appendSessions(sessions, false);
    const workspaceParent = branches(project, sessions, config);
    workspaceParent.children.forEach((workspace, workspaceIndex) => {
      const active = selected && workspace.key === activeWorkspace;
      const collapsed =
        !workspace.total ||
        (!(opened?.has(workspace.key) ?? active) &&
          (config.fold[workspace.key] ?? false));
      if (active) line.current = false;
      output.push({
        n: workspace,
        parent: workspaceParent,
        index: workspaceIndex,
        folded: collapsed,
        current: active && (!currentSession || collapsed),
        showHost: project.children.length > 1,
      });
      if (!collapsed) appendSessions(workspace.children, true, workspace.key);
    });
  });
  return output;
}

// Hosts lead and each carries the projects it holds. A project on two hosts
// appears under both, holding only that host's workspaces. Project keys stay
// the same, so folds, creators and visibility follow the project as before.
export function hostSidebarRows(
  root: NodeRow,
  config: Config,
  selection: Selection,
  hostOrder: readonly string[],
  opened?: ReadonlySet<string>,
  narrowed?: ReadonlySet<string>,
): SidebarLine[] {
  const sections = new Map<string, NodeRow[]>();
  const machines = new Map<string, NodeRow>();
  for (const project of root.children)
    for (const machine of project.children) {
      if (!machine.h) continue;
      const id = machine.h.serverId;
      machines.set(id, machine);
      const projects = sections.get(id) ?? [];
      projects.push(branchRow(project.key, project.name, "product", [machine]));
      sections.set(id, projects);
    }
  const rank = (id: string) => {
    const index = hostOrder.indexOf(id);
    return index < 0 ? hostOrder.length : index;
  };
  const ids = [...sections.keys()].sort((a, b) => rank(a) - rank(b));
  const output: SidebarLine[] = [];
  ids.forEach((id, index) => {
    const projects = sections.get(id)!;
    const head = branchRow(
      "host:" + id,
      machines.get(id)!.name,
      "host",
      projects,
    );
    head.h = machines.get(id)!.h;
    const folded = narrowed
      ? narrowed.has(head.key)
      : (config.fold[head.key] ?? false);
    output.push({
      n: head,
      parent: root,
      index,
      folded,
      current: false,
      showHost: false,
      section: id,
    });
    if (folded) return;
    const sub = branchRow(root.key, root.name, root.level, projects);
    for (const line of sidebarRows(sub, config, selection, opened, narrowed))
      output.push({
        ...line,
        section: id,
        // Drag groups are per host, though the order is saved per project.
        group: id + "|" + (line.group ?? line.parent.key),
      });
  });
  return output;
}
