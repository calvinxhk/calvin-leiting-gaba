import type { PluginTheme } from "@getpaseo/plugin";
import { chartInk } from "./chart-ink";
import type { Appearance } from "./model";
type Palette = PluginTheme["colors"];
type RGB = [number, number, number];

// Keep host-defined dynamic or translucent colors intact when their actual
// background cannot be resolved here.
function rgb(value: string): RGB | undefined {
  if (typeof value !== "string") return;
  const short = value.match(/^#([0-9a-f]{3})f?$/i);
  const full = value.match(/^#([0-9a-f]{6})(?:ff)?$/i);
  if (short || full) {
    const digits = short ? short[1].replace(/./g, "$&$&") : full![1];
    const hex = parseInt(digits, 16);
    return [hex >> 16, (hex >> 8) & 255, hex & 255];
  }
  const match = value.match(
    /^rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*1(?:\.0+)?)?\s*\)$/,
  );
  if (match) {
    const channels = match.slice(1).map(Number) as RGB;
    if (channels.every((channel) => channel <= 255)) return channels;
  }
}

function mix(from: RGB, to: RGB, amount: number) {
  return from.map((channel, index) =>
    Math.round(channel + (to[index] - channel) * amount),
  ) as RGB;
}
function hex(color: RGB) {
  return (
    "#" + color.map((channel) => channel.toString(16).padStart(2, "0")).join("")
  );
}
function luminance(color: RGB) {
  const [red, green, blue] = color.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}
function ratio(left: number, right: number) {
  return (Math.max(left, right) + 0.05) / (Math.min(left, right) + 0.05);
}

export function panelPalette(
  colors: Palette,
  appearance?: PluginTheme["appearance"],
) {
  const ink = rgb(colors.foreground);
  const paper = rgb(colors.surface0);
  const accent = rgb(colors.accent);
  // Paseo 0.23 resolves even dynamic host colours. Older clients can
  // still report plain RGB values, or fall back to the dark palette.
  const dark = appearance
    ? appearance === "dark"
    : paper
      ? luminance(paper) < 0.3
      : true;
  // The row in use has to stand out from raised cards as well as the paper.
  const selection =
    paper && accent
      ? hex(mix(paper, accent, dark ? 0.17 : 0.095))
      : colors.surface2;
  // Only a normalised opaque colour may be embedded in an illustration.
  const backgrounds = [
    colors.surface0,
    colors.surface1,
    colors.surface2,
    selection,
  ]
    .map(rgb)
    .filter((color): color is RGB => !!color)
    .map(luminance);
  function readable(value: string, minimum = 4.5) {
    const original = rgb(value);
    if (!original || !ink || !backgrounds.length) return value;
    for (let step = 0; step <= 10; step++) {
      const candidate = mix(original, ink, step / 10);
      const light = luminance(candidate);
      if (
        backgrounds.every((background) => ratio(light, background) >= minimum)
      )
        return step ? hex(candidate) : value;
    }
    return colors.foreground;
  }
  return {
    ...colors,
    dark,
    selection,
    // Lamps, dots and tinted fills keep the host's own signal colours. Only
    // text is darkened or lightened until it is readable.
    lampSuccess: colors.statusSuccess,
    lampWarning: colors.statusWarning,
    lampDanger: colors.statusDanger,
    foregroundMuted: readable(colors.foregroundMuted, 5),
    statusSuccess: readable(colors.statusSuccess),
    statusWarning: readable(colors.statusWarning),
    statusDanger: readable(colors.statusDanger),
    accentText: readable(colors.accent),
    chart: chartInk(dark),
  };
}

// The panels draw their own paper so the station artwork always sits on a
// matching sky. Sheets are rendered by Paseo on its own background and must
// use the host colours.
const night = panelPalette({
  surface0: "#080F18",
  surface1: "#101B29",
  surface2: "#18283A",
  border: "#273445",
  foreground: "#F3F7FE",
  foregroundMuted: "#A6B6CB",
  accent: "#A5DAFF",
  accentForeground: "#081523",
  statusSuccess: "#6BC5FF",
  statusWarning: "#FFB46F",
  statusDanger: "#FF909D",
});
// Matches the pale morning sky at the top of the daylight station.
const day = panelPalette({
  surface0: "#F1F5FD",
  surface1: "#FFFFFF",
  surface2: "#E2EAF6",
  border: "#D3DCEA",
  foreground: "#122035",
  foregroundMuted: "#506179",
  accent: "#1F6FD1",
  accentForeground: "#FFFFFF",
  statusSuccess: "#1767C0",
  statusWarning: "#B15200",
  statusDanger: "#C2304B",
});

export function orbitPalette(
  host: Palette,
  appearance: Appearance = "auto",
  hostAppearance?: PluginTheme["appearance"],
) {
  const sheet = panelPalette(host, hostAppearance);
  const dark = appearance === "auto" ? sheet.dark : appearance === "dark";
  return dark
    ? { ...night, lampSuccess: "#79DCC9", sheet }
    : { ...day, lampSuccess: "#12A086", sheet };
}
