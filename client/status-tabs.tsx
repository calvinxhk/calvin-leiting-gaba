import React, { useRef, useState } from "react";
import { Platform, Pressable, View } from "react-native";
import { tooltip } from "./icons";
import type { NodeRow } from "./model";
import { focuses, type Focus } from "./sidebar";
import { keyboardFocus, T, useColors, useSizes } from "./ui";

const descriptions: Record<Focus, [string, string]> = {
  all: ["全部", "当前范围的全部会话，含空白和已关闭的会话"],
  running: ["在干", "正在启动、执行，或仍有后台工作和子任务"],
  need: ["等你", "有待回答的问题、待确认的请求或需要处理的异常"],
  finished: ["收工", "本轮已结束，且当前没有待处理请求。已读后仍保留"],
};

export function StatusTabs({
  root,
  value,
  change,
  stacked,
}: {
  root: Pick<NodeRow, "total" | "need" | "counts">;
  value: Focus;
  change: (next: Focus) => void;
  stacked: boolean;
}) {
  const colors = useColors();
  const sizes = useSizes();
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
  const counts = {
    all: root.total,
    running: root.counts.running,
    need: root.need,
    finished: root.counts.finished,
  };
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel="按状态筛选会话"
      style={{
        flexDirection: "row",
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
      }}
    >
      {focuses.map((key) => {
        const [label, hint] = descriptions[key];
        const count = counts[key];
        const selected = key === value;
        const signal =
          count && key === "need"
            ? colors.statusWarning
            : count && key === "running"
              ? colors.statusSuccess
              : undefined;
        const ink = selected ? colors.accentText : colors.foregroundMuted;
        return (
          <Pressable
            key={key}
            {...keyboard(key)}
            ref={(node) => {
              controls.current[key] = node;
              tooltip(label + " " + count + " · " + hint)(node);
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
              flex: 1,
              minWidth: 0,
              minHeight: sizes.finger ? sizes.hit : 36,
              paddingVertical: stacked ? 6 : 3,
              flexDirection: stacked ? "column-reverse" : "row",
              alignItems: "center",
              justifyContent: "center",
              gap: stacked ? 1 : 5,
              borderRadius: sizes.radius,
              borderWidth: 1,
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
            <T
              bold={selected}
              color={ink}
              size={stacked ? sizes.secondary : sizes.control}
            >
              {label}
            </T>
            <View
              style={{
                alignItems: "center",
                minWidth: sizes.secondary + 8,
                paddingHorizontal: 5,
                borderRadius: 20,
                backgroundColor: selected ? colors.accentText : colors.surface2,
              }}
            >
              <T
                tabular
                bold={selected || !!signal}
                size={stacked ? sizes.title : sizes.secondary}
                color={selected ? colors.surface0 : signal || ink}
              >
                {count}
              </T>
            </View>
            {selected && (
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  bottom: -2,
                  left: "18%",
                  right: "18%",
                  height: 2,
                  borderRadius: 1,
                  backgroundColor: colors.accentText,
                }}
              />
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
