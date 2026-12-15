import { dot, gleam, line, oval, path, plate, wash } from "./paint";

export const valleyWidth = 360;
export const valleyHeight = 210;

function station(dark: boolean) {
  const shade = dark ? "#1C2851" : "#256276";
  const steel = dark ? "#6E86B7" : "#88B7C3";
  const sunlit = dark ? "#AEBAE3" : "#FFF8D8";
  const roof = dark ? "#DC6052" : "#F57149";
  const window = dark ? "#FFDC7A" : "#286176";
  const siding = dark ? "#526A94" : "#F4E2AB";
  const inside = dark ? "#FFAA4D" : "#5E9FAA";
  return (
    // The little brick building, its copper roof and the path to the dish.
    path("M244 112L274 107L297 112V129L263 134L244 127Z", shade) +
    path("M263 113L296 111V128L263 133Z", sunlit) +
    path("M244 111L253 104L263 112V133L244 127Z", siding) +
    path("M264 113L296 111V115L264 118Z", dark ? "#8191BC" : "#E1BD88") +
    path("M249 117L255 119V130L249 128Z", shade) +
    path("M250 118L254 119V124L250 123Z", window) +
    path(
      "M267 120L273 119V125L267 126ZM276 119L282 118V124L276 125ZM285 118L291 117V123L285 124Z",
      window,
    ) +
    line("M269 124V122M278 123V121M287 122V120", inside, 2) +
    path(
      "M239 113L253 101L288 98L302 111L265 115L253 105L242 115Z",
      "#923D42",
    ) +
    path("M253 101L288 98L302 109L265 113Z", roof) +
    line("M255 101L288 98M244 110L252 103", "#FFB768", 1.7) +
    line("M265 103L275 111M275 102L285 110M285 101L293 109", "#BF4641", 1.2) +
    path("M297 124L302 117L316 115L325 121L320 124Z", steel) +
    // Parabolic aerial. The ellipse and the shadow share the same two tips.
    path("M304 117L309 90L316 117Z", shade) +
    path("M301 121V115L316 113V120Z", steel) +
    line("M304 90L316 106M316 91L305 107", steel, 2.2) +
    path("M284 93Q323 111 323 61Z", steel, shade, 1.4) +
    path(
      "M292 96Q314 105 322 75Q308 94 292 96Z",
      dark ? "#394876" : "#5593AD",
    ) +
    path(
      "M284 93C276 79 313 51 323 61C331 71 294 104 284 93Z",
      sunlit,
      shade,
      1.3,
    ) +
    path("M286 90C286 76 313 61 320 63Q304 62 290 93Z", steel) +
    path("M284 61L287 86L311 66Z", "none", shade, 1.2) +
    line("M303 77L284 61", shade, 2.3) +
    dot(284, 61, 3.4, roof) +
    dot(283, 60, 1.4, "#FFE194") +
    line(
      "M273 62Q272 52 283 50M265 63Q264 44 282 42",
      dark ? "#93E8F2" : "#3B9BAE",
      2.4,
    ) +
    // The weather mast and a pennant that echoes the paper plane above.
    line("M236 126V84M232 93H240M232 99H240", shade, 1.8) +
    path("M236 85L218 89L236 94Z", roof) +
    dot(236, 83, 2, dark ? "#FFD060" : shade) +
    line("M236 101Q239 109 248 109", shade, 1.1)
  );
}

function pine(x: number, y: number, height: number, ink: string, edge: string) {
  return (
    `<g transform="translate(${x} ${y}) scale(${(height / 50).toFixed(3)})">` +
    path(
      "M0-50L-8-32L-4-33L-11-21L-6-22L-14-8L-2-9L-2 0H2V-9L14-8L6-22L11-21L4-33L8-32Z",
      ink,
    ) +
    path("M0-48L1-32L6-31L3-30L9-22L4-23L10-13L0-16Z", edge) +
    "</g>"
  );
}

