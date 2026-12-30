import React, { useMemo, type ReactNode } from "react";
import type { PluginTheme } from "@getpaseo/plugin";
import { orbitPalette } from "./contrast";
import { useAppearance } from "./data";
import { Colors } from "./ui";

// Sidebar and overview share the device's appearance choice. Paseo's own
// sheets keep following the host theme through `sheet`.
export function OrbitColors({
  host,
  children,
}: {
  host: PluginTheme;
  children: ReactNode;
}) {
  const appearance = useAppearance();
  const palette = useMemo(
    () => orbitPalette(host.colors, appearance, host.appearance),
    [host.colors, host.appearance, appearance],
  );
  return <Colors.Provider value={palette}>{children}</Colors.Provider>;
}
