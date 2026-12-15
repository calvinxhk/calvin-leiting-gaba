import { dot, gleam, line, oval, path, plate, wash } from "./paint";

const white = "#FFFFFF";
const midnight = "#192D50";

function eye(x: number, y: number, ink: string) {
  return oval(x, y, 4.3, 6.6, ink) + dot(x - 1.2, y - 2.5, 1.45, white);
}

// The little storm cloud wears the station's lightning badge.
export const stormCloud = plate(
  wash("gaba-cumulus", ["#F5FFFA", "#85F2DE", "#36BECA"]) +
    line("M21 39Q21 25 33 19M12 36Q14 20 27 13", "#17A694", 4) +
    path(
      "M27 83C7 82 2 57 19 48Q19 34 34 33C43 9 77 16 78 43C102 47 102 81 77 83Q52 88 27 83Z",
      "url(#gaba-cumulus)",
      "#144E66",
      4,
    ) +
    path(
      "M13 62Q17 76 35 71Q51 81 69 72Q85 76 93 59Q94 80 75 81Q49 86 27 81Q14 79 13 62Z",
      "#32BED0",
    ) +
    line(
      "M26 46Q29 39 38 40Q44 23 58 26M65 28L68 30M17 58Q18 55 21 54",
      white,
      4.5,
    ) +
    oval(26, 66, 6.7, 3.8, "#FF9C92") +
    oval(77, 66, 6.7, 3.8, "#FF9C92") +
    eye(35, 57, midnight) +
    eye(68, 57, midnight) +
    path(
      "M45 62Q51 65 58 62Q57 73 51 72Q45 72 45 62Z",
      midnight,
      midnight,
      2.7,
    ) +
    oval(51.5, 69, 3.8, 2.2, "#FF9699") +
    path(
      "M74 10L60 31L71 30L67 45L89 21L77 22L84 10Z",
      "#FFCF36",
      "#954813",
      3.4,
    ) +
    line("M75 14L67 26L73 25", "#FFFFA0", 2.6) +
    gleam(42, 13, 6, "#FFB629") +
    gleam(89, 37, 6, "#FFD65B"),
);

const ember = "#9C301C";
const char = "#572027";

// Leave the plume and trails on different plates so the sprint has follow-through.
export const flameTail = plate(
  path(
    "M69 51C66 30 57 20 45 15Q49 23 39 29Q22 32 13 14Q8 33 21 44Q10 47 4 39Q5 66 30 71L49 79Z",
    "#FF6525",
    ember,
    3.5,
  ) +
    path("M45 58Q27 48 25 35Q36 46 53 28L66 57Z", "#FFB419") +
    line("M18 28L21 33", "#FFE875", 3) +
    path("M4 24Q1 17 8 11Q13 20 4 24Z", "#FF7C18") +
    dot(30, 13, 3.6, "#FF9936"),
);

export const streaks = plate(
  line("M5 61H20M15 73H30M4 82H14", "#EE5A22", 4) +
    line("M8 52H16M22 83H29", "#FFCB39", 3.4) +
    gleam(79, 17, 8, "#FFB311") +
    gleam(91, 31, 4.5, "#FF7B28"),
);

export const fireball = plate(
  wash("gaba-blaze", ["#FFBD22", "#FF7327", "#F43C20"]) +
    path(
      "M55 85C35 85 20 73 22 56C24 39 46 36 51 15Q64 21 65 37Q71 34 73 24Q98 48 87 69Q80 86 55 85Z",
      "url(#gaba-blaze)",
      ember,
      4,
    ) +
    path(
      "M54 82C36 82 27 72 30 56Q32 48 43 44Q42 51 47 52Q60 46 59 35Q66 40 67 49Q77 49 79 42Q93 65 72 79Q63 83 54 82Z",
      "#FFD53B",
    ) +
    path(
      "M40 66C40 56 53 55 54 53Q54 58 59 58Q67 55 69 51C86 59 82 78 62 80C50 81 40 75 40 66Z",
      "#FFF2A5",
    ) +
    line("M34 46Q41 42 46 36M51 30L52 28", "#FFF098", 3.5) +
    line("M43 52L54 58M78 49L69 56", char, 4.6) +
    oval(51.5, 61, 3.3, 5.2, char) +
    oval(72.3, 59.5, 3.3, 5.2, char) +
    line("M58 71Q61 65 68 68", char, 3.6),
);
export const heels = plate(
  path("M43 80Q35 88 27 85Q20 82 28 72L43 66Z", "#E94126", ember) +
    path("M64 81L74 76Q84 80 80 87Q70 94 64 81Z", "#E94126", ember),
);
export const leftFist = plate(
  path(
    "M29 64Q21 59 17 66Q12 69 17 76Q20 81 30 78Q36 74 34 68Z",
    "#FF9B25",
    ember,
    3.5,
  ) + line("M20 69L24 67", "#FFF0A0", 3.1),
);
export const rightFist = plate(
  path(
    "M80 67Q80 58 87 58Q97 58 96 67Q97 75 87 77Q80 77 80 67Z",
    "#FFAD25",
    ember,
    3.5,
  ) + line("M86 64L89 63", "#FFF4AA", 3.1),
);

