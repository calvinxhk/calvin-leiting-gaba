// Logical pixels, independent of the screen's pixel density. The glyph can get
// smaller without making the action harder to hit.
export const regular = {
  symbol: 14,
  action: 13,
  hit: 30,
  row: 32,
  // Sidebar type: project 14 semibold, workspace 12 medium, session 13,
  // captions 11. Weight above regular marks a heading or something new.
  project: 14,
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
  project: 17,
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
  const labelWidth = 3 * sizes.control * fontScale + 18;
  const numberWidth = digits * (sizes.finger ? 29 : 26) * 0.65 * fontScale;
  return width < 24 + 4 * Math.max(labelWidth + 12, numberWidth + 20);
}

export const icons = {
  hexagon: "Hexagon",
  circle: "CircleDot",
  gauge: "Gauge",
  credits: "Coins",
  commit: "GitCommitHorizontal",
  pull: "GitPullRequest",
  merge: "GitMerge",
  resolved: "CircleCheck",
  rocket: "Rocket",
  play: "Play",
  pause: "Pause",
  bell: "Bell",
  bellOff: "BellOff",
  sound: "Volume2",
  mute: "VolumeX",
  overview: "Radar",
  remove: "Trash2",
  options: "SlidersHorizontal",
  add: "Plus",
  edit: "Pencil",
  settings: "Settings",
  pin: "Pin",
  check: "Check",
  grip: "GripVertical",
  product: "LayoutGrid",
  agent: "MessageSquare",
  host: "Monitor",
  laptop: "Laptop",
  box: "HardDrive",
  server: "Server",
  folder: "Folder",
  workspace: "AppWindow",
  branch: "GitBranch",
  clock: "Clock3",
  id: "Hash",
  person: "UserRound",
  visible: "Eye",
  hidden: "EyeOff",
  right: "ChevronRight",
  left: "ChevronLeft",
  down: "ChevronDown",
  open: "ArrowUpRight",
  archive: "Archive",
  warn: "TriangleAlert",
  more: "Ellipsis",
  up: "ArrowUp",
  lower: "ArrowDown",
  checked: "SquareCheck",
  unchecked: "Square",
  partial: "SquareMinus",
  undo: "Undo2",
  rotateRight: "RotateCw",
  close: "X",
  done: "CheckCheck",
} as const;

export type IconName = keyof typeof icons;
export const pluginName = "星港 ORBIT";
// The overview is the port's control tower: one place that watches every
// session in flight and clears the ones waiting for the user.
export const towerName = "塔台";
export const overviewName = "星港 · " + towerName;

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
        ring: `hsla(${hue}, 50%, 72%, 0.34)`,
      }
    : {
        background: `hsla(${hue}, 70%, 46%, 0.13)`,
        foreground: `hsl(${hue}, 64%, 34%)`,
        ring: `hsla(${hue}, 45%, 42%, 0.3)`,
      };
}

export function initial(name: string) {
  const [first] = Array.from(name.trim());
  return first ? first.toUpperCase() : "·";
}

// Sibling repositories often share a leading word such as the organisation.
// That word starts several names and tells none of them apart, so the
// monogram is taken from the words after it: nova-course-studio → CS,
// nova-companion → C. Names in Chinese keep their first character.
const wordBreak = /[\s\-_./·:]+|(?<=[a-z])(?=[A-Z])/u;
const latin = /^[a-z0-9]/i;

function words(name: string) {
  return name.trim().split(wordBreak).filter(Boolean);
}

// Two Latin words give two capitals. One word gives one letter, or a capital
// and a small letter when another project already has that capital.
function letters(list: string[], wide: boolean) {
  if (!list.length) return "·";
  const [first, second] = list;
  if (second && latin.test(first) && latin.test(second))
    return (Array.from(first)[0] + Array.from(second)[0]).toUpperCase();
  const characters = Array.from(first);
  if (wide && latin.test(first) && characters.length > 1)
    return characters[0].toUpperCase() + characters[1].toLowerCase();
  return characters[0].toUpperCase();
}

export function monograms(names: string[]) {
  const split = names.map(words);
  const leads = new Map<string, number>();
  for (const list of split) {
    if (list.length < 2) continue;
    const lead = list[0].toLowerCase();
    leads.set(lead, (leads.get(lead) ?? 0) + 1);
  }
  const telling = split.map((list) =>
    list.length > 1 && leads.get(list[0].toLowerCase())! > 1
      ? list.slice(1)
      : list,
  );
  const marks = telling.map((list) => letters(list, false));
  // Two projects reduced to the same letter keep a second one to differ.
  const seen = new Map<string, number>();
  marks.forEach((mark) => seen.set(mark, (seen.get(mark) ?? 0) + 1));
  const result = new Map<string, string>();
  names.forEach((name, index) => {
    const mark = marks[index];
    const list = telling[index];
    result.set(name, seen.get(mark)! > 1 ? letters(list, true) : mark);
  });
  return result;
}
