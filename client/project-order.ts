import { hostListKey, setHostProfile, type Machine } from "./hosts";
import { hostOrderKey, type Config, type Level, type NodeRow } from "./model";
import { hostSections, lineId, type SidebarLine } from "./sidebar";

export type Header = {
  index: number;
  center: number;
  // Buttons that flow over several lines are also told apart along the line.
  middle?: number;
  half?: number;
};

// Measurements arrive out of order and may skip unmounted rows. Find the
// first matching sibling without copying and sorting on each pointer move.
export function insertionSlot(headers: Iterable<Header>, y: number, x = 0) {
  let before = Infinity;
  let last = -1;
  for (const { index, center, middle, half = 0 } of headers) {
    const ahead =
      middle === undefined
        ? y < center
        : y < center - half || (y <= center + half && x < middle);
    if (ahead) before = Math.min(before, index);
    last = Math.max(last, index);
  }
  if (last < 0) return;
  return before === Infinity ? last + 1 : before;
}

// The rows after a drop, or nothing if it changes nothing.
function moved(shown: string[], source: string, slot: number) {
  const from = shown.indexOf(source);
  const to = slot > from ? slot - 1 : slot;
  if (from < 0 || to === from || to < 0 || to >= shown.length) return;
  const keys = [...shown];
  keys.splice(from, 1);
  keys.splice(to, 0, source);
  return keys;
}

// The saved order with the connected projects in the order shown now. Those
// on offline hosts keep their slots.
function mergeOrder(previous: string[], online: string[]) {
  const known = new Set(previous);
  const connected = new Set(online);
  let current = 0;
  return [...previous, ...online.filter((key) => !known.has(key))].map((key) =>
    connected.has(key) ? online[current++] : key,
  );
}

const projectKeys = (projects: NodeRow[]) => projects.map(({ key }) => key);

// Coming from another sort, every list starts from the order on screen, so a
// drag moves one project and no list falls back to an older arrangement.
function adoptOrder(config: Config, root: NodeRow): Config {
  if (config.sort.product === "自定义") return config;
  const manual = Object.fromEntries(
    Object.entries(config.manual).filter(
      ([key]) => !key.startsWith(hostOrderKey("")),
    ),
  );
  manual[root.key] = mergeOrder(
    config.manual[root.key] ?? [],
    projectKeys(root.children),
  );
  return {
    ...config,
    sort: { ...config.sort, product: "自定义" as const },
    manual,
  };
}

// Moves one project among the `shown` ones, in the fleet's list or in the
// zone of one host. Projects hidden by scope, visibility or offline hosts
// keep their positions. The original visible order can differ from the
// all-host order for activity sorts.
export function reorderProject(
  config: Config,
  root: NodeRow,
  shown: string[],
  source: string,
  slot: number,
  host?: string,
) {
  const keys = moved(shown, source, slot);
  if (!keys) return config;
  const active = new Set(keys);
  const base = adoptOrder(config, root);
  const store = host === undefined ? root.key : hostOrderKey(host);
  const online = projectKeys(
    host === undefined
      ? root.children
      : (hostSections(root, base).get(host) ?? []),
  );
  let index = 0;
  return {
    ...base,
    manual: {
      ...base.manual,
      [store]: mergeOrder(base.manual[store] ?? [], online).map((key) =>
        active.has(key) ? keys[index++] : key,
      ),
    },
  };
}

// Workspaces and sessions are ordered per project. A drag moves one row among
// the siblings on screen and leaves every other one of the project, such as
// those in another workspace or on an offline host, where it was.
export function reorderRows(
  config: Config,
  level: "folder" | "agent",
  store: string,
  shown: string[],
  source: string,
  slot: number,
): Config {
  const keys = moved(shown, source, slot);
  if (!keys) return config;
  const visible = new Set(keys);
  // Coming from another sort, the screen is the only order that counts.
  const previous =
    config.sort[level] === "自定义" ? (config.manual[store] ?? []) : [];
  const known = new Set(previous);
  const unplaced = shown.filter((key) => !known.has(key));
  // Sessions without a place are shown first and workspaces last, so they are
  // listed the same way.
  const order =
    level === "agent" ? [...unplaced, ...previous] : [...previous, ...unplaced];
  let index = 0;
  return {
    ...config,
    sort: { ...config.sort, [level]: "自定义" as const },
    manual: {
      ...config.manual,
      [store]: order.map((key) => (visible.has(key) ? keys[index++] : key)),
    },
  };
}

