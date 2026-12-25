import {
  branchRow,
  stageCounts,
  folderTitle,
  hostOrderKey,
  shortWorkspaceId,
  sortChildren,
  tasks,
  type Config,
  type Host,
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
  // The only workspace of a project, which shares the project's row.
  home?: W;
  // Where this row remembers whether it is folded, when not under its key.
  store?: string;
  // Pressing the row opens its workspace. A button at the end lists sessions.
  opens?: boolean;
  // The workspaces in `n`, side by side in one row, and the one on screen.
  berths?: { active?: string };
  // A row that stands for several projects: the idle ones of a list, or all
  // that a folded host holds.
  marks?: "idle" | "dock";
  // The last row of its host's zone.
  tail?: boolean;
  // Inside a zone, a project and all that belongs to it share one card. These
  // are its first and last rows.
  cap?: boolean;
  foot?: boolean;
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
function branches(
  project: NodeRow,
  sessions: NodeRow[],
  config: Config,
  named: (workspace: W, sessions: NodeRow[]) => string,
) {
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
    const name = named(workspace, list);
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

// Projects without a session have nothing going on. They keep to one row at
// the end of the list, so the ones in use stay together.
export function splitIdle(root: NodeRow) {
  const active = root.children.filter((project) => project.total > 0);
  const idle = root.children.filter((project) => !project.total);
  // A shelf for one project would take the same room as the project.
  return idle.length < 2
    ? { active: [...active, ...idle], idle: [] }
    : { active, idle };
}

export type RowOptions = {
  opened?: ReadonlySet<string>;
  // Set while a status tab is active. The list then holds the matching
  // sessions themselves.
  narrowed?: boolean;
  // Rearranging or tuning rows needs every project in reach.
  whole?: boolean;
};

// Where a status tab remembers that a workspace's sessions are folded.
const sessionsKey = (workspace: W) => "t:s:" + workspace.ref.key;

// A session started from scratch has a workspace nobody named. Where sessions
// are not listed, its own title is what tells it apart.
export function berthName(workspace: W, sessions: NodeRow[]) {
  return workspace.project === null && sessions.length
    ? sessions[0].name
    : folderTitle(workspace);
}

// Work happens in workspaces, so those are what the list opens. Sessions are
// the tabs Paseo shows beside it and are not repeated here. A project with one
// workspace shares its row, and one with several heads a group of buttons. A
// status tab is opened to see its sessions, so there each workspace has a row
// with the matching ones under it, and all tabs share the folds made in them.
export function sidebarRows(
  root: NodeRow,
  config: Config,
  selection: Selection,
  options: RowOptions = {},
): SidebarLine[] {
  if (config.workspaceView === "flat")
    return sessionRows(root, config, selection, options);
  const { opened, whole, narrowed = false } = options;
  const currentProject = selectedProject(root.children, selection);
  const activeWorkspace = selectedWorkspaceKey(currentProject, selection);
  const output: SidebarLine[] = [];

  function appendProject(project: NodeRow, parent: NodeRow, index: number) {
    const selected = project === currentProject;
    const sessions = tasks(project);
    const container = {
      ...project,
      key: "sessions:" + project.key,
      children: sessions,
    };
    sortChildren(container, config);
    // The row of one workspace, and the sessions that belong under it.
    function appendWorkspace(
      line: Pick<SidebarLine, "n" | "parent" | "index" | "showHost" | "home">,
      workspace: W,
      children: NodeRow[],
      nested: boolean,
    ) {
      const store = sessionsKey(workspace);
      const folded =
        !narrowed ||
        !children.length ||
        (!opened?.has(line.n.key) && (config.fold[store] ?? false));
      const shown = folded ? [] : children;
      const active = selected && "w:" + workspace.ref.key === activeWorkspace;
      const session = active
        ? shown.find(({ a }) => a?.ref.key === selection.agentKey)
        : undefined;
      output.push({
        ...line,
        folded,
        store,
        opens: !workspace.pending,
        current: active && !session,
      });
      const siblings = { ...container, children: shown };
      shown.forEach((child, childIndex) =>
        output.push({
          n: child,
          parent: siblings,
          index: childIndex,
          folded: false,
          current: child === session,
          showHost: false,
          nested,
          group: line.n.key,
        }),
      );
    }
    const workspaces = projectWorkspaces(project);
    if (workspaces.length === 1) {
      const [home] = workspaces;
      return appendWorkspace(
        { n: project, parent, index, showHost: false, home },
        home,
        container.children,
        false,
      );
    }
    const store = (narrowed ? "t:" : "") + project.key;
    const folded = !opened?.has(project.key) && (config.fold[store] ?? false);
    output.push({
      n: project,
      parent,
      index,
      folded,
      store,
      current: selected && (folded || !activeWorkspace),
      showHost: false,
    });
    if (folded) return;
    const list = branches(
      project,
      container.children,
      config,
      narrowed ? folderTitle : berthName,
    );
    if (!narrowed && !whole) {
      output.push({
        n: { ...list, level: "folder" },
        parent: list,
        index: 0,
        folded: false,
        current: false,
        showHost: project.children.length > 1,
        berths: { active: selected ? activeWorkspace : undefined },
      });
      return;
    }
    list.children.forEach((workspace, workspaceIndex) =>
      appendWorkspace(
        {
          n: workspace,
          parent: list,
          index: workspaceIndex,
          showHost: project.children.length > 1,
        },
        workspace.w!,
        workspace.children,
        true,
      ),
    );
  }

  const { active, idle } =
    whole || narrowed ? { active: root.children, idle: [] } : splitIdle(root);
  const main = { ...root, children: active };
  active.forEach((project, index) => appendProject(project, main, index));
  if (idle.length) {
    const shelf = branchRow("idle:" + root.key, "空闲项目", "product", idle);
    // With nothing in use, the idle projects are the list.
    const folded = config.fold[shelf.key] ?? active.length > 0;
    output.push({
      n: shelf,
      parent: main,
      index: active.length,
      folded,
      current: false,
      showHost: false,
      marks: "idle",
    });
    // The project on screen keeps its row, in the place it has when open.
    idle.forEach((project, index) => {
      if (!folded || project === currentProject)
        appendProject(project, shelf, index);
    });
  }
  return output;
}

// The flat layout: projects with their sessions directly inside.
function sessionRows(
  root: NodeRow,
  config: Config,
  selection: Selection,
  { opened }: RowOptions,
): SidebarLine[] {
  const currentProject = selectedProject(root.children, selection);
  const output: SidebarLine[] = [];
  root.children.forEach((project, index) => {
    const selected = project === currentProject;
    const expanded = opened?.has(project.key) ?? selected;
    const folded =
      !project.total || (!expanded && (config.fold[project.key] ?? true));
    const sessions = folded ? [] : tasks(project);
    const currentSession =
      selected && selection.agentKey
        ? sessions.find((child) => child.a?.ref.key === selection.agentKey)
        : undefined;
    output.push({
      n: project,
      parent: root,
      index,
      folded,
      current: selected && !currentSession,
      showHost: false,
    });
    const parent = {
      ...project,
      key: "sessions:" + project.key,
      children: sessions,
    };
    sortChildren(parent, config);
    parent.children.forEach((session, sessionIndex) =>
      output.push({
        n: session,
        parent,
        index: sessionIndex,
        folded: false,
        current: session === currentSession,
        showHost: project.children.length > 1,
        nested: false,
      }),
    );
  });
  return output;
}

// Where a row can be found again. A project repeats under each host section.
export const lineId = (line: Pick<SidebarLine, "n" | "section">) =>
  (line.section ? line.section + "|" : "") + line.n.key;

// The projects each host holds, in the order its zone lists them. A zone the
// user has arranged keeps its own order. Until then it follows the fleet's.
export function hostSections(root: NodeRow, config: Config) {
  const sections = new Map<string, NodeRow[]>();
  for (const project of root.children)
    for (const machine of project.children) {
      if (!machine.h) continue;
      const id = machine.h.serverId;
      const projects = sections.get(id) ?? [];
      projects.push(branchRow(project.key, project.name, "product", [machine]));
      sections.set(id, projects);
    }
  if (config.sort.product === "自定义")
    for (const [id, projects] of sections) {
      const saved = config.manual[hostOrderKey(id)];
      if (!saved) continue;
      const rank = new Map(saved.map((key, index) => [key, index]));
      const place = ({ key }: NodeRow) => rank.get(key) ?? saved.length;
      projects.sort((a, b) => place(a) - place(b));
    }
  return sections;
}

// Hosts lead and each carries the projects it holds. A project on two hosts
// appears under both, holding only that host's workspaces. Project keys stay
// the same, so folds, creators and visibility follow the project as before.
export function hostSidebarRows(
  root: NodeRow,
  config: Config,
  selection: Selection,
  // The machines in view, in display order.
  hosts: readonly Host[],
  options: RowOptions = {},
): SidebarLine[] {
  const sections = hostSections(root, config);
  if (!sections.size) return [];
  const output: SidebarLine[] = [];
  let index = 0;
  // A machine that is away or empty keeps its plate, below the ones with
  // work on them. A tab only holds results, so it leaves them out.
  const busy = hosts.filter((host) => sections.has(host.serverId));
  const rest = hosts.filter((host) => !sections.has(host.serverId));
  for (const host of options.narrowed ? busy : [...busy, ...rest]) {
    const id = host.serverId;
    const projects = sections.get(id) ?? [];
    const head = branchRow("host:" + id, host.label, "host", projects);
    head.h = host;
    const folded = !projects.length || (config.fold[head.key] ?? false);
    const from = output.length;
    output.push({
      n: head,
      parent: root,
      index: index++,
      folded,
      current: false,
      showHost: false,
      section: id,
    });
    if (folded) {
      const { active, idle } = splitIdle(head);
      const docked = active.length ? active : idle;
      if (docked.length)
        output.push({
          n: branchRow("dock:" + id, head.name, "host", docked),
          parent: root,
          index: 0,
          folded,
          current: false,
          showHost: false,
          section: id,
          marks: "dock",
        });
    } else {
      const sub = branchRow(id, root.name, root.level, projects);
      const lines = sidebarRows(sub, config, selection, options);
      lines.forEach((line, place) => {
        const next = lines[place + 1];
        output.push({
          ...line,
          section: id,
          cap: line.n.level === "product" && !line.marks,
          foot: !line.marks && (!next || next.n.level === "product"),
          // Rows only move within their own host.
          group: id + "|" + (line.group ?? line.parent.key),
        });
      });
    }
    if (output.length > from) output[output.length - 1].tail = true;
  }
  return output;
}
