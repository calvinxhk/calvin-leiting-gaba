import React, { useState } from "react";
import {
  Platform,
  Pressable,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { ink, sectorAt, tones } from "./radar-art";
import { Dial, ordinal } from "./radar-dial";
import type { RadarProject } from "./radar-data";
import { tooltip } from "./icons";
import { RadarName } from "./radar-name";
import { heatScale, HeatHeader, HeatRow } from "./radar-heat";
import { keyboardFocus, row, T, useSizes } from "./ui";

function ProjectLine({
  project,
  index,
  active,
  highlighted,
  tile,
  detailed,
  on,
  hover,
}: {
  project: RadarProject;
  index: number;
  active: boolean;
  highlighted: boolean;
  tile: boolean;
  detailed: boolean;
  on: () => void;
  hover: (key: string) => void;
}) {
  const { node } = project;
  const sizes = useSizes();
  const [focused, focus] = useState(false);
  const hot = highlighted || focused;
  const details = !node.total
    ? "暂无会话"
    : [
        project.hostCount + " 台主机",
        project.latest ? "最近活跃 " + project.latest : "时间未知",
      ].join(" · ");
  const label =
    "筛选项目 " +
    node.name +
    " · " +
    node.total +
    " 会话，" +
    node.need +
    " 待处理，" +
    node.counts.running +
    " 执行中，" +
    details;
  const parts = [
    [node.counts.permission, tones["待授权"]],
    [node.counts.error, tones["异常"]],
    [node.counts.running, tones["执行中"]],
    [node.counts.finished, tones["本轮结束"]],
    [node.counts.idle + node.counts.closed, tones["空闲 / 关闭"]],
  ] as const;
  return (
    <Pressable
      ref={tooltip(label)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      onPress={on}
      onHoverIn={() => hover(node.key)}
      onHoverOut={() => hover("")}
      onFocus={() => {
        focus(keyboardFocus());
        if (keyboardFocus()) hover(node.key);
      }}
      onBlur={() => {
        focus(false);
        hover("");
      }}
      style={({ pressed }) => ({
        ...row,
        gap: tile ? 5 : 9,
        width: tile ? "49%" : undefined,
        paddingHorizontal: tile ? 6 : 9,
        paddingVertical: tile ? 4 : detailed ? 8 : 6,
        minHeight: Math.max(42, sizes.hit),
        borderRadius: 10,
        borderWidth: 1,
        borderColor: focused || active ? ink.trace : "transparent",
        backgroundColor:
          hot || pressed ? "#273855" : active ? "#1C3949" : ink.panel,
        opacity: pressed ? 0.75 : 1,
        cursor: "pointer",
      })}
    >
      <Text
        style={{
          fontVariant: ["tabular-nums"],
          fontWeight: "600",
          color: hot || active ? ink.trace : ink.soft,
          fontSize: tile ? 12 : sizes.secondary,
        }}
      >
        {ordinal(index)}
      </Text>
      <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
        <View style={row}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <RadarName
              name={node.name}
              size={tile ? 13 : sizes.finger ? 15 : detailed ? 14 : 13}
            />
          </View>
          {!tile && !!node.need && (
            <T color={tones["待授权"]} tabular size={sizes.secondary}>
              {node.need} 等你
            </T>
          )}
          <T
            bold
            tabular
            color={ink.paper}
            size={sizes.finger && !tile ? 16 : 14}
          >
            {node.total}
          </T>
        </View>
        {detailed && (
          <T size={Math.max(12, sizes.secondary)} color={ink.soft}>
            {details}
          </T>
        )}
        <View
          style={{
            flexDirection: "row",
            height: 4,
            backgroundColor: ink.edge,
            borderRadius: 4,
            overflow: "hidden",
          }}
        >
          {parts.map(([count, color]) =>
            count ? (
              <View
                key={color}
                style={{ flex: count, backgroundColor: color }}
              />
            ) : null,
          )}
        </View>
      </View>
    </Pressable>
  );
}

export function ProjectRadar({
  projects,
  now,
  selected,
  pick,
  width,
  paged,
  ageRail,
  age,
  pickCell,
  hover,
  peek,
}: {
  projects: RadarProject[];
  now: number;
  selected: string;
  pick: (key: string) => void;
  width: number;
  paged: boolean;
  ageRail?: React.ReactNode;
  age: string;
  pickCell: (key: string, age: string) => void;
  hover: string;
  peek: (key: string) => void;
}) {
  const { height, fontScale } = useWindowDimensions();
  const sizes = useSizes();
  const wide = width >= (sizes.finger ? 470 : 393) * Math.max(1, fontScale);
  const tiles =
    !wide && projects.length > 1 && width >= 245 * Math.max(1, fontScale);
  const mobileLimit = Math.max(184, Math.min(264, height * 0.29));
  const railWidth = Math.ceil(58 * fontScale);
  const available = ageRail ? width - railWidth - 6 : width;
  const desktopLimit = Math.min(560, Math.max(396, height * 0.4));
  const size = Math.floor(
    Math.min(
      wide ? desktopLimit : sizes.finger ? mobileLimit : 312,
      wide ? width * 0.49 : available,
    ),
  );
  const gap = wide && width >= 480 ? 16 : 8;
  const ledger = width - size - gap;
  const heat =
    wide && !sizes.finger && fontScale <= 1.05
      ? heatScale(projects, ledger)
      : null;
  const titleWidth = ledger - (heat ? (heat.width + 4) * heat.columns : 0);
  const highlight =
    hover && projects.some(({ node }) => node.key === hover) ? hover : selected;
  const hit = (x: number, y: number) =>
    projects[sectorAt(x, y, size, projects.length)]?.node.key || "";
  return (
    <View
      style={{
        flexDirection: wide ? "row" : "column",
        alignItems: "center",
        gap,
      }}
    >
      <View
        style={
          ageRail
            ? { ...row, width: "100%", justifyContent: "space-around" }
            : undefined
        }
      >
        <Pressable
          accessible={false}
          focusable={false}
          onPress={({ nativeEvent }) => {
            // Native dispatches a touch. Web's PressResponder forwards the click.
            const event = nativeEvent as typeof nativeEvent & {
              offsetX?: number;
              offsetY?: number;
            };
            const locationX = event.locationX ?? event.offsetX ?? NaN;
            const locationY = event.locationY ?? event.offsetY ?? NaN;
            peek("");
            const key = hit(locationX, locationY);
            if (key) pick(key);
            else if (
              selected &&
              Math.hypot(locationX - size / 2, locationY - size / 2) <
                size * 0.11
            )
              pick("");
          }}
          onPointerMove={({ nativeEvent }) => {
            if (Platform.OS === "web" && nativeEvent.pointerType === "mouse")
              peek(hit(nativeEvent.offsetX, nativeEvent.offsetY));
          }}
          onHoverOut={() => peek("")}
          style={({ pressed }) => ({
            cursor: "pointer",
            opacity: pressed ? 0.84 : 1,
          })}
        >
          <Dial
            projects={projects}
            size={size}
            now={now}
            highlight={highlight}
            caption={paged ? "本组" : "会话"}
          />
        </Pressable>
        {ageRail && <View style={{ width: railWidth }}>{ageRail}</View>}
      </View>
      <View
        style={{
          width: wide ? undefined : "100%",
          flex: wide ? 1 : undefined,
          minWidth: 0,
          flexDirection: tiles ? "row" : "column",
          flexWrap: tiles ? "wrap" : "nowrap",
          justifyContent: "space-between",
          rowGap: 5,
        }}
      >
        {heat && <HeatHeader scale={heat} age={age} />}
        {projects.map((project, index) => {
          const active = selected === project.node.key;
          const item = (
            <ProjectLine
              key={project.node.key}
              project={project}
              index={index}
              tile={tiles}
              detailed={
                wide &&
                (projects.length <= 4 ||
                  size >= 447 ||
                  (size >= 390 && titleWidth > 275)) &&
                titleWidth >= 180 &&
                fontScale < 1.2
              }
              active={active}
              highlighted={highlight === project.node.key}
              on={() => pick(project.node.key)}
              hover={peek}
            />
          );
          if (!heat) return item;
          return (
            <View
              key={project.node.key}
              style={{ ...row, gap: 4, alignItems: "stretch" }}
            >
              <View style={{ flex: 1, minWidth: 0 }}>{item}</View>
              <HeatRow
                project={project}
                scale={heat}
                age={active ? age : ""}
                hover={peek}
                choose={pickCell}
              />
            </View>
          );
        })}
      </View>
    </View>
  );
}
