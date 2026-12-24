import React, { useState, type ReactNode } from "react";
import { Platform, Pressable, View, type ViewStyle } from "react-native";
import { Icon, tooltip } from "./icons";
import type { Machine } from "./hosts";
import { folderTitle, type W } from "./model";
import { LaunchSky } from "./orbit";
import { keyboardFocus, row, T, useSizes } from "./ui";

// The launch deck keeps its own blue in both appearances, so the main action
// looks the same by night and by day. White reads at 4.9:1 or more on it.
const deck = { base: "#1F6FD1", ink: "#FFFFFF", soft: "#E3EFFF" };
const glow =
  "linear-gradient(100deg, rgba(31,111,209,1) 0%, rgba(26,95,186,0.94) 48%, rgba(14,58,128,0.5) 100%)";
const fill = (
  Platform.OS === "web"
    ? { backgroundImage: glow }
    : { experimental_backgroundImage: glow }
) as ViewStyle;

function Key({
  label,
  on,
  grow = false,
  children,
}: {
  label: string;
  on: () => void;
  grow?: boolean;
  children: ReactNode;
}) {
  const sizes = useSizes();
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      ref={tooltip(label)}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={on}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      onFocus={() => setFocused(keyboardFocus())}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => ({
        ...row,
        gap: 8,
        flex: grow ? 1 : undefined,
        minWidth: grow ? 0 : sizes.hit + 4,
        minHeight: sizes.hit + (sizes.finger ? 2 : 8),
        justifyContent: grow ? "flex-start" : "center",
        paddingHorizontal: grow ? 9 : 0,
        borderWidth: 2,
        borderRadius: 10,
        borderColor: focused ? deck.ink : "transparent",
        cursor: "pointer",
        backgroundColor: pressed
          ? "rgba(4,20,48,0.28)"
          : hover
            ? "rgba(255,255,255,0.13)"
            : undefined,
      })}
    >
      {children}
    </Pressable>
  );
}

// The sidebar's standing way to start a session. It goes straight to the
// workspace on screen, and the arrow offers every other place.
export function QuickCreate({
  workspace,
  machine,
  start,
  choose,
}: {
  workspace?: W;
  // The host it would start on, when there are several to mix up.
  machine?: Machine;
  start: (workspace: W) => void;
  choose: () => void;
}) {
  const sizes = useSizes();
  const name = workspace && folderTitle(workspace);
  const port = sizes.finger ? 26 : 22;
  return (
    <View
      style={{
        ...row,
        gap: 0,
        marginBottom: 8,
        borderRadius: 10,
        overflow: "hidden",
        backgroundColor: deck.base,
      }}
    >
      <LaunchSky veil={fill} />
      <Key
        grow
        label={name ? "在当前工作区新建会话 · " + name : "选择位置新建会话"}
        on={() => (workspace ? start(workspace) : choose())}
      >
        <View
          style={{
            width: port,
            height: port,
            flexShrink: 0,
            borderRadius: port / 2,
            borderWidth: 1.5,
            borderColor: "rgba(255,255,255,0.75)",
            backgroundColor: "rgba(255,255,255,0.14)",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon name="add" color={deck.ink} />
        </View>
        <View style={{ flexShrink: 0 }}>
          <T bold size={sizes.title} color={deck.ink}>
            新建会话
          </T>
        </View>
        {name && (
          <View style={{ ...row, flex: 1, minWidth: 0, gap: 5 }}>
            {machine && (
              <View ref={tooltip(machine.label)}>
                <Icon name={machine.icon} color={deck.soft} />
              </View>
            )}
            <T flex size={sizes.secondary} color={deck.soft}>
              {name}
            </T>
          </View>
        )}
      </Key>
      {workspace && (
        <>
          <View
            style={{
              width: 1,
              height: "56%",
              backgroundColor: "rgba(255,255,255,0.35)",
            }}
          />
          <Key label="选择其他位置新建会话" on={choose}>
            <Icon name="down" color={deck.ink} />
          </Key>
        </>
      )}
    </View>
  );
}
