import React, { useRef, useState } from "react";
import { Platform, Pressable, View, useWindowDimensions } from "react-native";
import { WeatherActor } from "./weather-actor";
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
  const { height } = useWindowDimensions();
  const short = height > 0 && height < 480;
  const size = short ? 34 : stacked ? 42 : sizes.finger ? 56 : 48;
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
        paddingBottom: 3,
      }}
    >
      {focuses.map((key) => {
        const [label, hint] = descriptions[key];
        const count = counts[key];
        const selected = key === value;
        const hot = key === "need" && count > 0;
        const busy = key === "running" && count > 0;
        const paint = hot
          ? colors.dark
            ? "#FF97A9"
            : "#B82242"
          : busy
            ? colors.dark
              ? "#FFB16F"
              : "#AC390D"
            : colors.accentText;
        const onPaint =
          hot || busy ? (colors.dark ? "#152033" : "#FFFFFF") : colors.surface0;
        const labelInk = selected
          ? onPaint
          : hot || busy
            ? paint
            : colors.foregroundMuted;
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
              paddingVertical: 2,
              alignItems: "center",
              justifyContent: "center",
              gap: 1,
              borderRadius: sizes.radius + 4,
              borderWidth: 1,
              borderColor: focused === key ? colors.accentText : "transparent",
              backgroundColor: pressed
                ? colors.selection
                : hovered === key
                  ? colors.dark
                    ? "rgba(181,217,255,.13)"
                    : "rgba(255,255,255,.56)"
                  : undefined,
              cursor: "pointer",
              opacity: pressed ? 0.75 : 1,
            })}
          >
            <WeatherActor kind={key} active={count > 0} size={size} />
            <View
              style={{
                flexDirection: stacked ? "column-reverse" : "row",
                gap: stacked ? 0 : selected ? 5 : 4,
                alignItems: "center",
                justifyContent: "center",
                paddingHorizontal: stacked ? 8 : selected ? 7 : 2,
                paddingVertical: 2,
                borderRadius: stacked ? 12 : 24,
                backgroundColor: selected ? paint : undefined,
              }}
            >
              <T
                bold={selected || hot || busy}
                color={labelInk}
                size={stacked ? sizes.secondary : sizes.control}
              >
                {label}
              </T>
              <View
                style={{
                  alignItems: "center",
                  minWidth: selected ? undefined : sizes.secondary + 6,
                  paddingHorizontal: selected ? 0 : 4,
                  borderRadius: 16,
                  backgroundColor: selected
                    ? undefined
                    : hot
                      ? paint
                      : busy
                        ? colors.dark
                          ? "#4D2C22"
                          : "#FFE3CC"
                        : colors.surface2,
                }}
              >
                <T
                  tabular
                  bold={selected || hot || busy}
                  size={
                    stacked
                      ? sizes.title
                      : selected
                        ? sizes.control
                        : sizes.secondary
                  }
                  color={hot ? onPaint : labelInk}
                >
                  {count}
                </T>
              </View>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
