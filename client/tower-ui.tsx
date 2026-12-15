import React, { useState, type ReactNode } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { openExternalUrl } from "@getpaseo/plugin/client";
import { Icon } from "./icons";
import {
  Button,
  T,
  keyboardFocus,
  row,
  useColors,
  useInk,
  useSizes,
  wrap,
} from "./ui";
import { sourceKey, type TaskSource } from "./tower-data";
import { issueUrl, type IssueRef } from "./issues";
import type { TaskBoard } from "./use-board";

const tabs = [
  ["overview", "总览", "overview"],
  ["cockpit", "驾驶舱", "cockpit"],
  ["tasks", "任务", "checked"],
  ["issues", "Issue", "issues"],
  ["stars", "星图", "stars"],
] as const;
export type Page = (typeof tabs)[number][0];
export type Go = (page: Page, task?: string) => void;

export function TowerTabs({
  page,
  go,
  count,
}: {
  page: Page;
  go: Go;
  count: number;
}) {
  const sizes = useSizes();
  const colors = useColors();
  const ink = useInk();
  const [width, measure] = useState(0);
  const [hover, over] = useState("");
  const [focus, point] = useState("");
  const { fontScale } = useWindowDimensions();
  const icons = width > 470 * fontScale;
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel="塔台视图"
      onLayout={(event) => measure(event.nativeEvent.layout.width)}
      style={{
        ...row,
        gap: 0,
        borderBottomWidth: 1,
        borderBottomColor: ink.edge,
      }}
    >
      {tabs.map(([id, name, icon]) => {
        const selected = page === id;
        const color = selected
          ? ink.trace
          : hover === id
            ? ink.paper
            : ink.soft;
        return (
          <Pressable
            key={id}
            accessibilityRole="tab"
            accessibilityLabel={name}
            accessibilityState={{ selected }}
            aria-selected={selected}
            onPress={() => go(id)}
            onHoverIn={() => over(id)}
            onHoverOut={() => over("")}
            onFocus={() => keyboardFocus() && point(id)}
            onBlur={() => point("")}
            style={({ pressed }) => ({
              ...row,
              flex: name.length === 3 && !icons ? 1.23 : 1,
              justifyContent: "center",
              minHeight: sizes.finger ? sizes.hit : 38,
              gap: 6,
              borderWidth: 1,
              borderColor: focus === id ? color : "transparent",
              borderTopLeftRadius: sizes.radius,
              borderTopRightRadius: sizes.radius,
              backgroundColor:
                pressed || hover === id ? colors.selection : undefined,
              cursor: "pointer",
            })}
          >
            {icons && <Icon name={icon} color={color} role="symbol" />}
            <T bold={selected} size={sizes.title} color={color}>
              {name}
            </T>
            {id === "tasks" &&
              !!count &&
              (icons || width > 350 * fontScale) && (
                <T tabular size={sizes.secondary} color={color}>
                  {count > 99 ? "99+" : count}
                </T>
              )}
            {selected && (
              <View
                style={{
                  position: "absolute",
                  left: 6,
                  right: 6,
                  bottom: -1,
                  height: 2,
                  borderRadius: 1,
                  backgroundColor: color,
                }}
              />
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

export function Card({
  children,
  inset,
  accent,
  tile,
}: {
  children: ReactNode;
  inset?: boolean;
  accent?: string;
  tile?: boolean;
}) {
  const ink = useInk();
  return (
    <View
      style={{
        gap: 10,
        padding: inset ? 10 : 14,
        backgroundColor: inset ? ink.panel : ink.background,
        borderWidth: 1,
        borderColor: ink.edge,
        borderRadius: inset ? 12 : 16,
        ...(tile && {
          flexBasis: 286,
          flexGrow: 1,
          flexShrink: 1,
          minWidth: 0,
        }),
        ...(accent && { borderLeftColor: accent, borderLeftWidth: 3 }),
      }}
    >
      {children}
    </View>
  );
}

export function Heading({
  name,
  note,
  children,
}: {
  name: string;
  note?: string;
  children?: ReactNode;
}) {
  const sizes = useSizes();
  return (
    <View style={{ gap: 4 }}>
      <View style={wrap}>
        <View style={{ flexGrow: 1, flexShrink: 1, minWidth: 104 }}>
          <T bold size={17} lines={2}>
            {name}
          </T>
        </View>
        {children}
      </View>
      {!!note && (
        <T muted size={sizes.control} lines={4}>
          {note}
        </T>
      )}
    </View>
  );
}

export function Paginator({
  page,
  count,
  select,
}: {
  page: number;
  count: number;
  select: (index: number) => void;
}) {
  const sizes = useSizes();
  if (count < 2) return null;
  return (
    <View style={{ ...row, justifyContent: "space-between" }}>
      <Button
        small
        label="上一页"
        disabled={!page}
        on={() => select(page - 1)}
      />
      <T muted tabular size={sizes.control}>
        {page + 1} / {count}
      </T>
      <Button
        small
        label="下一页"
        disabled={page >= count - 1}
        on={() => select(page + 1)}
      />
    </View>
  );
}

export function usePage(total: number, size: number) {
  const [index, select] = useState(0);
  const count = Math.ceil(total / size);
  const page = Math.max(0, Math.min(index, count - 1));
  return { offset: page * size, select, page, count };
}

export function AddTask({
  store,
  title,
  source,
  go,
}: {
  store: TaskBoard;
  title: string;
  source: TaskSource;
  go: Go;
}) {
  const existing = store.sources.get(sourceKey(source));
  return (
    <Button
      small
      label={
        existing
          ? existing.done
            ? "已完成 · 查看"
            : "已加入 · 查看"
          : "加入任务"
      }
      help={(existing ? "查看任务 " : "加入任务 ") + title}
      disabled={store.busy}
      on={() =>
        existing ? go("tasks", existing.id) : void store.add(title, source)
      }
    />
  );
}

export function OpenIssue({ issue }: { issue: IssueRef }) {
  const [failed, error] = useState(false);
  const url = issueUrl(issue);
  const ink = useInk();
  if (!url) return null;
  return (
    <View style={{ maxWidth: "100%", gap: 4 }}>
      <Button
        small
        label={"打开 #" + issue.number}
        help={"打开 Issue " + issue.repo + "#" + issue.number}
        on={() => {
          error(false);
          void openExternalUrl(url).catch(() => error(true));
        }}
      />
      {failed && (
        <T selectable lines={4} color={ink.fuel.danger}>
          无法打开，请复制链接 {url}
        </T>
      )}
    </View>
  );
}
