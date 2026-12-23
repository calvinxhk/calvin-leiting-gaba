import React, { useState } from "react";
import { Platform, Pressable, View } from "react-native";
import { Icon as PaseoIcon } from "@getpaseo/plugin/client/ui";
import { icons, type IconName } from "./design";
import { T, row, useColors, useSizes, keyboardFocus } from "./ui";

export function Icon({
  name,
  color,
  role = "action",
}: {
  name: IconName;
  color: string;
  // "secondary" matches caption text, so the glyph never outweighs it.
  role?: "symbol" | "action" | "secondary";
}) {
  const size = useSizes()[role];
  return (
    <View
      accessible={false}
      style={{
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <PaseoIcon name={icons[name]} size={size} color={color} />
    </View>
  );
}

// React Native Web filters title props on Pressable. Set it on the host view.
export function tooltip(label: string) {
  return (node: View | null) => {
    if (Platform.OS === "web" && node && "title" in node) node.title = label;
  };
}

export function Tool({
  icon,
  label,
  on,
  caption,
  selected = false,
  expanded,
  disabled = false,
  strong = false,
}: {
  icon: IconName;
  label: string;
  on: () => void;
  caption?: string;
  selected?: boolean;
  expanded?: boolean;
  disabled?: boolean;
  strong?: boolean;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const highlighted = selected || hover || focused;
  const color = selected
    ? colors.accentText
    : highlighted || strong
      ? colors.foreground
      : colors.foregroundMuted;
  return (
    <Pressable
      ref={tooltip(label)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled, expanded }}
      aria-expanded={expanded}
      disabled={disabled}
      onPress={on}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      onFocus={() => setFocused(keyboardFocus())}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => ({
        ...row,
        gap: 4,
        justifyContent: "center",
        minHeight: sizes.hit,
        minWidth: sizes.hit,
        maxWidth: caption ? "100%" : undefined,
        paddingHorizontal: caption ? 6 : 0,
        borderRadius: sizes.radius,
        borderWidth: 1,
        borderColor: focused ? colors.accentText : "transparent",
        opacity: disabled ? 0.4 : pressed ? 0.65 : 1,
        cursor: disabled ? "auto" : "pointer",
        backgroundColor: selected
          ? colors.selection
          : hover || pressed
            ? colors.surface2
            : undefined,
      })}
    >
      <Icon
        name={icon}
        color={color}
        role={strong || icon === "options" ? "symbol" : "action"}
      />
      {caption && (
        <T color={color} size={sizes.secondary}>
          {caption}
        </T>
      )}
    </Pressable>
  );
}