function forest(trees: number[][], colors: string[]) {
  return trees.map(([x, y, h]) => pine(x, y, h, colors[0], colors[1])).join("");
}

function sky(dark: boolean, paper: string) {
  const prefix = dark ? "gaba-summit-night" : "gaba-summit-day";
  const clouds = dark ? "#314770" : "#FFF9E4";
  return (
    wash(prefix, [
      paper,
      dark ? "#172943" : "#D9F2FD",
      dark ? "#565483" : "#FFEBB9",
      dark ? "#9D718F" : "#FFD9A1",
    ]) +
    path("M0 0H360V151H0Z", "url(#" + prefix + ")") +
    (dark
      ? path(
          "M121 42C88 42 93 89 124 84Q144 82 146 63Q119 79 121 42Z",
          "#FFE89A",
        ) +
        path("M0 50L133 35Q65 44 0 70Z", "#213C61") +
        line("M196 52L221 37M210 50L226 41", "#8BAFD5", 1.1) +
        gleam(195, 53, 5, "#FFF8C9") +
        gleam(153, 35, 4, "#ABDFF9") +
        gleam(321, 53, 5, "#FFDB79") +
        gleam(23, 40, 4, "#FFDD8D") +
        dot(222, 70, 1.6, "#EBC47A") +
        dot(114, 26, 1.2, "#CEDAFF") +
        dot(166, 57, 1.2, "#F0D587") +
        dot(71, 61, 1.5, "#CEDAFF")
      : dot(115, 77, 32, "#FFF2C0") +
        dot(115, 77, 25, "#FFD875") +
        line(
          "M156 57Q162 56 166 60Q168 55 174 54M174 67Q178 66 181 68Q183 64 187 64M74 46Q80 44 84 48Q86 43 92 42",
          "#5495AF",
          1.6,
        )) +
    path(
      "M0 58Q23 48 40 71Q55 61 71 78L82 80H0ZM142 86Q148 75 158 79C168 67 185 76 190 85L205 88H127ZM360 54Q346 45 333 61L310 67H360Z",
      clouds,
    ) +
    line("M42 78H91M14 89H36M81 85H129M191 89H217M307 52H347", clouds, 2.5)
  );
}

function peaks(dark: boolean) {
  const distant = dark ? "#435788" : "#A9D4E0";
  const ice = dark ? "#8494BF" : "#F2FAFC";
  const lake = dark ? "#597AB3" : "#6BCBDD";
  return (
    path(
      "M0 150V104L26 87L38 91L61 72L94 98L121 87L132 91L143 85L160 99L173 96L208 114L256 91L311 117L360 76V175Z",
      distant,
    ) +
    path(
      "M39 90L61 72L89 94L72 87L67 90L60 83L53 88L49 85ZM102 96L121 87L132 91L143 85L158 98L141 91L136 96L123 91Z",
      ice,
    ) +
    path(
      "M0 156V85L24 103L51 96L72 107L93 105L118 123L134 122L170 132L225 106L257 109L302 118L360 91V165Z",
      dark ? "#344675" : "#76B7C8",
    ) +
    path(
      "M0 153L47 111L77 119L135 145L193 142L237 127L303 148V171L0 191Z",
      dark ? "#293C68" : "#5B9CAE",
    ) +
    path("M56 140Q145 137 295 139L299 210H82Z", lake) +
    line(
      "M121 142H189M152 148H170M112 151H128M184 155H203M163 161H181M183 170H211",
      ice,
      1.35,
    ) +
    line(
      "M175 165H192M144 152H151M190 161H194",
      dark ? "#BBA0BF" : "#FFF1B7",
      1.2,
    )
  );
}

