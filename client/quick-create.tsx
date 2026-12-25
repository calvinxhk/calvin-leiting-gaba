import React, { useState, type ReactNode } from "react";
import { Platform, Pressable, View, type ViewStyle } from "react-native";
import type { Machine } from "./hosts";
import { Icon, tooltip } from "./icons";
import { LaunchSky } from "./orbit";
import { placeLabel, type PlaceName } from "./places";
import { keyboardFocus, row, T, useSizes } from "./ui";
import { MachineTile } from "./machine-tile";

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
  style,
  children,
}: {
  label: string;
  on: () => void;
  style: ViewStyle;
  children: ReactNode;
}) {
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
      style={{
        ...row,
        borderWidth: 2,
        borderColor: focused ? deck.ink : "transparent",
        cursor: "pointer",
        overflow: "hidden",
        ...style,
      }}
    >
      {({ pressed }) => (
        <>
          {(hover || pressed) && (
            <View
              style={{
                position: "absolute",
                top: -2,
                right: -2,
                bottom: -2,
                left: -2,
                backgroundColor: pressed
                  ? "rgba(4,20,48,0.28)"
                  : "rgba(255,255,255,0.13)",
              }}
            />
          )}
          {children}
        </>
      )}
    </Pressable>
  );
}

// The sidebar's standing way to start a session. The deck launches, and the
// plate docked on it says where to, with that host's tile. Pressing the plate
// picks somewhere else.
export function QuickCreate({
  name,
  machine,
  single,
  start,
  choose,
}: {
  name: PlaceName;
  machine?: Machine;
  // With one host its colour has nothing to tell apart.
  single: boolean;
  start: () => void;
  choose: () => void;
}) {
  const sizes = useSizes();
  const port = sizes.finger ? 28 : 22;
  const where = [placeLabel(name), !single && machine?.label]
    .filter(Boolean)
    .join(" · ");
  // The plate keeps a full touch target inside the deck's rim.
  const plate = Math.max(sizes.hit, 38);
  return (
    <View
      style={{
        ...row,
        gap: 0,
        marginBottom: 8,
        borderRadius: 12,
        overflow: "hidden",
        backgroundColor: deck.base,
      }}
    >
      <LaunchSky veil={fill} />
      <Key
        label={"在 " + where + " 新建会话"}
        on={start}
        style={{
          flexGrow: 0.25,
          flexShrink: 0,
          gap: 8,
          minHeight: plate + 8,
          paddingLeft: 9,
          paddingRight: 6,
          borderRadius: 12,
        }}
      >
        <View
          style={{
            width: port,
            height: port,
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
        <T bold size={sizes.title} color={deck.ink}>
          新建会话
        </T>
      </Key>
      <Key
        label={"更换位置 · " + where}
        on={choose}
        style={{
          // A share of the deck rather than the name's own width, so the
          // button keeps its shape wherever it points.
          flexGrow: 1,
          flexBasis: 0,
          minWidth: 0,
          gap: 7,
          minHeight: plate,
          margin: 4,
          marginLeft: 0,
          paddingHorizontal: 7,
          borderRadius: 9,
          // Glass over the deck: the machine's own colour stays on its tile,
          // where it does not fight the deck's blue.
          backgroundColor: "rgba(6,28,68,0.42)",
        }}
      >
        {!single && machine && (
          <MachineTile machine={machine} size={sizes.finger ? 28 : 24} />
        )}
        <View style={{ flexGrow: 1, width: 0, minWidth: 0 }}>
          <T bold size={sizes.control} color={deck.ink}>
            {name.title}
          </T>
          {!!name.detail && (
            <View style={{ ...row, gap: 4 }}>
              <Icon name="workspace" role="secondary" color={deck.soft} />
              <T flex size={sizes.secondary} color={deck.soft}>
                {name.detail}
              </T>
            </View>
          )}
        </View>
        <Icon name="down" color={deck.ink} />
      </Key>
    </View>
  );
}
