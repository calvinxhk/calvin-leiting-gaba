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
  host: PluginTheme["colors"];
  children: ReactNode;
}) {
  const appearance = useAppearance();
  const palette = useMemo(
    () => orbitPalette(host, appearance),
    [host, appearance],
  );
  return <Colors.Provider value={palette}>{children}</Colors.Provider>;
}
