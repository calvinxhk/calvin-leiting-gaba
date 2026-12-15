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
