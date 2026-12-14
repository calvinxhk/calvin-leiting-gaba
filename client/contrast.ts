import type { PluginTheme } from "@getpaseo/plugin";
type Palette = PluginTheme["colors"];
type RGB = [number, number, number];

// Keep host-defined dynamic or translucent colors intact when their actual
// background cannot be resolved here.
function rgb(value: string): RGB | undefined {
  if (!value) return;
  if (/^#[0-9a-f]{6}$/i.test(value)) {
    const hex = parseInt(value.slice(1), 16);
    return [hex >> 16, (hex >> 8) & 255, hex & 255];
  }
  const match = value.match(
    /^rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*1(?:\.0+)?)?\s*\)$/,
  );
  if (match) return [Number(match[1]), Number(match[2]), Number(match[3])];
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

export function panelPalette(colors: Palette) {
  const ink = rgb(colors.foreground);
  const paper = rgb(colors.surface0);
  const accent = rgb(colors.accent);
  const selection =
    paper && accent ? hex(mix(paper, accent, 0.095)) : colors.surface2;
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
    // Unresolvable host colours are treated as dark, the more forgiving case
    // for the translucent project tints.
    dark: paper ? luminance(paper) < 0.3 : true,
    selection,
    // Lamps, dots and tinted fills keep the host's own signal colours. Only
    // text is darkened or lightened until it is readable.
    // The logo tile is lit from its top-left corner.
    accentLight: accent
      ? hex(mix(accent, [255, 255, 255], 0.2))
      : colors.accent,
    accentDeep: accent ? hex(mix(accent, [18, 10, 64], 0.34)) : colors.accent,
    lampSuccess: colors.statusSuccess,
    lampWarning: colors.statusWarning,
    lampDanger: colors.statusDanger,
    foregroundMuted: readable(colors.foregroundMuted, 5),
    statusSuccess: readable(colors.statusSuccess),
    statusWarning: readable(colors.statusWarning),
    statusDanger: readable(colors.statusDanger),
    accentText: readable(colors.accent),
  };
}