// Pinned hosts lead the list. One dropped among them is pinned as well, and
// one dropped below the others is not, so it stays where it was put.
export function reorderHost(
  config: Config,
  machines: readonly Machine[],
  source: string,
  slot: number,
): Config {
  const keys = moved(
    machines.map((machine) => machine.serverId),
    source,
    slot,
  );
  if (!keys) return config;
  const machine = machines.find((item) => item.serverId === source)!;
  const pinnedAt = (index: number) =>
    machines.find((item) => item.serverId === keys[index])?.pinned;
  const at = keys.indexOf(source);
  const pinned =
    pinnedAt(at + 1) === true ||
    (pinnedAt(at - 1) === false ? false : machine.pinned);
  return {
    ...(pinned === machine.pinned
      ? config
      : setHostProfile(config, source, { ...machine, pinned })),
    manual: {
      ...config.manual,
      [hostListKey]: mergeOrder(config.manual[hostListKey] ?? [], keys),
    },
  };
}

export type DragGroup = {
  id: string;
  // Where the order is saved in `Config.manual`. Projects are saved per list.
  store: string;
  level: Level;
  // The host whose zone the rows sit in.
  section?: string;
  // The rows on screen, and what each stands for.
  ids: string[];
  keys: string[];
  names: string[];
  // Side by side, over as many lines as they need.
  flow?: boolean;
};

// Each draggable row and the siblings it can move among: projects in their
// list or host zone, workspaces in their project, and sessions in their own
// workspace or flat project. Idle projects wait on their shelf.
export function dragGroups(lines: SidebarLine[]) {
  const groups = new Map<string, DragGroup>();
  const lists = new Map<string, DragGroup>();
  for (const line of lines) {
    const { n, parent, section, marks, berths } = line;
    if (berths) {
      if (n.children.length < 2) continue;
      const ids = n.children.map((child) => lineId({ n: child, section }));
      const group: DragGroup = {
        id: lineId(line),
        store: n.key,
        level: "folder",
        section,
        ids,
        keys: n.children.map((child) => child.key),
        names: n.children.map((child) => child.name),
        flow: true,
      };
      for (const id of ids) groups.set(id, group);
      continue;
    }
    const siblings = parent.children;
    if (
      n.level === "host" ||
      marks ||
      siblings.length < 2 ||
      parent.key.startsWith("idle:")
    )
      continue;
    const id = line.group ?? parent.key;
    let group = lists.get(id);
    if (!group) {
      group = {
        id,
        store: parent.key,
        level: n.level,
        section,
        ids: siblings.map((sibling) => lineId({ n: sibling, section })),
        keys: siblings.map((sibling) => sibling.key),
        names: siblings.map((sibling) => sibling.name),
      };
      lists.set(id, group);
    }
    groups.set(lineId(line), group);
  }
  return groups;
}

const depth = { host: 0, product: 1, folder: 2, agent: 3 };

// The row a group ends on: its last member, or the last of what is listed
// under that one. Dropping at the end draws its line below this row.
export function groupEnd(lines: SidebarLine[], group: DragGroup) {
  let end = lines.findIndex((line) => lineId(line) === group.ids.at(-1));
  if (end < 0) return;
  while (
    lines[end + 1] &&
    !lines[end + 1].marks &&
    depth[lines[end + 1].n.level] > depth[group.level]
  )
    end++;
  return lineId(lines[end]);
}
