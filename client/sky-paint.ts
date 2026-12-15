import { dot, gleam, line, path, plate, wash } from "./paint";

const panelWidth = 360;
const horizon = 146;

// A small paper plane crosses the quiet part of the toolbar. Leave this
// space to the host name on narrow screens or when a single host is selected.
function airplane(dark: boolean) {
  const trail = dark ? "#85CDEB" : "#55A3C1";
  return (
    `<path d="M191 45C213 22 232 48 246 32C261 13 224 17 239 34Q251 44 272 27" fill="none" stroke="${trail}" stroke-width="1.7" stroke-dasharray="3 5" stroke-linecap="round"/>` +
    path("M264 17L299 7L279 31L275 23Z", dark ? "#FFF7CF" : "#F8634B") +
    path("M275 23L299 7L279 26L278 34Z", dark ? "#8FC1F3" : "#AC393B") +
    path("M264 17L299 7L275 23Z", dark ? "#E2F3FF" : "#FF8761") +
    path("M279 26L299 7L290 34Z", dark ? "#FFCA67" : "#F85140") +
    line("M266 17L295 9", dark ? "#FFFBD3" : "#FFDAB0", 1.4)
  );
}

const paperClouds =
  "M0 55C12 45 29 50 34 63Q49 59 55 74C79 62 88 82 97 93Q123 83 147 99Q189 77 221 95Q244 72 274 88Q285 64 305 67C313 45 342 48 360 37V146H0Z";
const mist =
  "M0 70Q18 63 33 79Q50 73 65 92C91 83 97 103 115 100Q143 86 160 102Q191 90 211 99Q234 84 246 96Q268 76 293 86Q304 74 315 75C327 65 340 61 360 64V146H0Z";

export function skyPlate(
  dark: boolean,
  paper: string,
  ratio: number,
  plane: boolean,
) {
  const rim = dark ? "#87B9E4" : "#FFFFFF";
  const prefix = dark ? "gaba-night" : "gaba-day";
  const light = dark ? "#A5EAF6" : "#FFFFFF";
  const glow = dark ? "#F2D48A" : "#FFE071";
  const sky =
    wash(
      prefix,
      dark
        ? ["#182740", "#275173", "#7B6790"]
        : ["#CBECFF", "#B9E6F6", "#FFE2AB"],
    ) +
    wash(
      prefix + "-mist",
      dark
        ? ["#293E62", "#202D49", paper, paper]
        : ["#E5F7FF", "#F6FBFE", paper, paper],
    ) +
    path("M0 0H360V146H0Z", "url(#" + prefix + ")") +
    (dark
      ? path("M0 0H175Q140 39 0 70Z", "#23385D") +
        path("M360 0H302Q258 33 142 60Q273 44 360 10Z", "#305878") +
        path("M360 15Q317 35 264 42Q339 38 360 28Z", "#34617D")
      : path("M0 0H120L30 21L0 18Z", "#D8F1FF") +
        path("M360 0H287L180 46L360 9Z", "#DFF6FE") +
        path("M360 21L297 44L360 32Z", "#F1FAFF")) +
    line("M0 42Q28 40 50 45M305 41L328 40M156 57Q167 54 184 54", rim, 1.5) +
    gleam(16, 46, 4, light) +
    gleam(97, 56, 5, light) +
    gleam(304, 20, 4, glow) +
    gleam(200, 13, 3, light) +
    gleam(170, 43, 5, light) +
    (plane ? dot(179, 25, 1.5, rim) : "") +
    dot(291, 49, 2.3, light) +
    dot(340, 42, 1.7, glow) +
    dot(110, 42, 1.6, glow) +
    path(paperClouds, dark ? "#394F74" : "#F9FBEC") +
    path(mist, "url(#" + prefix + "-mist)") +
    line(
      "M0 75Q15 69 28 79M334 73Q348 66 360 68",
      dark ? "#496493" : "#FFFFFF",
      2.5,
    );
  // The sky is as wide as the panel. The plane keeps its proportions even
  // when the sidebar becomes a full tablet screen.
  const scale = ((ratio * panelWidth) / horizon).toFixed(4);
  const vapor = `<g transform="scale(1 ${scale})">${sky}</g>`;
  const craft = plane
    ? `<g transform="translate(282 0) scale(${scale}) translate(-282 0)">${airplane(dark)}</g>`
    : "";
  return plate(vapor + craft, panelWidth);
}
