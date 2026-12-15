import React, { useMemo, useState } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { Icon as Graphic } from "@getpaseo/plugin/client/ui";
import { RadarName } from "./radar-name";
import { sourceRows, type RadarProject, type Source } from "./radar-data";
import { linkArt, linkLayout, type Port } from "./radar-links";
import { tooltip } from "./icons";
import { keyboardFocus, row, T, useSizes, wrap, useInk } from "./ui";

function Endpoint({
  side,
  port,
  color,
  name,
  count,
  active,
  label,
  on,
  hover,
}: {
  side: "left" | "right";
  port: Port;
  color: string;
  name: string;
  count: number;
  active: boolean;
  label: string;
  on?: () => void;
  hover: (over: boolean) => void;
}) {
  const ink = useInk();
  const [focused, focus] = useState(false);
  const sizes = useSizes();
  return (
    <Pressable
      ref={tooltip(label)}
      disabled={!on}
      accessibilityRole={on ? "button" : "text"}
      accessibilityLabel={label}
      accessibilityState={{ selected: active, disabled: !on }}
      onHoverIn={() => hover(true)}
      onHoverOut={() => hover(false)}
      onFocus={() => {
        focus(keyboardFocus());
        hover(keyboardFocus());
      }}
      onBlur={() => {
        focus(false);
        hover(false);
      }}
      onPress={on}
      style={({ pressed }) => ({
        position: "absolute",
        top: port.top,
        height: port.height,
        left: 0,
        right: 0,
        justifyContent: "center",
        cursor: on ? "pointer" : "auto",
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View
        style={{
          paddingHorizontal: 6,
          paddingVertical: 3,
          alignItems: side === "left" ? "flex-end" : "flex-start",
          borderRadius: 8,
          borderWidth: 1,
          borderColor: focused ? ink.trace : "transparent",
          backgroundColor: active ? ink.edge : undefined,
        }}
      >
        <RadarName
          name={name}
          size={sizes.finger ? 13 : 12}
          end={side === "left"}
        />
        <T size={sizes.finger ? 14 : 13} color={color} bold tabular>
          {count}
        </T>
      </View>
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          [side === "left" ? "right" : "left"]: 0,
          top: port.start - port.top,
          width: 4,
          borderRadius: 3,
          height: port.thickness ? Math.max(1, port.thickness) : 0,
          backgroundColor: color,
        }}
      />
    </Pressable>
  );
}

export function Flow({
  projects,
  width,
  source,
  change,
  selected,
  choose,
  names,
  host,
  provider,
  pickSource,
  beside,
  overProject,
  highlight,
}: {
  projects: RadarProject[];
  width: number;
  source: Source;
  change: (source: Source) => void;
  selected: string;
  choose: (key: string) => void;
  names: ReadonlyMap<string, string>;
  host: string;
  provider: string;
  pickSource: (source: Source, key: string) => void;
  beside: boolean;
  overProject: string;
  highlight: (key: string) => void;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const { height, fontScale } = useWindowDimensions();
  const [overSource, trace] = useState("");
  const rows = useMemo(
    () => sourceRows(projects, source, names),
    [projects, source, names],
  );
  const label = Math.min(
    160,
    Math.floor(width * (width < 390 ? 0.287 : beside ? 0.264 : 0.225)),
  );
  const span = width - 2 * label;
  const minRow = Math.ceil((sizes.finger ? 52 : 48) * Math.max(1, fontScale));
  const minimumHeight = beside
    ? Math.min(554, Math.max(398, Math.round(height * 0.4)))
    : 218;
  const layout = useMemo(
    () =>
      linkLayout(
        rows,
        projects.map(({ node }) => node.total),
        minRow,
        minimumHeight,
      ),
    [rows, projects, minRow, minimumHeight],
  );
  const byHost = source === "主机";
  const hoverSource = rows.findIndex(
    (item) => overSource === source + ":" + item.id,
  );
  const projectIndex = projects.findIndex(
    ({ node }) => node.key === (overProject || selected),
  );
  const selectionIndex = projects.findIndex(
    ({ node }) => node.key === selected,
  );
  const picked = byHost ? host : provider;
  const art = useMemo(
    () => ({
      svg: linkArt(layout, span, hoverSource, projectIndex, ink.threads),
    }),
    [layout, span, hoverSource, projectIndex, ink],
  );
  const shared = projects.filter(
    ({ echoes }) =>
      new Set(echoes.map((echo) => (byHost ? echo.hostId : echo.provider)))
        .size > 1,
  ).length;
  return (
    <View
      style={{
        gap: 10,
        flexGrow: beside ? 1 : undefined,
        justifyContent: "space-between",
      }}
    >
      <View style={{ ...wrap, justifyContent: "space-between" }}>
        <View style={{ ...row, gap: 3 }}>
          {(["主机", "提供方"] as const).map((name) => (
            <Mode
              key={name}
              name={name}
              active={name === source}
              on={() => change(name)}
            />
          ))}
        </View>
        <T bold color={ink.soft} size={sizes.control}>
          {beside ? "项目连线" : "项目"} · {projects.length}
        </T>
      </View>
      {layout.total ? (
        <View style={{ ...row, gap: 0, height: layout.height }}>
          <View style={{ width: label, height: layout.height }}>
            {rows.map((item, index) => {
              const count =
                projectIndex < 0 ? item.total : item.parts[projectIndex];
              return (
                <Endpoint
                  key={item.id}
                  side="left"
                  port={layout.left[index]}
                  color={ink.threads[index]}
                  name={item.name}
                  count={count}
                  active={
                    hoverSource === index || (!!picked && picked === item.id)
                  }
                  label={
                    item.combined
                      ? item.name + " · " + count + " 会话"
                      : "筛选" +
                        source +
                        " " +
                        item.name +
                        " · " +
                        count +
                        " 会话"
                  }
                  on={
                    item.combined ||
                    (selectionIndex >= 0 &&
                      !item.parts[selectionIndex] &&
                      picked !== item.id)
                      ? undefined
                      : () => pickSource(source, item.id)
                  }
                  hover={(over) => trace(over ? source + ":" + item.id : "")}
                />
              );
            })}
          </View>
          <View
            pointerEvents="none"
            style={{ width: span, height: layout.height, overflow: "hidden" }}
          >
            <View style={{ position: "absolute", top: 0, left: 0 }}>
              <Graphic
                icon={art}
                size={Math.max(layout.height, span)}
                color={ink.trace}
              />
            </View>
          </View>
          <View style={{ width: label, height: layout.height }}>
            {projects.map(({ node }, index) => {
              const count = rows[hoverSource]?.parts[index] ?? node.total;
              return (
                <Endpoint
                  key={node.key}
                  side="right"
                  port={layout.right[index]}
                  color={ink.accent}
                  name={node.name}
                  count={count}
                  active={index === projectIndex}
                  label={"筛选项目 " + node.name + " · " + count + " 会话"}
                  on={() => choose(node.key)}
                  hover={(over) => highlight(over ? node.key : "")}
                />
              );
            })}
          </View>
        </View>
      ) : (
        <View style={{ paddingVertical: 36 }}>
          <T color={ink.soft} lines={3}>
            当前范围没有会话，清除筛选后可查看连线。
          </T>
        </View>
      )}
      <T color={ink.soft} size={sizes.secondary} lines={3}>
        {shared ? "本组 " + shared + " 个项目跨" + source + " · " : ""}
        线越宽，会话越多。点两侧名称筛选。
      </T>
    </View>
  );
}

function Mode({
  active,
  name,
  on,
}: {
  active: boolean;
  name: Source;
  on: () => void;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const [lit, light] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={"按" + name + "连线"}
      onPress={on}
      onHoverIn={() => light(true)}
      onHoverOut={() => light(false)}
      onFocus={() => light(keyboardFocus())}
      onBlur={() => light(false)}
      style={({ pressed }) => ({
        minHeight: sizes.hit,
        paddingHorizontal: 10,
        justifyContent: "center",
        cursor: "pointer",
        borderRadius: 8,
        backgroundColor:
          lit || pressed ? ink.edge : active ? ink.modeOn : ink.panel,
      })}
    >
      <T
        color={active ? ink.trace : ink.soft}
        bold={active}
        size={sizes.control}
      >
        {name}
      </T>
    </Pressable>
  );
}