function ridge(dark: boolean) {
  const back = dark ? ["#273968", "#345478"] : ["#439C9F", "#56B8AE"];
  const middle = dark ? ["#1D3051", "#285273"] : ["#1C737B", "#409D91"];
  const front = dark ? ["#101A36", "#172F4C"] : ["#195166", "#246D75"];
  return (
    forest(
      [
        [1, 147, 59],
        [14, 145, 44],
        [29, 145, 38],
        [41, 144, 51],
        [58, 145, 33],
        [75, 144, 24],
        [202, 136, 31],
        [217, 137, 25],
        [333, 132, 45],
        [346, 130, 59],
        [356, 134, 44],
      ],
      back,
    ) +
    path(
      "M0 103Q31 126 79 131Q77 138 111 141Q89 146 137 153Q155 157 145 160C119 167 177 170 178 176Q121 181 95 201H0Z",
      dark ? "#253A60" : "#61B9A7",
    ) +
    path(
      "M154 139L216 124L241 120L269 121L360 112V194L267 180Q227 161 198 160Q261 153 206 150Q187 147 228 145Z",
      dark ? "#344771" : "#59AD96",
    ) +
    path(
      "M199 138L246 119L311 118L360 107V143H237Z",
      dark ? "#475887" : "#9ECF83",
    ) +
    station(dark) +
    path(
      "M250 130C218 136 232 143 271 147Q311 152 236 168L256 171C337 148 284 144 251 142Q220 138 254 131Z",
      dark ? "#92797F" : "#F1CB80",
    ) +
    path("M360 121L333 122L279 141L361 159Z", middle[1]) +
    forest(
      [
        [324, 140, 40],
        [337, 148, 53],
        [352, 146, 64],
        [293, 156, 32],
        [45, 166, 40],
        [59, 166, 57],
        [83, 161, 33],
        [97, 166, 41],
        [116, 168, 27],
        [24, 168, 59],
      ],
      middle,
    ) +
    path(
      "M0 133Q81 139 134 167L172 176Q126 184 121 199L127 210H0ZM360 131Q285 152 246 166Q211 181 184 185C157 189 171 197 201 210H360Z",
      middle[0],
    ) +
    path(
      "M194 210Q264 173 360 168V210ZM0 171Q81 162 120 194L156 210H0Z",
      front[0],
    ) +
    forest(
      [
        [3, 207, 85],
        [17, 211, 64],
        [39, 210, 45],
        [70, 210, 58],
        [84, 214, 37],
        [113, 217, 29],
        [233, 216, 32],
        [246, 212, 47],
        [276, 214, 39],
        [315, 212, 65],
        [337, 221, 58],
        [359, 222, 81],
      ],
      front,
    )
  );
}

// The same paper that sits under the rows rises like mist over the landscape.
// Reveal the detailed ink only in the free space below the last item.
export function valleyPlate(
  dark: boolean,
  paper: string,
  space: number,
  visible: number,
) {
  const cover = Math.min(1, Math.max(0, 1 - space));
  const id = dark ? "gaba-night-fog" : "gaba-day-fog";
  const landscape = sky(dark, paper) + peaks(dark) + ridge(dark);
  if (!cover) return plate(landscape, valleyWidth);

  // In landscape orientation even the peaks may be above the list. Start
  // from solid paper at the visible edge so there is no seam under the tabs.
  const start = Math.max(0, 1 - visible);
  const fog = 0.94;
  const fade = 0.22;
  const distance = Math.min(1, cover + fade);
  const opacity = Math.max(0, fog * (1 - space / fade));
  const stop = (offset: number, alpha: number) =>
    `<stop offset="${offset}" stop-color="${paper}" stop-opacity="${alpha}"/>`;
  // Never duplicate an offset, even for an overflowing or empty list.
  const mist =
    `<defs><linearGradient id="${id}" x1="0%" y1="0%" x2="0%" y2="100%">` +
    (start < cover ? stop(start, 1) : "") +
    stop(cover, fog) +
    (distance > cover ? stop(distance, opacity) : "") +
    "</linearGradient></defs>" +
    path("M0 0H360V210H0Z", "url(#" + id + ")");
  return plate(landscape + mist, valleyWidth);
}