export const restingSpark = plate(
  wash("gaba-spark", ["#FFE493", "#FFAB54", "#EB6A35"]) +
    path(
      "M50 84C15 84 11 54 27 39Q25 48 34 48Q50 33 44 15Q67 24 68 46L75 35C98 67 76 84 50 84Z",
      "url(#gaba-spark)",
      "#99502F",
      4,
    ) +
    path(
      "M28 63Q29 54 39 47Q40 54 45 55Q55 52 56 42Q74 53 74 66Q72 81 51 81Q30 81 28 63Z",
      "#FFE89B",
    ) +
    line("M32 60Q37 65 42 60M59 60Q64 65 69 60M47 69Q51 72 55 69", char, 3.5) +
    dot(32, 27, 3.8, "#FCB150"),
);

function alarm(waiting: boolean) {
  const shell = waiting ? "#802839" : "#606282";
  const metal = waiting ? "#FF4F54" : "#95A7CC";
  const rim = waiting ? "#FFD758" : "#D5DFF2";
  return plate(
    line("M31 74L23 88M69 74L77 88M50 19V30", shell, 7.5) +
      line("M44 17H56", shell, 6) +
      path(
        "M11 37C1 23 20 3 36 17L39 20L15 42ZM89 37C99 23 80 3 64 17L61 20L85 42Z",
        metal,
        shell,
        4,
      ) +
      line("M15 27Q16 21 24 20M78 20Q83 21 85 26", "#FFE8D9", 3.8) +
      dot(50, 55, 35.5, shell) +
      dot(50, 55, 31.6, rim) +
      dot(50, 55, 26.9, waiting ? "#F99138" : "#98A9D2") +
      dot(50, 56, 25.3, waiting ? "#FFFAE1" : "#F9FAFF") +
      line("M29 46Q32 36 43 34", white, 2.9) +
      line(
        "M50 34V37M50 75V77M27 56H29M71 56H73",
        waiting ? "#EF9F4E" : "#A6AFCC",
        2.5,
      ) +
      oval(33, 64, 4, 2.6, waiting ? "#FF9E8A" : "#FEB5AD") +
      oval(67, 64, 4, 2.6, waiting ? "#FF9E8A" : "#FEB5AD") +
      (waiting
        ? line("M33 47Q40 46 43 41M57 41Q60 46 67 47", char, 3.4) +
          eye(40, 55, midnight) +
          eye(60, 55, midnight) +
          path("M45 69Q45 58 50 60Q56 59 55 69Z", char, char, 2.1) +
          oval(50, 67, 3.3, 1.9, "#FF8D97")
        : line(
            "M35 54Q40 60 45 54M55 54Q60 60 65 54M46 64Q50 67 54 64",
            midnight,
            3.6,
          )),
  );
}
export const waitingClock = alarm(true);
export const quietClock = alarm(false);
export const alarmEcho = plate(
  line("M4 19Q6 11 14 8M86 8Q94 11 96 19", "#FF4545", 4.2) +
    path("M90 44L99 42L95 56L91 56Z", "#FE6343") +
    dot(92, 62, 3, "#FE6343"),
);
export const sweat = plate(
  path(
    "M15 47C15 47 5 57 5 62C4 73 21 74 21 62Q21 55 15 47Z",
    "#44DFFF",
    "#11789C",
    3,
  ) + line("M11 60L11 63", white, 2.8),
);

export const sleepCloud = plate(
  wash("gaba-moon", ["#FFF39F", "#FFBB40"]) +
    wash("gaba-nimbus", ["#F0E9FF", "#BDAFFF", "#9185EC"]) +
    path(
      "M53 12C21 2 5 42 27 60C44 74 72 60 73 40C53 46 38 28 53 12Z",
      "url(#gaba-moon)",
      "#AC5C26",
      3.8,
    ) +
    line("M26 30Q29 20 40 17", "#FFFCC4", 3.7) +
    gleam(72, 20, 11, "#FFBF25") +
    gleam(88, 32, 5, "#E99736") +
    path(
      "M24 83C6 82 6 58 24 56Q26 43 40 43C53 23 79 35 79 55C96 53 101 80 80 83Q51 87 24 83Z",
      "url(#gaba-nimbus)",
      "#473374",
      4,
    ) +
    path(
      "M16 69Q18 77 35 73Q46 83 64 75Q82 81 90 67Q92 80 77 81Q47 85 26 81Q16 81 16 69Z",
      "#978AEF",
    ) +
    line("M31 54Q33 49 43 49Q50 39 59 40M66 42L68 43", white, 3.5) +
    line(
      "M31 60Q36 66 43 60M60 60Q66 66 72 60M48 68Q51 71 55 68",
      "#362F67",
      3.6,
    ) +
    oval(28, 68, 5, 3, "#FF9CBC") +
    oval(75, 68, 5, 3, "#FF9CBC") +
    gleam(12, 46, 7, "#FFCD49"),
);
