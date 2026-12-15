// Logical pixels, independent of the screen's pixel density. The glyph can get
// smaller without making the action harder to hit.
export const regular = {
  symbol: 14,
  action: 13,
  hit: 30,
  row: 32,
  project: 13,
  title: 13,
  control: 12,
  secondary: 11,
  input: 13,
  radius: 7,
  indent: 18,
  gap: 6,
  avatar: 20,
  lamp: 9,
  // Row actions stay out of sight until the pointer reaches the row.
  finger: false,
};

// Phones and touch screens have larger type. Each primary
// action is at least 44 × 44. Inputs use 16 so iOS does not zoom on focus.
export const touch: Sizes = {
  symbol: 18,
  action: 17,
  hit: 44,
  row: 44,
  project: 16,
  title: 16,
  control: 14,
  secondary: 13,
  input: 16,
  radius: 10,
  indent: 22,
  gap: 6,
  avatar: 30,
  lamp: 11,
  finger: true,
};

const android: Sizes = { ...touch, hit: 48, row: 48 };

export type Sizes = typeof regular;

// Phones and tablets get finger-sized rows. A narrow desktop window is still
// driven by a mouse and keeps the dense layout.
export function sizesFor(layout?: { platform: "ios" | "android" | "web" }) {
  if (!layout) return regular;
  if (layout.platform === "android") return android;
  if (layout.platform !== "web") return touch;
  const { matchMedia } = globalThis as {
    matchMedia?: (query: string) => { matches: boolean };
  };
  return matchMedia?.("(pointer: coarse)").matches ? touch : regular;
}

// Tighten all four readouts together when the largest count needs more room.
export function compactStatus(
  width: number,
  total: number,
  fontScale: number,
  sizes: Sizes,
) {
  if (!width) return false;
  if (!sizes.finger && width < 272) return true;
  const digits = String(Math.max(0, total)).length;
  // Numbers sit above the labels. Allow for the signal next to the label,
  // plus the list margins and some breathing room between adjacent columns.
  const labelWidth = 2 * sizes.control * fontScale + 18;
  const numberWidth = digits * (sizes.finger ? 29 : 26) * 0.65 * fontScale;
  return width < 24 + 4 * (Math.max(labelWidth, numberWidth) + 20);
}

export const icons = {
  overview: "Radar",
  options: "SlidersHorizontal",
  add: "Plus",
  edit: "Pencil",
  pin: "Pin",
  check: "Check",
  grip: "GripVertical",
  product: "LayoutGrid",
  agent: "MessageSquare",
  host: "Monitor",
  folder: "Folder",
  workspace: "AppWindow",
  branch: "GitBranch",
  clock: "Clock3",
  id: "Hash",
  person: "UserRound",
  visible: "Eye",
  hidden: "EyeOff",
  left: "ChevronLeft",
  right: "ChevronRight",
  down: "ChevronDown",
  open: "ArrowUpRight",
  archive: "Archive",
  warn: "TriangleAlert",
  more: "Ellipsis",
  up: "ArrowUp",
  lower: "ArrowDown",
  checked: "SquareCheck",
  unchecked: "Square",
  rotateLeft: "RotateCcw",
  rotateRight: "RotateCw",
  zoomIn: "Plus",
  zoomOut: "Minus",
  close: "X",
  done: "CheckCheck",
} as const;

export type IconName = keyof typeof icons;
export const pluginName = "星港 ORBIT";
export const overviewName = "星港 · 会话总览";

// Project marks borrow one of a few hues so a project keeps its colour across
// hosts and sessions. The tint is mixed for the host's light or dark paper.
const hues = [213, 231, 263, 24, 41, 166, 184, 201];
export function projectTone(name: string, dark: boolean) {
  let hash = 0;
  for (const character of name)
    hash = (hash * 31 + character.codePointAt(0)!) >>> 0;
  const hue = hues[hash % hues.length];
  return dark
    ? {
        background: `hsla(${hue}, 44%, 59%, 0.18)`,
        foreground: `hsl(${hue}, 63%, 80%)`,
      }
    : {
        background: `hsla(${hue}, 70%, 46%, 0.13)`,
        foreground: `hsl(${hue}, 64%, 34%)`,
      };
}

export function initial(name: string) {
  const [first] = Array.from(name.trim());
  return first ? first.toUpperCase() : "·";
}
