import React from "react";
import { Platform, Pressable, View } from "react-native";
import type { IconName } from "./design";
import { Icon, tooltip } from "./icons";
import { useSheetColors, useSizes, wrap } from "./ui";

const cover = {
  position: "absolute",
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  flexDirection: "row",
} as const;

export type Swatch<Value extends string> = {
  value: Value;
  name: string;
  // The colour the chip wears. Several stripes stand for several colours.
  fill?: readonly string[];
  // A machine shape instead of a colour.
  icon?: IconName;
};

// One row of chips to choose from: a colour, or a machine. Round, big enough
// to tap, and the chosen one carries a tick rather than a caption.
export function Swatches<Value extends string>({
  label,
  value,
  options,
  choose,
}: {
  label: string;
  value: Value;
  options: readonly Swatch<Value>[];
  choose: (next: Value) => void;
}) {
  const colors = useSheetColors();
  const sizes = useSizes();
  // React Native Web presses a radio on Enter but keeps Space for buttons.
  const keys = (pick: () => void) =>
    Platform.OS === "web"
      ? {
          onKeyDown(event: { key: string; preventDefault(): void }) {
            if (event.key !== " ") return;
            event.preventDefault();
            pick();
          },
        }
      : {};
  const target = {
    width: sizes.hit,
    height: sizes.hit,
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
  } as const;
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={{ ...wrap, gap: 0 }}
    >
      {options.map((option) => {
        const selected = option.value === value;
        const fill = option.fill ?? [];
        return (
          <Pressable
            key={option.value}
            ref={tooltip(option.name)}
            accessibilityRole="radio"
            accessibilityLabel={option.name}
            accessibilityState={{ checked: selected }}
            aria-checked={selected}
            onPress={() => choose(option.value)}
            {...keys(() => choose(option.value))}
            style={target}
          >
            <View
              style={{
                width: sizes.hit - 6,
                height: sizes.hit - 6,
                borderRadius: 9,
                overflow: "hidden",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: fill.length ? fill[0] : colors.surface2,
                borderWidth: 2,
                borderColor: selected ? colors.foreground : "transparent",
              }}
            >
              {fill.length > 1 && (
                <View style={cover}>
                  {fill.map((colour) => (
                    <View
                      key={colour}
                      style={{ flex: 1, backgroundColor: colour }}
                    />
                  ))}
                </View>
              )}
              {option.icon ? (
                <Icon
                  name={option.icon}
                  role="symbol"
                  color={colors.foreground}
                />
              ) : (
                selected && <Icon name="check" color="#FFFFFF" />
              )}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
