import { folderTitle, type NodeRow, type W } from "./model";

export type WorkspaceItem = {
  workspace: W;
  label: string;
  sessions: number;
  collection?: string;
};

export type DirectoryGroup = {
  key: string;
  hostId: string;
  directory: string;
  items: WorkspaceItem[];
};

export function workspaceCount(project: NodeRow) {
  let count = 0;
  for (const host of project.children)
    for (const folder of host.children) count += folder.folders?.length ?? 0;
  return count;
}

// Workspaces across projects, the most recently used first.
export function recentWorkspaces(projects: readonly NodeRow[]) {
  return projects
    .flatMap((project) => {
      const times = new Map<string, number>();
      for (const host of project.children)
        for (const folder of host.children)
          for (const { w, time } of folder.children)
            if (w)
              times.set(w.ref.key, Math.max(times.get(w.ref.key) ?? 0, time));
      return workspaceGroups(project).flatMap(({ items }) =>
        items.map((item) => ({
          ...item,
          project: project.name,
          time: Math.max(
            times.get(item.workspace.ref.key) ?? 0,
            Date.parse(String(item.workspace.lastPromptAt)) || 0,
          ),
        })),
      );
    })
    .sort((left, right) => right.time - left.time);
}

// Share the location caption, never the navigation target. A collection may
// contain several workspaces and identical paths on two hosts are unrelated.
export function workspaceGroups(project: NodeRow) {
  const groups = new Map<string, DirectoryGroup>();
  for (const host of project.children) {
    for (const folder of host.children) {
      const totals = new Map<string, number>();
      for (const session of folder.children) {
        if (!session.w) continue;
        const key = session.w.ref.key;
        totals.set(key, (totals.get(key) ?? 0) + 1);
      }
      for (const workspace of folder.folders ?? []) {
        const { ref, directory } = workspace;
        const key = JSON.stringify([
          ref.hostId,
          directory || null,
          directory ? null : ref.key,
        ]);
        let group = groups.get(key);
        if (!group) {
          group = { key, hostId: ref.hostId, directory, items: [] };
          groups.set(key, group);
        }
        group.items.push({
          workspace,
          label: folderTitle(workspace),
          sessions: totals.get(ref.key) ?? 0,
          collection: folder.collection,
        });
      }
    }
  }
  return [...groups.values()];
}
