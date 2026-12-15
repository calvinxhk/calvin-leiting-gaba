// The native plugin host accepts self-contained, square SVG illustrations.
// Geometry, colour stops and IDs here are all authored in the plugin.
export const plate = (body: string, side = 100) => ({
  svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}">${body}</svg>`,
});

export function path(
  shape: string,
  fill: string,
  stroke?: string,
  weight = 3.5,
) {
  const edge = stroke
    ? ` stroke="${stroke}" stroke-width="${weight}" stroke-linejoin="round" stroke-linecap="round"`
    : "";
  return `<path d="${shape}" fill="${fill}"${edge}/>`;
}

export const line = (shape: string, stroke: string, weight?: number) =>
  path(shape, "none", stroke, weight);

export const oval = (
  x: number,
  y: number,
  rx: number,
  ry: number,
  color: string,
) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${color}"/>`;

export const dot = (x: number, y: number, radius: number, color: string) =>
  `<circle cx="${x}" cy="${y}" r="${radius}" fill="${color}"/>`;

export const gleam = (x: number, y: number, radius: number, color: string) =>
  `<path transform="translate(${x} ${y}) scale(${radius / 10})" d="M0-10Q1-1 9 0Q1 1 0 10Q-1 1-9 0Q-1-1 0-10Z" fill="${color}"/>`;

export function wash(id: string, stops: string[], horizontal = false) {
  const end = horizontal ? 'x2="100%" y2="0%"' : 'x2="0%" y2="100%"';
  return (
    `<defs><linearGradient id="${id}" x1="0%" y1="0%" ${end}>` +
    stops
      .map(
        (color, index) =>
          `<stop offset="${index / (stops.length - 1)}" stop-color="${color}"/>`,
      )
      .join("") +
    "</linearGradient></defs>"
  );
}
