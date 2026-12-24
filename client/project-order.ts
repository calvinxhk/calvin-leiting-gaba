import { type Config, type NodeRow } from "./model";
import type { SidebarLine } from "./sidebar";

export type Header = { index: number; center: number };

// Measurements arrive out of order and may skip unmounted rows. Find the
// first matching sibling without copying and sorting on each pointer move.
export function insertionSlot(headers: Iterable<Header>, y: number) {
  let before = Infinity;
  let last = -1;
  for (const { index, center } of headers) {
    if (y < center) before = Math.min(before, index);
    last = Math.max(last, index);
  }
  if (last < 0) return;
  return before === Infinity ? last + 1 : before;
}

// Keep the positions of projects hidden by scope, visibility or offline hosts.
// The original visible order can differ from the all-host order for activity sorts.
export function reorderProject(
  config: Config,
  all: NodeRow,
  visible: NodeRow,
  source: string,
  slot: number,
) {
  const keys = visible.children.map((project) => project.key);
  const from = keys.indexOf(source);
  const to = slot > from ? slot - 1 : slot;
  if (from < 0 || to === from || to < 0 || to >= keys.length) return config;
  keys.splice(from, 1);
  keys.splice(to, 0, source);
  const active = new Set(keys);
  const online = all.children.map((project) => project.key);
  const previous = config.manual[all.key] ?? [];
  const known = new Set(previous);
  const connected = new Set(online);
  const order = [...previous, ...online.filter((key) => !known.has(key))];
  let current = 0;
  const merged = order.map((key) =>
    connected.has(key) ? online[current++] : key,
  );
  let index = 0;
  return {
    ...config,
    sort: { ...config.sort, product: "自定义" as const },
    manual: {
      ...config.manual,
      [all.key]: merged.map((key) => (active.has(key) ? keys[index++] : key)),
    },
  };
}

// Sessions are ordered per project. A drag moves one session among the
// siblings on screen and leaves every other session of the project, such as
// those in another workspace or on an offline host, where it was.
export function reorderSessions(
  config: Config,
  store: string,
  shown: string[],
  source: string,
  slot: number,
) {
  const keys = [...shown];
  const from = keys.indexOf(source);
  const to = slot > from ? slot - 1 : slot;
  if (from < 0 || to === from || to < 0 || to >= keys.length) return config;
  keys.splice(from, 1);
  keys.splice(to, 0, source);
  const visible = new Set(keys);
  // Coming from creation time, the screen is the only order that counts.
  const previous =
    config.sort.agent === "自定义" ? (config.manual[store] ?? []) : [];
  const known = new Set(previous);
  // Sessions without a place are shown first, so they are listed first.
  const order = [...shown.filter((key) => !known.has(key)), ...previous];
  let index = 0;
  return {
    ...config,
    sort: { ...config.sort, agent: "自定义" as const },
    manual: {
      ...config.manual,
      [store]: order.map((key) => (visible.has(key) ? keys[index++] : key)),
    },
  };
}

export type DragGroup = {
  id: string;
  // Where the order is saved in `Config.manual`.
  store: string;
  level: "product" | "agent";
  keys: string[];
  names: string[];
};

// Each draggable row and the siblings it can move among: projects across the
// list, sessions inside their own workspace or flat project.
export function dragGroups(root: NodeRow | undefined, lines: SidebarLine[]) {
  const groups = new Map<string, DragGroup>();
  if (root && root.children.length > 1) {
    const projects: DragGroup = {
      id: root.key,
      store: root.key,
      level: "product",
      keys: root.children.map((project) => project.key),
      names: root.children.map((project) => project.name),
    };
    for (const key of projects.keys) groups.set(key, projects);
  }
  const sessions = new Map<string, DragGroup>();
  for (const line of lines) {
    const siblings = line.parent.children;
    if (!line.n.a || line.signal || siblings.length < 2) continue;
    const id = line.group ?? line.parent.key;
    let group = sessions.get(id);
    if (!group) {
      group = {
        id,
        store: line.parent.key,
        level: "agent",
        keys: siblings.map((session) => session.key),
        names: siblings.map((session) => session.name),
      };
      sessions.set(id, group);
    }
    groups.set(line.n.key, group);
  }
  return groups;
}
