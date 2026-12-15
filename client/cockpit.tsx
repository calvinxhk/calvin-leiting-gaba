import React, { useMemo, useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useUsage } from "./data";
import type { Nav } from "./list";
import { sessionLocation, type Config } from "./model";
import { elapsed } from "./time";
import type { RadarData } from "./radar-data";
import { groups, recommendations } from "./tower-data";
import {
  AddTask,
  Card,
  Heading,
  Paginator,
  usePage,
  type Go,
} from "./tower-ui";
import type { TaskBoard } from "./use-board";
import {
  Button,
  T,
  row,
  wrap,
  useColors,
  useInk,
  useSizes,
  keyboardFocus,
} from "./ui";

export function Cockpit({
  data,
  store,
  go,
  nav,
  names,
  cfg,
  children,
}: {
  data: RadarData;
  store: TaskBoard;
  go: Go;
  nav: Nav;
  names: ReadonlyMap<string, string>;
  cfg: Config;
  children: ReactNode;
}) {
  const usage = useUsage();
  const list = useMemo(
    () => recommendations(data.sessions, usage, data.now),
    [data, usage],
  );
  const [category, pick] = useState("");
  const [focused, focus] = useState("");
  const [hover, over] = useState("");
  const colors = useColors(),
    ink = useInk(),
    sizes = useSizes();
  const accents = [colors.statusWarning, ink.trace, ink.tones["本轮结束"]];
  const filtered = category
    ? list.filter((item) => item.group === category)
    : list;
  const pages = usePage(filtered.length, 4);
  const current = store.board.items.find(
    (item) => !item.done && item.id === store.board.active,
  );
  return (
    <>
      {current && (
        <Card accent={ink.trace}>
          <View style={{ ...row, gap: 8 }}>
            <View style={{ flex: 1, gap: 3 }}>
              <T size={sizes.control} color={ink.trace} bold>
                当前任务
              </T>
              <T lines={3} bold>
                {current.title}
              </T>
            </View>
            <Button small label="查看任务" on={() => go("tasks", current.id)} />
          </View>
        </Card>
      )}
      <Card>
        <Heading
          name="驾驶舱"
          note="每个会话只推荐一步，优先处理异常和等待中的请求。"
        >
          <Button
            small
            label={
              "待办 " + store.board.items.filter((item) => !item.done).length
            }
            on={() => go("tasks")}
          />
        </Heading>
        <View style={{ ...row, gap: 8 }}>
          {groups.map((group, index) => {
            const count = list.filter((item) => item.group === group).length;
            const selected = category === group;
            const color = accents[index];
            return (
              <Pressable
                key={group}
                accessibilityRole="button"
                accessibilityLabel={group + " " + count}
                accessibilityState={{ selected }}
                aria-selected={selected}
                onHoverIn={() => over(group)}
                onHoverOut={() => over("")}
                onFocus={() => keyboardFocus() && focus(group)}
                onBlur={() => focus("")}
                onPress={() => {
                  pick(selected ? "" : group);
                  pages.select(0);
                }}
                style={({ pressed }) => ({
                  flex: 1,
                  backgroundColor: selected
                    ? ink.chosen
                    : hover === group
                      ? ink.hover
                      : ink.panel,
                  minHeight: sizes.hit,
                  paddingVertical: 8,
                  gap: 2,
                  alignItems: "center",
                  borderWidth: 1,
                  borderRadius: 10,
                  borderColor:
                    focused === group
                      ? ink.paper
                      : selected
                        ? color
                        : "transparent",
                  cursor: "pointer",
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <T tabular bold color={color} size={22}>
                  {count}
                </T>
                <T color={ink.paper} size={sizes.control}>
                  {group}
                </T>
              </Pressable>
            );
          })}
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          {filtered
            .slice(pages.offset, pages.offset + 4)
            .map(({ row: item, group, reason, action }) => {
              const agent = item.a!;
              const place = sessionLocation(item, cfg);
              const color = item.counts.error
                ? colors.statusDanger
                : accents[groups.indexOf(group)];
              return (
                <Card key={item.key} tile inset accent={color}>
                  <View style={row}>
                    <T bold color={color} size={sizes.control}>
                      {reason}
                    </T>
                    <T flex muted lines={2} size={sizes.secondary}>
                      {place.group} ·{" "}
                      {names.get(agent.ref.hostId) ?? agent.ref.hostId}
                    </T>
                    <T muted size={sizes.secondary}>
                      {elapsed(agent.lastActivityAt, data.now)}
                    </T>
                  </View>
                  <View style={{ gap: 3, flexGrow: 1 }}>
                    <T bold lines={2}>
                      {item.name}
                    </T>
                    <T muted size={sizes.control} lines={3}>
                      {action}
                    </T>
                  </View>
                  <View style={{ ...wrap, gap: 8 }}>
                    <Button
                      small
                      label="打开会话"
                      help={"打开会话 · 驾驶舱 " + item.name}
                      on={() => nav.agent(agent)}
                    />
                    <AddTask
                      store={store}
                      source={{ kind: "session", key: item.key }}
                      title={item.name}
                      go={go}
                    />
                  </View>
                </Card>
              );
            })}
        </View>
        {!filtered.length && (
          <T muted lines={3}>
            {category
              ? "当前范围没有这类建议。"
              : "当前没有需要介入的会话。可以切换主机或查看任务。"}
          </T>
        )}
        <Paginator {...pages} />
      </Card>
      {children}
    </>
  );
}
