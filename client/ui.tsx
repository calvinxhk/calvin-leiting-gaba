import React, { createContext, useContext } from "react";
import { Text, View, Pressable, TextInput, type ViewStyle } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { states, type State } from "./model";
export type Palette = PluginTheme["colors"];
export const Colors = createContext<Palette>(null!);
export const useColors = () => useContext(Colors);
export const row: ViewStyle = {
  flexDirection: "row",
  alignItems: "center",
  gap: 6,
};
export const wrap: ViewStyle = { ...row, flexWrap: "wrap" };
export const entries = <T extends object>(v: T) =>
  Object.keys(v) as (keyof T)[];
export function T({
  children,
  muted = false,
  size = 13,
  bold = false,
  color,
  flex = false,
  lines = 1,
}: {
  children: React.ReactNode;
  muted?: boolean;
  size?: number;
  bold?: boolean;
  color?: string;
  flex?: boolean;
  lines?: number;
}) {
  const c = useColors();
  return (
    <Text
      numberOfLines={lines}
      style={{
        color: color || (muted ? c.foregroundMuted : c.foreground),
        fontSize: size,
        lineHeight: Math.ceil(size * 1.45),
        fontWeight: bold ? "600" : "400",
        flex: flex ? 1 : undefined,
        flexShrink: 1,
      }}
    >
      {children}
    </Text>
  );
}
export function Button({
  label,
  on,
  selected = false,
  small = false,
  disabled = false,
  fill = false,
  help,
}: {
  label: string;
  on: () => void;
  selected?: boolean;
  small?: boolean;
  disabled?: boolean;
  fill?: boolean;
  help?: string;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={help || label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={on}
      style={({ pressed }) => ({
        flex: fill ? 1 : undefined,
        maxWidth: "100%",
        borderRadius: 8,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: small ? 8 : 10,
        minHeight: small ? 28 : 35,
        opacity: disabled ? 0.45 : pressed ? 0.68 : 1,
        backgroundColor: selected ? c.accent : c.surface2,
      })}
    >
      <T
        size={small ? 12 : 13}
        bold={selected}
        color={selected ? c.accentForeground : c.foreground}
      >
        {label}
      </T>
    </Pressable>
  );
}
export function Input({
  placeholder,
  value,
  set,
}: {
  placeholder: string;
  value: string;
  set: (v: string) => void;
}) {
  const c = useColors();
  return (
    <TextInput
      accessibilityLabel={placeholder}
      autoCapitalize="none"
      autoCorrect={false}
      placeholder={placeholder}
      placeholderTextColor={c.foregroundMuted}
      value={value}
      onChangeText={set}
      style={{
        backgroundColor: c.surface0,
        color: c.foreground,
        borderColor: c.border,
        borderWidth: 1,
        paddingHorizontal: 10,
        borderRadius: 8,
        fontSize: 13,
        height: 36,
        minWidth: 0,
      }}
    />
  );
}
export function tone(c: Palette, s: State) {
  return s === "permission"
    ? c.statusWarning
    : s === "error"
      ? c.statusDanger
      : s === "running"
        ? c.statusSuccess
        : s === "finished"
          ? c.accent
          : c.foregroundMuted;
}
export function StateTag({ state }: { state: State }) {
  return (
    <T size={11} color={tone(useColors(), state)}>
      ● {states[state]}
    </T>
  );
}
export function Panel({ children }: { children: React.ReactNode }) {
  const c = useColors();
  return (
    <View
      style={{
        backgroundColor: c.surface1,
        borderRadius: 12,
        padding: 10,
        gap: 9,
        borderColor: c.border,
        borderWidth: 1,
      }}
    >
      {children}
    </View>
  );
}
