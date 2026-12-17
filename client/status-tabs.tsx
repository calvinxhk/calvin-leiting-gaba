import React, { useRef, useState } from "react";
import { Platform, Pressable, View, useWindowDimensions } from "react-native";
import { StageReadout } from "./stage-readout";
import { stageCounts, type NodeRow } from "./model";
import { descriptions, focuses, stageLabels, type Focus } from "./stages";
import { keyboardFocus, useColors, useSizes } from "./ui";

export function StatusTabs({
  root,
  value,
  change,
  tight,
  width,
  unread,
}: {
  root: Pick<NodeRow, "total" | "need" | "counts">;
  value: Focus;
  change: (next: Focus) => void;
  tight: boolean;
  width: number;
  unread: number;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const { height, fontScale } = useWindowDimensions();
  const paired =
    width > 0 && width < 20 + 4 * (20 + 3 * sizes.secondary * fontScale);
  const short = height > 0 && height < 480;
  const [hovered, hover] = useState<Focus>();
  const [focused, focus] = useState<Focus>();
  const controls = useRef<Partial<Record<Focus, View | null>>>({});
  function activate(key: Focus) {
    const next = key === value ? "all" : key;
    if (Platform.OS === "web" && keyboardFocus() && key !== next)
      controls.current[next]?.focus();
    change(next);
  }
  // React Native Web handles Enter on tabs, but limits Space to buttons.
  function keyboard(key: Focus) {
    if (Platform.OS !== "web") return {};
    return {
      tabIndex: key === value ? (0 as const) : (-1 as const),
      onKeyDown(event: {
        key: string;
        repeat: boolean;
        preventDefault(): void;
      }) {
        if (event.key === " " || event.key === "Spacebar") {
          event.preventDefault();
          if (!event.repeat) activate(key);
          return;
        }
        const index = focuses.indexOf(key);
        let target: number;
        switch (event.key) {
          case "Home":
            target = 0;
            break;
          case "End":
            target = focuses.length - 1;
            break;
          case "ArrowLeft":
            target = (index + focuses.length - 1) % focuses.length;
            break;
          case "ArrowRight":
            target = (index + 1) % focuses.length;
            break;
          default:
            return;
        }
        event.preventDefault();
        const next = focuses[target];
        controls.current[next]?.focus();
        if (next !== value) change(next);
      },
    };
  }
  const counts = stageCounts(root);
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel="按状态筛选会话"
      style={{
        flexDirection: "row",
        flexWrap: paired ? "wrap" : "nowrap",
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
      }}
    >
      {focuses.map((key) => {
        const label = stageLabels[key];
        const hint =
          descriptions[key] +
          (key === "finished" && unread ? "，其中 " + unread + " 条未读" : "");
        const count = counts[key];
        const selected = key === value;
        return (
          <Pressable
            key={key}
            {...keyboard(key)}
            ref={(node) => {
              controls.current[key] = node;
            }}
            accessibilityRole="tab"
            accessibilityLabel={label + " " + count}
            accessibilityHint={hint}
            accessibilityState={{ selected }}
            aria-selected={selected}
            onHoverIn={() => hover(key)}
            onHoverOut={() => hover(undefined)}
            onFocus={() => keyboardFocus() && focus(key)}
            onBlur={() => focus(undefined)}
            onPress={() => activate(key)}
            style={({ pressed }) => ({
              flexBasis: paired ? "50%" : "25%",
              minWidth: 0,
              minHeight: sizes.hit,
              alignItems: "center",
              justifyContent: "center",
              paddingTop: short ? 1 : 5,
              paddingBottom: short ? 3 : 10,
              borderWidth: 1,
              borderRadius: sizes.radius,
              borderColor: focused === key ? colors.accentText : "transparent",
              backgroundColor: pressed
                ? colors.selection
                : hovered === key
                  ? colors.surface2
                  : undefined,
              cursor: "pointer",
              opacity: pressed ? 0.75 : 1,
            })}
          >
            <StageReadout
              stage={key}
              count={count}
              total={counts.all}
              selected={selected}
              compact={short || paired}
              tight={tight}
              unread={key === "finished" && unread > 0}
            />
            {selected && (
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  bottom: -2,
                  height: 2,
                  width: "62%",
                  borderRadius: 1,
                  backgroundColor:
                    key === "need" && count
                      ? colors.statusWarning
                      : colors.accentText,
                }}
              />
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
