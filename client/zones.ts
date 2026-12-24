import type { IconName } from "./design";
import type { Host } from "./model";

// Each machine is a dock of its own, told apart by colour before its name is
// read. Blue, green, amber and red already speak for session states, so no
// zone may borrow them. `solid` carries white text at 4.5:1 or more.
export const zoneTones = {
  violet: { name: "靛紫", hue: 248, sat: 46, solid: 46 },
  plum: { name: "梅红", hue: 326, sat: 46, solid: 42 },
  olive: { name: "橄榄", hue: 68, sat: 40, solid: 29 },
  graphite: { name: "石墨", hue: 215, sat: 16, solid: 40 },
  orchid: { name: "丁香", hue: 288, sat: 34, solid: 46 },
  cocoa: { name: "可可", hue: 22, sat: 28, solid: 36 },
} as const;
export type ZoneTone = keyof typeof zoneTones;
export const toneNames = Object.keys(zoneTones) as ZoneTone[];

export const machineIcons = {
  laptop: "笔记本",
  box: "迷你主机",
  host: "台式机",
  server: "服务器",
} as const satisfies Partial<Record<IconName, string>>;
export type MachineIcon = keyof typeof machineIcons;
export const machineIconNames = Object.keys(machineIcons) as MachineIcon[];

// Paseo reports no hardware, so the name is the only clue.
export function guessIcon(name: string): MachineIcon {
  if (/book|laptop|笔记本/i.test(name)) return "laptop";
  if (/mini|studio|nuc/i.test(name)) return "box";
  if (/server|linux|nas|cloud|服务器|构建|云/i.test(name)) return "server";
  return "host";
}

// Colours go out in Paseo's own host order, so a machine added later never
// repaints the ones before it. Chosen colours are set aside first.
export function assignTones(
  hosts: readonly Pick<Host, "serverId">[],
  chosen: (id: string) => ZoneTone | undefined,
) {
  const result = new Map<string, ZoneTone>();
  for (const { serverId } of hosts) {
    const tone = chosen(serverId);
    if (tone) result.set(serverId, tone);
  }
  const taken = new Set(result.values());
  const free = toneNames.filter((tone) => !taken.has(tone));
  const pool = free.length ? free : toneNames;
  let next = 0;
  for (const { serverId } of hosts)
    if (!result.has(serverId)) result.set(serverId, pool[next++ % pool.length]);
  return result;
}

export function zonePaint(tone: ZoneTone, dark: boolean) {
  const { hue, sat, solid } = zoneTones[tone];
  const wash = (alpha: number) =>
    `hsla(${hue}, ${sat}%, ${dark ? 58 : solid}%, ${alpha})`;
  return {
    solid: `hsl(${hue}, ${sat}%, ${dark ? solid - 5 : solid}%)`,
    ink: `hsl(${hue}, ${sat}%, ${dark ? 84 : Math.min(32, solid)}%)`,
    band: wash(dark ? 0.2 : 0.13),
    chip: wash(dark ? 0.26 : 0.18),
    edge: wash(dark ? 0.48 : 0.36),
  };
}
