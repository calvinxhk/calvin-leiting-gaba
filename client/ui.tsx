import React, {
  createContext,
  useContext,
  useEffect,
  useSyncExternalStore,
} from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  Text,
  View,
  Pressable,
  type ViewStyle,
} from "react-native";
import { TextInput } from "@getpaseo/plugin/client/ui";
import type { panelPalette } from "./contrast";
import { states, type State } from "./model";
import { regular, type Sizes } from "./design";
export type Palette = ReturnType<typeof panelPalette>;
export const Colors = createContext<Palette>(null!);
export const useColors = () => useContext(Colors);
// Desktop metrics unless the host reports a compact, finger-driven layout.
export const Metrics = createContext<Sizes>(regular);
export const useSizes = () => useContext(Metrics);
// A focus frame is for keyboard travel. After a click or tap the control
// already shows what happened, so the frame would only add noise.
let keyboard = false;
type Listening = {
  addEventListener(type: string, listener: () => void, capture: boolean): void;
};
const page = (globalThis as { document?: Listening }).document;
if (Platform.OS === "web" && page?.addEventListener) {
  page.addEventListener("keydown", () => (keyboard = true), true);
  page.addEventListener("pointerdown", () => (keyboard = false), true);
}
export const keyboardFocus = () => Platform.OS !== "web" || keyboard;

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
  size,
  bold = false,
  color,
  flex = false,
  lines = 1,
  selectable = false,
  tabular = false,
}: {
  children: React.ReactNode;
  muted?: boolean;
  size?: number;
  bold?: boolean;
  color?: string;
  flex?: boolean;
  lines?: number;
  selectable?: boolean;
  tabular?: boolean;
}) {
  const c = useColors();
  const sizes = useSizes();
  const fontSize = size ?? sizes.title;
  return (
    <Text
      selectable={selectable}
      numberOfLines={lines}
      style={{
        color: color || (muted ? c.foregroundMuted : c.foreground),
        fontSize,
        lineHeight: Math.ceil(fontSize * 1.45),
        fontWeight: bold ? "600" : "400",
        fontVariant: tabular ? ["tabular-nums"] : undefined,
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
  quiet = false,
  destructive = false,
  help,
}: {
  label: string;
  on: () => void;
  selected?: boolean;
  small?: boolean;
  disabled?: boolean;
  fill?: boolean;
  quiet?: boolean;
  destructive?: boolean;
  help?: string;
}) {
  const c = useColors();
  const sizes = useSizes();
  const [hover, setHover] = React.useState(false);
  const [focused, focus] = React.useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={help || label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      onFocus={() => focus(keyboardFocus())}
      onBlur={() => focus(false)}
      onPress={on}
      style={({ pressed }) => ({
        flex: fill ? 1 : undefined,
        maxWidth: "100%",
        borderRadius: sizes.radius,
        borderWidth: 1,
        borderColor: focused
          ? c.foreground
          : destructive
            ? c.statusDanger
            : quiet || selected
              ? "transparent"
              : c.border,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: small ? 10 : 12,
        minHeight: small ? sizes.hit : sizes.hit + 6,
        cursor: disabled ? "auto" : "pointer",
        opacity: disabled ? 0.45 : pressed ? 0.68 : 1,
        backgroundColor: selected
          ? c.accent
          : hover
            ? c.surface2
            : quiet
              ? undefined
              : c.surface1,
      })}
    >
      <T
        size={small ? sizes.control : sizes.title}
        bold={selected || destructive}
        color={
          destructive
            ? c.statusDanger
            : selected
              ? c.accentForeground
              : quiet
                ? c.accentText
                : c.foreground
        }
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
  maxLength,
  multiline = false,
  disabled = false,
  focus: autoFocus = false,
  escape,
  submit,
  bare = false,
}: {
  placeholder: string;
  value: string;
  set: (v: string) => void;
  maxLength?: number;
  multiline?: boolean;
  disabled?: boolean;
  focus?: boolean;
  escape?: () => void;
  submit?: () => void;
  bare?: boolean;
}) {
  const c = useColors();
  const sizes = useSizes();
  const [focused, focus] = React.useState(false);
  return (
    <TextInput
      editable={!disabled}
      maxLength={maxLength}
      multiline={multiline}
      autoFocus={autoFocus}
      onFocus={() => focus(keyboardFocus())}
      onBlur={() => focus(false)}
      onKeyPress={(event) => {
        if (event.nativeEvent.key === "Escape") escape?.();
      }}
      onSubmitEditing={submit}
      accessibilityLabel={placeholder}
      autoCapitalize="none"
      autoCorrect={false}
      placeholder={placeholder}
      placeholderTextColor={c.foregroundMuted}
      value={value}
      onChangeText={set}
      style={{
        backgroundColor: bare ? "transparent" : c.surface0,
        color: c.foreground,
        borderColor: bare ? "transparent" : focused ? c.accentText : c.border,
        borderWidth: bare ? 0 : 1,
        paddingHorizontal: bare ? 0 : 10,
        borderRadius: sizes.radius,
        fontSize: sizes.input,
        height: multiline ? 92 : sizes.hit + 6,
        textAlignVertical: multiline ? "top" : "center",
        paddingVertical: multiline ? 8 : 0,
        minWidth: 0,
        flex: bare ? 1 : undefined,
        // The field's own frame shows focus; drop the browser's second ring.
        ...(Platform.OS === "web"
          ? ({ outlineStyle: "none" } as unknown as object)
          : {}),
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
          ? c.accentText
          : c.foregroundMuted;
}
export function StateTag({ state }: { state: State }) {
  const sizes = useSizes();
  return (
    <T size={sizes.secondary} color={tone(useColors(), state)}>
      {states[state]}
    </T>
  );
}

// Every running lamp turns on one shared clock, so a long list moves in step
// instead of flickering row by row.
const turn = new Animated.Value(0);
let turning = 0;
let loop: Animated.CompositeAnimation | undefined;
// All animated surfaces share the system preference, including changes made
// while the sidebar and radar are open.
let motionAllowed = false;
const observers = new Set<() => void>();
let motionSubscription: { remove(): void } | undefined;
function observeMotion(notify: () => void) {
  observers.add(notify);
  if (observers.size === 1) {
    const changed = (reduced: boolean) => {
      motionAllowed = !reduced;
      observers.forEach((listener) => listener());
    };
    motionSubscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      changed,
    );
    const subscription = motionSubscription;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (subscription === motionSubscription) changed(reduced);
      })
      .catch(() => {});
  }
  return () => {
    observers.delete(notify);
    if (!observers.size) {
      motionSubscription?.remove();
      motionSubscription = undefined;
      motionAllowed = false;
    }
  };
}
export function useMotion() {
  return useSyncExternalStore(
    observeMotion,
    () => motionAllowed,
    () => false,
  );
}

function startTurning() {
  if (loop) return;
  loop = Animated.loop(
    Animated.timing(turn, {
      toValue: 1,
      duration: 1500,
      easing: Easing.linear,
      useNativeDriver: Platform.OS !== "web",
    }),
  );
  loop.start();
}
function useTurning(active: boolean) {
  useEffect(() => {
    if (!active) return;
    turning++;
    startTurning();
    return () => {
      if (--turning) return;
      loop?.stop();
      loop = undefined;
      turn.setValue(0);
    };
  }, [active]);
}

// The one signal language of the plugin: a turning ring is working, a lit lamp
// with a halo is waiting for the user, a plain dot has finished its turn, and
// an empty ring is resting.
export function Lamp({ state, size }: { state: State; size?: number }) {
  const c = useColors();
  const sizes = useSizes();
  const box = size ?? sizes.lamp;
  const color =
    state === "permission"
      ? c.lampWarning
      : state === "error"
        ? c.lampDanger
        : state === "running"
          ? c.lampSuccess
          : state === "finished"
            ? c.accent
            : c.foregroundMuted;
  const motion = useMotion();
  useTurning(motion && state === "running");
  const frame: ViewStyle = {
    width: box,
    height: box,
    alignItems: "center",
    justifyContent: "center",
  };
  if (state === "running")
    return (
      <Animated.View
        accessible={false}
        style={{
          ...frame,
          borderRadius: box / 2,
          borderWidth: Math.max(1.5, box / 6),
          borderColor: color,
          borderRightColor: "transparent",
          transform: [
            {
              rotate: turn.interpolate({
                inputRange: [0, 1],
                outputRange: ["0deg", "360deg"],
              }),
            },
          ],
        }}
      />
    );
  if (state === "permission" || state === "error")
    return (
      <View accessible={false} style={frame}>
        <View
          style={{
            position: "absolute",
            left: -2,
            right: -2,
            top: -2,
            bottom: -2,
            borderRadius: box,
            backgroundColor: color,
            opacity: 0.26,
          }}
        />
        <View
          style={{
            width: box - 2,
            height: box - 2,
            borderRadius: state === "error" ? 2.5 : box / 2,
            backgroundColor: color,
          }}
        />
      </View>
    );
  if (state === "finished")
    return (
      <View accessible={false} style={frame}>
        <View
          style={{
            width: box - 3,
            height: box - 3,
            borderRadius: box / 2,
            backgroundColor: color,
          }}
        />
      </View>
    );
  return (
    <View accessible={false} style={frame}>
      <View
        style={{
          width: box - 2,
          height: box - 2,
          borderRadius: box / 2,
          borderWidth: 1.5,
          borderColor: color,
          opacity: state === "closed" ? 0.4 : 0.75,
        }}
      />
    </View>
  );
}

export type Segment<Value extends string> = {
  value: Value;
  label: string;
  count?: number;
  // Colour of the count while it is above zero, such as waiting sessions.
  alert?: string;
};
export function Segmented<Value extends string>({
  label,
  options,
  value,
  change,
  disabled = false,
  stacked = false,
}: {
  label: string;
  options: readonly Segment<Value>[];
  value: Value | undefined;
  change: (next: Value) => void;
  disabled?: boolean;
  // In a narrow sidebar the count sits above its label so neither is cut.
  stacked?: boolean;
}) {
  const c = useColors();
  const sizes = useSizes();
  const touch = sizes.finger;
  const [hovered, hover] = React.useState<Value>();
  const [focused, focus] = React.useState<Value>();
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={label}
      style={{
        flexDirection: "row",
        padding: 2,
        gap: 2,
        borderRadius: sizes.radius + 2,
        backgroundColor: touch ? c.surface2 : c.surface1,
        borderWidth: touch ? 0 : 1,
        borderColor: c.border,
      }}
    >
      {options.map((option) => {
        const selected = option.value === value;
        const lit = option.count !== undefined && option.count > 0;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityLabel={
              option.label +
              (option.count === undefined ? "" : " " + option.count)
            }
            accessibilityState={{ selected, disabled }}
            // React Native Web reads the ARIA prop, native the state above.
            aria-selected={selected}
            disabled={disabled}
            onHoverIn={() => hover(option.value)}
            onHoverOut={() => hover(undefined)}
            onFocus={() => keyboardFocus() && focus(option.value)}
            onBlur={() => focus(undefined)}
            onPress={() => change(option.value)}
            style={({ pressed }) => ({
              flexGrow: 1,
              flexShrink: 1,
              flexBasis: stacked || touch ? 0 : "auto",
              flexDirection: stacked ? "column-reverse" : "row",
              alignItems: "center",
              justifyContent: "center",
              gap: stacked ? 0 : 4,
              minHeight: touch ? sizes.hit : sizes.hit - 4,
              paddingVertical: stacked ? 3 : 0,
              paddingHorizontal: stacked || touch ? 2 : 6,
              borderRadius: sizes.radius,
              borderWidth: 1,
              borderColor:
                focused === option.value ? c.accentText : "transparent",
              cursor: disabled ? "auto" : "pointer",
              opacity: disabled ? 0.5 : pressed ? 0.7 : 1,
              backgroundColor: selected
                ? touch
                  ? c.dark
                    ? c.selection
                    : c.surface0
                  : c.surface2
                : hovered === option.value
                  ? c.selection
                  : undefined,
            })}
          >
            <T
              size={stacked ? sizes.secondary : sizes.control}
              bold={selected}
              color={
                selected
                  ? touch
                    ? c.accentText
                    : c.foreground
                  : c.foregroundMuted
              }
            >
              {option.label}
            </T>
            {option.count !== undefined && (
              <T
                tabular
                size={stacked ? sizes.title : sizes.secondary}
                bold={stacked || (lit && !!option.alert)}
                color={
                  lit && option.alert
                    ? option.alert
                    : selected
                      ? c.foreground
                      : c.foregroundMuted
                }
              >
                {option.count}
              </T>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
export function Panel({ children }: { children: React.ReactNode }) {
  const c = useColors();
  const sizes = useSizes();
  return (
    <View
      style={{
        backgroundColor: c.surface1,
        borderRadius: sizes.radius + 2,
        padding: 10,
        gap: sizes.gap,
        borderColor: c.border,
        borderWidth: 1,
      }}
    >
      {children}
    </View>
  );
}
