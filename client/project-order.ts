import { type Config, type NodeRow } from "./model";

export type Header = { index: number; center: number };

export function insertionSlot(headers: Header[], y: number) {
  if (!headers.length) return;
  const order = [...headers].sort((left, right) => left.index - right.index);
  return (
    order.find((header) => y < header.center)?.index ??
    order[order.length - 1].index + 1
  );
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
