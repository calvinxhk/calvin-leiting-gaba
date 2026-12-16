import React, { useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { connectionNames, type hostCounts, type Machine } from "./hosts";
import { stageLabels } from "./stages";
import { Tool, tooltip } from "./icons";
import { keyboardFocus, row, T, useColors, useSizes } from "./ui";

type Counts = ReturnType<typeof hostCounts>;

function HostChip({
  name,
  note,
  status,
  short,
  summary = false,
  online,
  selected,
  on,
}: {
  name: string;
  note?: string;
  status: string;
  short: string;
  summary?: boolean;
  online: boolean;
  selected: boolean;
  on: () => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [hovered, hover] = useState(false);
  const [focused, focus] = useState(false);
  const label =
    "只看主机 " + name + " · " + [status, note].filter(Boolean).join(" · ");
  return (
    <Pressable
      ref={tooltip(label)}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={on}
      onHoverIn={() => hover(true)}
      onHoverOut={() => hover(false)}
      onFocus={() => focus(keyboardFocus())}
      onBlur={() => focus(false)}
      style={({ pressed }) => ({
        justifyContent: "center",
        minHeight: sizes.finger ? 54 : 35,
        // Leave the longer status names room while keeping two cards in
        // view on a 320px phone (122 + 5 gap + 168).
        width: sizes.finger ? (summary ? 122 : 168) : undefined,
        maxWidth: sizes.finger ? undefined : 188,
        paddingVertical: sizes.finger ? 6 : 4,
        paddingHorizontal: 9,
        gap: 2,
        borderRadius: 11,
        borderWidth: 1,
        borderColor: selected || focused ? colors.accentText : colors.border,
        backgroundColor: selected
          ? colors.selection
          : hovered
            ? colors.surface2
            : colors.surface1,
        cursor: "pointer",
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View style={{ ...row, gap: 6 }}>
        <View
          style={{
            width: 7,
            height: 7,
            borderRadius: 4,
            backgroundColor: online
              ? colors.lampSuccess
              : colors.foregroundMuted,
          }}
        />
        <T
          bold
          flex={sizes.finger}
          size={sizes.control}
          color={
            selected
              ? colors.accentText
              : online
                ? colors.foreground
                : colors.foregroundMuted
          }
        >
          {name}
        </T>
        {sizes.finger ? (
          !!note && (
            <View style={{ maxWidth: "42%" }}>
              <T muted size={sizes.secondary}>
                {note}
              </T>
            </View>
          )
        ) : (
          <T muted tabular size={sizes.secondary}>
            {short}
          </T>
        )}
      </View>
      {sizes.finger && (
        <T muted tabular size={sizes.secondary} lines={2}>
          {status.replace(/ · /g, "  ")}
        </T>
      )}
    </Pressable>
  );
}

// A single strip leaves the chart at the same height for two and twenty hosts.
// Keep the all-host control in reach even after scrolling a long desktop list.
export function HostRail({
  hosts,
  selected,
  counts,
  online,
  pick,
}: {
  hosts: Machine[];
  selected?: string;
  counts: Counts;
  online: number;
  pick: (id: string) => void;
}) {
  const sizes = useSizes();
  const list = useRef<ScrollView>(null);
  const [view, measure] = useState(0);
  const [content, length] = useState(0);
  const [offset, scroll] = useState(0);
  const overflow = !sizes.finger && content > view + 1;
  const items = useMemo(
    () =>
      [...hosts].sort(
        (left, right) =>
          Number(right.pinned) - Number(left.pinned) ||
          Number(right.status === "online") - Number(left.status === "online"),
      ),
    [hosts],
  );
  const all = (
    <HostChip
      summary
      name="全部主机"
      online={!!online}
      status={online + "/" + hosts.length + " 台在线"}
      short={online + "/" + hosts.length}
      selected={!selected}
      on={() => pick("")}
    />
  );
  function advance(direction: number) {
    const x = Math.min(
      content - view,
      Math.max(0, offset + direction * view * 0.78),
    );
    list.current?.scrollTo({ x, animated: false });
  }
  return (
    <View style={{ ...row, gap: 5 }}>
      {!sizes.finger && all}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        ref={list}
        style={{ flex: 1, minWidth: 0 }}
        contentContainerStyle={{ gap: 5 }}
        scrollEventThrottle={64}
        onLayout={(event) => measure(event.nativeEvent.layout.width)}
        onContentSizeChange={(width) => length(width)}
        onScroll={(event) => scroll(event.nativeEvent.contentOffset.x)}
      >
        {sizes.finger && all}
        {items.map((item) => {
          const count = counts.get(item.serverId);
          const live = item.status === "online";
          const status = !live
            ? connectionNames[item.status]
            : count
              ? (count.running
                  ? stageLabels.running + count.running + " · "
                  : "") +
                (count.need ? stageLabels.need + count.need + " · " : "") +
                "共" +
                count.sessions
              : "没有会话";
          return (
            <HostChip
              key={item.serverId}
              name={item.label}
              note={item.note}
              online={live}
              status={status}
              short={live ? String(count?.sessions ?? 0) : status}
              selected={selected === item.serverId}
              on={() => pick(selected === item.serverId ? "" : item.serverId)}
            />
          );
        })}
      </ScrollView>
      {overflow && (
        <View style={{ ...row, gap: 0 }}>
          <Tool
            label="前面的主机"
            icon="left"
            disabled={offset <= 1}
            on={() => advance(-1)}
          />
          <Tool
            label="后面的主机"
            icon="right"
            disabled={offset + view >= content - 1}
            on={() => advance(1)}
          />
        </View>
      )}
    </View>
  );
}
