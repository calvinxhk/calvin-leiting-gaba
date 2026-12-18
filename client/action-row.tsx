import React, { useState, type ReactNode } from "react";
import { Pressable } from "react-native";
import { row, useColors, useSizes, keyboardFocus } from "./ui";
import { tooltip } from "./icons";

// Shared focus, click target and hover behavior for compact sidebar actions.
export function ActionRow({
  label,
  on,
  children,
  selected = false,
  disabled = false,
  fill = false,
  expanded,
  checked,
}: {
  label: string;
  on: () => void;
  children: ReactNode;
  selected?: boolean;
  disabled?: boolean;
  fill?: boolean;
  expanded?: boolean;
  // Set for one option of a group; the row then reads as a radio button.
  checked?: boolean;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  return (
    <Pressable
      ref={tooltip(label)}
      accessibilityRole={checked === undefined ? "button" : "radio"}
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled, expanded, checked }}
      aria-checked={checked}
      disabled={disabled}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      onFocus={() => setFocus(keyboardFocus())}
      onBlur={() => setFocus(false)}
      onPress={on}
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
