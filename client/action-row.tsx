import React, { useState, type ReactNode } from "react";
import { Platform, Pressable } from "react-native";
import { row, useColors, useSizes, keyboardFocus } from "./ui";
import { tooltip } from "./icons";
import { press } from "./inline-title";

// Shared focus, click target and hover behavior for compact sidebar actions.
export function ActionRow({
  label,
  on,
  double,
  children,
  selected = false,
  disabled = false,
  fill = false,
  expanded,
  checked,
  checkRole = "radio",
}: {
  label: string;
  on: () => void;
  double?: () => void;
  children: ReactNode;
  selected?: boolean;
  disabled?: boolean;
  fill?: boolean;
  expanded?: boolean;
  // A single choice uses radio buttons, multiple choices use checkboxes.
  checked?: boolean;
  checkRole?: "radio" | "checkbox";
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  // React Native Web activates a checkbox on Enter but reserves Space for
  // button roles. Keep focus on this row while toggling with either key.
  const keyboard =
    Platform.OS === "web" && checkRole === "checkbox" && checked !== undefined
      ? {
          onKeyDown(event: {
            key: string;
            repeat: boolean;
            preventDefault(): void;
          }) {
            if (event.key !== " " && event.key !== "Spacebar") return;
            event.preventDefault();
            if (!disabled && !event.repeat) on();
          },
        }
      : {};
  return (
    <Pressable
      {...keyboard}
      ref={tooltip(label)}
      accessibilityRole={checked === undefined ? "button" : checkRole}
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled, expanded, checked }}
      aria-checked={checked}
      aria-expanded={expanded}
      disabled={disabled}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      onFocus={() => setFocus(keyboardFocus())}
      onBlur={() => setFocus(false)}
      onPress={(event) => press(event, on, double)}
      style={({ pressed }) => ({
        ...row,
        flex: fill ? 1 : undefined,
        minWidth: 0,
        minHeight: sizes.hit,
        paddingHorizontal: 5,
        paddingVertical: 4,
        borderRadius: sizes.radius,
        borderWidth: 1,
        borderColor: focus ? colors.accentText : "transparent",
        cursor: disabled ? "auto" : "pointer",
        backgroundColor:
          hover && !disabled
            ? colors.surface2
            : selected
              ? colors.selection
              : undefined,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {children}
    </Pressable>
  );
}
