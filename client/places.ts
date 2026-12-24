import {
  projectless,
  projectLocations,
  scratchHosts,
  type ProjectLocation,
} from "./creation";
import type { Machine } from "./hosts";
import { folderTitle, shortWorkspaceId, type NodeRow, type W } from "./model";
import { projectWorkspaces } from "./sidebar";
import { recentWorkspaces } from "./workspace-info";

// Where a session starts: in a workspace, or on a host with no project, in a
// folder the host sets aside for it.
export type Place = { workspace: W } | { scratch: string };

export const scratchName = "从头开始";
export const placeHost = (place: Place) =>
  "workspace" in place ? place.workspace.ref.hostId : place.scratch;
export const samePlace = (one: Place | undefined, other: Place) =>
  !!one &&
  ("workspace" in one
    ? "workspace" in other && one.workspace.ref.key === other.workspace.ref.key
    : "scratch" in other && one.scratch === other.scratch);

// A place reads as its sidebar row does: the project, then the workspace.
export type PlaceName = { title: string; detail: string };
export function placeName(
  place: Place,
  projects: readonly NodeRow[],
): PlaceName {
  if ("scratch" in place) return { title: scratchName, detail: "" };
  const { workspace } = place;
  const name = folderTitle(workspace);
  if (workspace.project === null) return { title: name, detail: "" };
  const project = projects.find((item) =>
    projectWorkspaces(item).some(({ ref }) => ref.key === workspace.ref.key),
  );
  const title = project?.name || workspace.projectDisplayName?.trim() || name;
  return { title, detail: name === title ? "" : name };
}
export const placeLabel = ({ title, detail }: PlaceName) =>
  [title, detail].filter(Boolean).join(" · ");

export type PlaceItem = {
  workspace: W;
  label: string;
  // Set when a sibling has the same name.
  id?: string;
  branch?: string;
};
export type PlaceProject = {
  key: string;
  name: string;
  project: NodeRow;
  // Where a new workspace of this project would go.
  location?: ProjectLocation;
  items: PlaceItem[];
};
export type PlaceZone = {
  machine: Machine;
  projects: PlaceProject[];
  // Whether a session may start here with no project.
  scratch: boolean;
};

// Every place a session can start, laid out as the sidebar is: by host, then
// by project. Hosts that are away have nowhere to start one.
export function placeZones(
  hosts: readonly Machine[],
  scopes: readonly string[],
  projects: readonly NodeRow[],
  available: (workspace: W) => W | undefined,
): PlaceZone[] {
  return scratchHosts(hosts, scopes).map((host) => ({
    machine: host as Machine,
    scratch: true,
    projects: projects.flatMap((project) => {
      const all = projectWorkspaces(project);
      if (projectless(all)) return [];
      const mine = all.flatMap((workspace) => {
        const live =
          workspace.ref.hostId === host.serverId && available(workspace);
        return live ? [live] : [];
      });
      // One sidebar project may gather several of the host's own.
      const parts = new Map<string, W[]>();
      for (const workspace of mine) {
        const key = workspace.project?.id ?? "";
        const part = parts.get(key);
        if (part) part.push(workspace);
        else parts.set(key, [workspace]);
      }
      return [...parts].map(([id, workspaces]) => {
        const [location] = projectLocations(workspaces);
        const names = new Map<string, number>();
        for (const workspace of workspaces) {
          const name = folderTitle(workspace);
          names.set(name, (names.get(name) ?? 0) + 1);
        }
        return {
          key: JSON.stringify([host.serverId, project.key, id]),
          name: parts.size > 1 && location?.name ? location.name : project.name,
          project,
          location,
          items: workspaces.map((workspace) => {
            const label = folderTitle(workspace);
            const { branch } = workspace;
            return {
              workspace,
              label,
              ...(names.get(label)! > 1 && {
                id: "#" + shortWorkspaceId(workspace.ref.id),
              }),
              ...(branch &&
                branch !== label &&
                !/^(main|master)$/.test(branch) && { branch }),
            };
          }),
        };
      });
    }),
  }));
}

export const zoneSize = (zones: readonly PlaceZone[]) =>
  zones.reduce(
    (total, { projects }) =>
      projects.reduce((sum, { items }) => sum + items.length, total),
    0,
  );

// Keeps a project whole when its own name matches, and otherwise only the
// workspaces that do. Starting from scratch is not something to search for.
export function filterZones(zones: PlaceZone[], text: string): PlaceZone[] {
  const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return zones;
  const has = (...parts: (string | undefined)[]) => {
    const target = parts.filter(Boolean).join(" ").toLowerCase();
    return words.every((word) => target.includes(word));
  };
  return zones
    .map((zone) => ({
      ...zone,
      scratch: false,
      projects: zone.projects.flatMap((project) => {
        const items = has(project.name)
          ? project.items
          : project.items.filter(({ label, branch }) =>
              has(zone.machine.label, project.name, label, branch),
            );
        return items.length ? [{ ...project, items }] : [];
      }),
    }))
    .filter(({ projects }) => projects.length > 0);
}

// Where the button points when no workspace is on screen: the one it pointed
// at before, then the last one used, then a host with nothing chosen on it.
export function defaultPlace(
  previous: string | undefined,
  projects: readonly NodeRow[],
  hosts: readonly Machine[],
  scopes: readonly string[],
  currentHostId: string | undefined,
  available: (workspace: W) => W | undefined,
): Place | undefined {
  const recent = recentWorkspaces(projects).filter(
    ({ workspace }) =>
      workspace.project !== null || workspace.ref.key === previous,
  );
  const kept = recent.find(({ workspace }) => workspace.ref.key === previous);
  for (const item of kept ? [kept, ...recent] : recent) {
    const workspace = available(item.workspace);
    if (workspace) return { workspace };
  }
  const online = scratchHosts(hosts, scopes);
  const host =
    online.find(({ serverId }) => serverId === currentHostId) ?? online[0];
  return host && { scratch: host.serverId };
}
