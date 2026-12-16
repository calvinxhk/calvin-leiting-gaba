import React, { useMemo, useState } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { Icon as Graphic } from "@getpaseo/plugin/client/ui";
import { keyboardFocus, row, T, useInk, useSizes, wrap, Button } from "./ui";
import { Card, Heading, Paginator, usePage } from "./tower-ui";
import { constellation, starArt, starColor, starsPerPage } from "./star-map";
import type { RadarData } from "./radar-data";

export function StarChart({
  data,
  choose,
  names,
  jump,
}: {
  data: RadarData;
  choose: (key: string) => void;
  names: ReadonlyMap<string, string>;
  jump?: () => void;
}) {
  const ink = useInk(),
    sizes = useSizes();
  const { fontScale } = useWindowDimensions();
  const [width, measure] = useState(0);
  const [hover, over] = useState("");
  const [focus, point] = useState("");
  const pages = usePage(data.projects.length, starsPerPage);
  const selected = data.selected?.key ?? "";
  const index = data.projects.findIndex((p) => p.node.key === selected);
  const page = index >= 0 ? Math.floor(index / starsPerPage) : pages.page;
  const field = useMemo(
    () =>
      constellation(
        data.projects.slice(page * starsPerPage, (page + 1) * starsPerPage),
      ),
    [data.projects, page],
  );
  const { stars, links } = field;
  const active = focus || hover || selected;
  const graphic = useMemo(
    () => ({ svg: starArt(field, active, ink) }),
    [field, active, ink],
  );
  const beside = width >= 600 * Math.max(fontScale, 1);
  const size = Math.floor(Math.min(500, beside ? width * 0.54 : width));
  const current = stars.findIndex((s) => s.project.node.key === selected);
  const target = stars[current];
  function pick(key: string) {
    pages.select(page);
    choose(key === selected ? "" : key);
  }
  const handlers = (key: string) => ({
    accessibilityRole: "button" as const,
    accessibilityState: { selected: key === selected },
    onHoverIn: () => over(key),
    onHoverOut: () => over(""),
    onFocus: () => keyboardFocus() && point(key),
    onBlur: () => point(""),
    onPress: () => pick(key),
  });
  const detail = !!target && (
    <Card inset>
      <Heading
        name={target.project.node.name}
        note={
          target.hosts.size
            ? [...target.hosts].map((id) => names.get(id) ?? id).join(" · ")
            : "这个项目在当前范围内没有会话。"
        }
      >
        {jump && !!data.sessions.length && (
          <Button
            small
            label={"查看 " + data.sessions.length + " 个会话"}
            on={jump}
          />
        )}
      </Heading>
      <View style={{ ...wrap, gap: 8 }}>
        {links
          .filter((link) => link.a === current || link.b === current)
          .map(({ a, b, hosts }) => {
            const peer = stars[a === current ? b : a].project.node;
            return (
              <Button
                key={peer.key}
                small
                label={peer.name + " · 共用 " + hosts.length + " 台"}
                help={"查看相连项目 " + peer.name}
                on={() => pick(peer.key)}
              />
            );
          })}
        <Button small label="显示全部项目" on={() => pick(selected)} />
      </View>
    </Card>
  );
  return (
    <Card>
      <Heading
        name="项目星图"
        note="星越大，会话越多。连线表示共用主机，点星筛选，再点取消。"
      >
        <T size={sizes.control} color={ink.trace} tabular>
          {stars.length} 个项目 · {links.length} 条连线
        </T>
      </Heading>
      {!stars.length && (
        <T muted lines={3}>
          当前范围内没有可绘制的项目，试试其他筛选条件。
        </T>
      )}
      <View
        onLayout={(event) => measure(event.nativeEvent.layout.width)}
        style={{
          flexDirection: beside ? "row" : "column",
          alignItems: "center",
          gap: 12,
        }}
      >
        {!!size && !!stars.length && (
          <View style={{ width: size, height: size }}>
            <Graphic icon={graphic} size={size} color={ink.trace} />
            {stars.map(({ x, y, project: { node }, status }) => {
              const w = Math.max(sizes.hit, Math.floor(size * 0.265));
              const h = Math.max(sizes.hit, Math.floor(size * 0.19));
              return (
                <Pressable
                  key={node.key}
                  {...handlers(node.key)}
                  accessibilityLabel={
                    "星图项目 " +
                    node.name +
                    " · " +
                    node.total +
                    " 个会话 · " +
                    status
                  }
                  style={({ pressed }) => ({
                    position: "absolute",
                    width: w,
                    height: h,
                    left: Math.round((x * size) / 400 - w / 2),
                    top: Math.round((y * size) / 400 - h * 0.32),
                    alignItems: "center",
                    justifyContent: "flex-end",
                    cursor: "pointer",
                    borderWidth: 1,
                    borderRadius: sizes.radius,
                    borderColor: focus === node.key ? ink.trace : "transparent",
                    opacity: pressed ? 0.7 : 1,
                  })}
                >
                  <View
                    style={{
                      maxWidth: "100%",
                      backgroundColor:
                        active === node.key ? ink.chosen : ink.background,
                      borderRadius: 6,
                      paddingHorizontal: 3,
                    }}
                  >
                    <T
                      bold={active === node.key}
                      color={active === node.key ? ink.trace : ink.paper}
                      size={sizes.secondary}
                    >
                      {node.name}
                    </T>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
        {!beside && !!detail && <View style={{ width: "100%" }}>{detail}</View>}
        {!!stars.length && (
          <View
            style={
              beside
                ? { flex: 1, gap: 6, minWidth: 0 }
                : { width: "100%", gap: 6 }
            }
          >
            {stars.map(({ project: { node, hostCount, latest }, status }) => {
              const color = starColor(status, ink);
              return (
                <Pressable
                  key={node.key}
                  {...handlers(node.key)}
                  accessibilityLabel={"筛选项目 " + node.name}
                  style={({ pressed }) => ({
                    gap: 4,
                    minHeight: sizes.hit,
                    justifyContent: "center",
                    cursor: "pointer",
                    backgroundColor:
                      node.key === active ? ink.chosen : ink.panel,
                    paddingVertical: 8,
                    paddingHorizontal: 10,
                    borderRadius: sizes.radius,
                    borderWidth: 1,
                    borderColor:
                      node.key === focus
                        ? ink.paper
                        : node.key === selected
                          ? color
                          : "transparent",
                    opacity: pressed ? 0.7 : 1,
                  })}
                >
                  <View style={row}>
                    <View
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 4,
                        backgroundColor: color,
                      }}
                    />
                    <T flex bold lines={2}>
                      {node.name}
                    </T>
                    <T tabular color={color} size={sizes.control}>
                      {node.counts.error
                        ? node.counts.error + " 异常"
                        : node.need
                          ? node.need + " " + status
                          : status}
                    </T>
                  </View>
                  <T muted size={sizes.secondary}>
                    {node.total} 会话 · {hostCount} 主机
                    {latest ? " · " + latest : ""}
                  </T>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
      {beside && detail}
      <Paginator
        page={page}
        count={pages.count}
        select={(next) => {
          over("");
          point("");
          pages.select(next);
          choose("");
        }}
      />
    </Card>
  );
}
