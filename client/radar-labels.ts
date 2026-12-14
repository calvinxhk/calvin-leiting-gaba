import { polar, sectorAt, turn, type Blip } from "./radar-art";
import { elapsed } from "./time";

type Rect = { left: number; top: number; width: number; height: number };
type Label = { index: number; kind: Blip["kind"]; label: string; rect: Rect };

function overlaps(first: Rect, second: Rect) {
  return (
    first.left + first.width > second.left &&
    second.left + second.width > first.left &&
    first.top + first.height > second.top &&
    second.top + second.height > first.top
  );
}

// Show last activity directly on a sparse dial. Labels never displace data
// or obscure a mark, an ordinal, the hub or another label.
export function timeLabels(groups: Blip[][], size: number, now: number) {
  const marks = groups.flat();
  if (marks.length > 10 || size < 178) return [];
  const center = size / 2;
  const scale = size / 400;
  const boxes: Rect[] = [];
  const reserve = ({ x, y }: { x: number; y: number }, radius: number) => {
    boxes.push({
      left: x * scale - radius,
      top: y * scale - radius,
      width: radius * 2,
      height: radius * 2,
    });
  };
  reserve({ x: 200, y: 200 }, size * 0.105 + 2);
  for (const dot of marks) reserve(dot, Math.max(5, 8 * scale));
  groups.forEach((group, index) =>
    reserve(
      polar((turn * (index + 0.5)) / groups.length, 180),
      size < 315 ? 11 : 13,
    ),
  );
  const result: Label[] = [];
  groups.forEach((group, index) => {
    for (const mark of group) {
      if (!mark.time || mark.count !== 1) continue;
      const label = elapsed(new Date(mark.time).toISOString(), now).replace(
        " ",
        "",
      );
      const font = size >= 450 ? 12 : size >= 310 ? 11 : 10;
      const width =
        Math.ceil(
          Array.from(label).reduce(
            (sum, char) => sum + (/[0-9/]/.test(char) ? 0.66 : 1) * font,
            0,
          ),
        ) + 6;
      const height = font + 6;
      const x = mark.x * scale,
        y = mark.y * scale;
      const horizontal = x > center ? 1 : -1,
        vertical = y > center ? 1 : -1;
      const gap = Math.max(7, 11 * scale);
      const directions = [
        [horizontal, 0],
        [0, vertical],
        [-horizontal, 0],
        [0, -vertical],
        [horizontal, vertical],
        [-horizontal, -vertical],
      ];
      for (const [dx, dy] of directions) {
        const cx = x + dx * (gap + width / 2),
          cy = y + dy * (gap + height / 2);
        if (sectorAt(cx, cy, size, groups.length) !== index) continue;
        if (
          Math.hypot(
            Math.abs(cx - center) + width / 2,
            Math.abs(cy - center) + height / 2,
          ) >
          size * 0.448
        )
          continue;
        const rect = {
          left: cx - width / 2,
          top: cy - height / 2,
          width,
          height,
        };
        if (boxes.some((other) => overlaps(rect, other))) continue;
        boxes.push(rect);
        result.push({ index, kind: mark.kind, label, rect });
        break;
      }
    }
  });
  return result;
}
