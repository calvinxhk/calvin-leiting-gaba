import React from "react";
import { View } from "react-native";
import type { Machine } from "./hosts";
import { Icon } from "./icons";
import { useColors } from "./ui";
import { zonePaint } from "./zones";

// The machine as a small square of its colour. It marks the host wherever it
// is named: on its nameplate, on the launch button and in the pickers.
export function MachineTile({
  machine,
  size,
  strong = true,
}: {
  machine: Machine;
  size: number;
  // Other machines wear a wash of their colour, and one that is away none.
  strong?: boolean;
}) {
  const colors = useColors();
  const paint = zonePaint(machine.tone, colors.dark);
  const online = machine.status === "online";
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.28),
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: !online
          ? colors.surface2
          : strong
            ? paint.solid
            : paint.chip,
      }}
    >
      <Icon
        name={machine.icon}
        role={size < 24 ? "secondary" : "symbol"}
        color={
          !online ? colors.foregroundMuted : strong ? "#FFFFFF" : paint.ink
        }
      />
    </View>
  );
}
