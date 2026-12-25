import type { IconName } from "./design";
import type { Host } from "./model";

// Each machine is a dock of its own, told apart by colour before its name is
// read. The colours share one muted depth, so several side by side still look
// like one port, and none is a session state's blue, green, amber or red.
// `solid` carries a white glyph at 4.5:1 or more. Keys are saved in settings.
export const zoneTones = {
  violet: { name: "靛蓝", hue: 238, sat: 34, solid: 55 },
  plum: { name: "玫瑰", hue: 338, sat: 34, solid: 49 },
  olive: { name: "松青", hue: 188, sat: 40, solid: 34 },
  graphite: { name: "石墨", hue: 215, sat: 16, solid: 43 },
  orchid: { name: "藤紫", hue: 278, sat: 28, solid: 53 },
  cocoa: { name: "陶土", hue: 18, sat: 34, solid: 44 },
} as const;
export type ZoneTone = keyof typeof zoneTones;
export const toneNames = Object.keys(zoneTones) as ZoneTone[];

// The fleet either wears one colour throughout, or a colour per machine.
export const mixedTone = "mixed";
export type FleetTone = ZoneTone | typeof mixedTone;
export const fleetTones = [mixedTone, ...toneNames] as [
  FleetTone,
  ...FleetTone[],
];
export const fleetToneNames: Record<FleetTone, string> = {
  mixed: "每台一色",
  ...Object.fromEntries(toneNames.map((tone) => [tone, zoneTones[tone].name])),
} as Record<FleetTone, string>;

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
// repaints the ones before it. Chosen colours are set aside first. One colour
// for the whole fleet overrides both, and keeps the saved choices for later.
export function assignTones(
  hosts: readonly Pick<Host, "serverId">[],
  chosen: (id: string) => ZoneTone | undefined,
  fleet: FleetTone = mixedTone,
) {
  const result = new Map<string, ZoneTone>();
  if (fleet !== mixedTone) {
    for (const { serverId } of hosts) result.set(serverId, fleet);
    return result;
  }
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

type RGB = [number, number, number];
function toRGB(hue: number, sat: number, light: number): RGB {
  const reach = (sat / 100) * Math.min(light / 100, 1 - light / 100);
  const channel = (offset: number) => {
    const k = (offset + hue / 30) % 12;
    const value = light / 100 - reach * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255);
  };
  return [channel(0), channel(8), channel(4)];
}
const blend = (paper: RGB, colour: RGB, share: number) =>
  "#" +
  paper
    .map((value, index) =>
      Math.round(value + (colour[index] - value) * share)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");

// Every surface is the panel's own paper with a little of the machine's
// colour in it. Mixed from the paper, a zone stays part of the port by day
// and by night instead of standing on it as a block of paint.
export function zonePaint(tone: ZoneTone, dark: boolean) {
  const { hue, sat, solid } = zoneTones[tone];
  const colour = toRGB(hue, sat, dark ? solid - 3 : solid);
  // On white a muted colour thins out to grey, so the wash is a purer one.
  const wash = dark ? colour : toRGB(hue, Math.min(70, sat * 1.6), 56);
  const paper: RGB = dark ? [13, 22, 35] : [255, 255, 255];
  const tint = (share: number) => blend(paper, wash, share);
  return {
    // The colour itself, for the machine's tile and little else.
    solid: blend(paper, colour, 1),
    // The floor of the zone, and its nameplate.
    room: dark ? blend([7, 12, 21], colour, 0.07) : tint(0.08),
    plate: tint(dark ? 0.2 : 0.15),
    chip: tint(dark ? 0.42 : 0.27),
    edge: tint(dark ? 0.32 : 0.28),
    // Around the machine on screen.
    strong: tint(dark ? 0.8 : 0.6),
    ink: blend(dark ? [255, 255, 255] : [10, 20, 40], colour, dark ? 0.3 : 0.4),
  };
}
