import type { PluginThemeContribution } from "@getpaseo/plugin";

// Paseo's whole window in the port's own colours, under Settings →
// Appearance. Deep space is the night sky of the station art; Harbour dawn
// is its pale morning. The sidebar and the tower already draw on the same
// paper, so the panels and the app read as one surface.
export const orbitThemes = [
  {
    id: "deep-space",
    name: "星港 · 深空",
    appearance: "dark",
    colors: {
      background: "#080F18",
      foreground: "#F3F7FE",
      raised: "#101B29",
      control: "#18283A",
      border: "#273445",
      accent: "#A5DAFF",
      mutedForeground: "#A6B6CB",
      ring: "#6BC5FF",
      sidebar: "#0A1421",
      sidebarHover: "#142235",
      sidebarSelected: "#1A3049",
      surface3: "#1D2F45",
      surface4: "#2A3F58",
      foregroundExtraMuted: "#8293A9",
    },
  },
  {
    id: "harbour-dawn",
    name: "星港 · 晨港",
    appearance: "light",
    colors: {
      background: "#F1F5FD",
      foreground: "#122035",
      raised: "#FFFFFF",
      control: "#E2EAF6",
      border: "#C8D3E3",
      accent: "#1F6FD1",
      mutedForeground: "#506179",
      ring: "#1F6FD1",
      sidebar: "#E8EEF9",
      sidebarHover: "#DCE5F3",
      sidebarSelected: "#D0DFF5",
      surface3: "#DCE6F4",
      surface4: "#C6D4E9",
      foregroundExtraMuted: "#56667E",
    },
  },
] as const satisfies readonly PluginThemeContribution[];
