import React, { useMemo, useState } from "react";
import { View, Pressable, ScrollView, FlatList } from "react-native";
import { useData } from "./data";
import { build, blank, classify, tasks, type NodeRow } from "./model";
import { Button, T, StateTag, row, wrap, useColors, Panel } from "./ui";
import type { Nav } from "./list";
import { City, series } from "./city";
export function Space({ nav, directory }: { nav: Nav; directory: () => void }) {
  const c = useColors(),
    { hosts, ws, agents, prefs } = useData();
  const [focus, select] = useState(""),
    [state, show] = useState(""),
    [width, resize] = useState(0);
  const cfg = prefs.status === "ready" ? prefs.values : null;
  const root = useMemo(
    () => (cfg ? build(hosts, ws, agents, cfg, blank) : null),
    [hosts, ws, agents, cfg],
  );
  if (!root)
    return (
      <Panel>
        <T>{prefs.status === "loading" ? "正在获取数据…" : "设置不可用"}</T>
        <Button label="重新读取" on={() => void prefs.reload()} />
      </Panel>
    );
  const narrow = width < 750,
    limit = narrow ? 4 : 9,
    prods = root.children;
  const current = prods.find((p) => p.key === focus);
  const page = Math.floor(
    Math.max(
      0,
      prods.findIndex((p) => p === current),
    ) / limit,
  );
  const visible = prods.slice(page * limit, (page + 1) * limit);
  const scope = current || root;
  const list = tasks(scope)
    .filter(
      (t) => !state || series(t, c).some((s) => s.name === state && s.count),
    )
    .sort((a, b) => b.need - a.need || b.time - a.time);
  const online = hosts.filter((h) => h.status === "online").length;
  const labels = new Map(
    hosts.map((h) => [
      h.serverId,
      h.label +
        (hosts.some((o) => o.serverId !== h.serverId && o.label === h.label)
          ? " · " + h.serverId.slice(-6)
          : ""),
    ]),
  );
  const folders = new Map(ws.map((w) => [w.ref.key, w.title || w.name]));
  const summary = (n: NodeRow) => (
    <View style={{ ...wrap, gap: 8 }}>
      {series(n, c).map((s) => (
        <Pressable
          key={s.name}
          accessibilityRole="button"
          accessibilityLabel={"过滤" + s.name}
          onPress={() => show(state === s.name ? "" : s.name)}
          style={{
            flexGrow: 1,
            flexBasis: narrow ? "42%" : 95,
            gap: 4,
            borderRadius: 12,
            padding: 12,
            backgroundColor: c.surface1,
            borderWidth: 1,
            borderColor: state === s.name ? s.color : c.border,
          }}
        >
          <T size={12} color={s.color}>
            ● {s.name}
          </T>
          <T bold size={24}>
            {s.count}
          </T>
        </Pressable>
      ))}
    </View>
  );
  const map = (
    <View style={{ gap: 10 }}>
      <View style={row}>
        <T bold size={22} flex>
          空间概览
        </T>
        <Button small label="产品目录  ↗" on={directory} />
      </View>
      <T muted size={12} lines={3}>
        {online}/{hosts.length} 主机在线 · {prods.length} 产品 · {root.total}{" "}
        会话{online < hosts.length ? " · 未连接主机不计入" : ""}
      </T>
      {summary(root)}
      {prods.length ? (
        <>
          <City
            products={visible}
            height={
              narrow ? 340 : Math.min(560, Math.max(380, (width - 385) * 0.74))
            }
            focus={current?.key || ""}
            select={(key) => select(focus === key ? "" : key)}
          />
          <T size={11} muted lines={3}>
            左右拖动旋转 ·
            每座平台代表一个产品，柱高按本页会话数等比显示。点选平台查看会话。
          </T>
          <View style={wrap}>
            <Button
              small
              label="全部产品"
              selected={!current}
              on={() => select("")}
            />
            {visible.map((p) => (
              <Button
                small
                key={p.key}
                label={p.name + " · " + p.total}
                selected={p === current}
                on={() => select(p.key)}
              />
            ))}
          </View>
          {prods.length > limit && (
            <View style={row}>
              <Button
                small
                disabled={!page}
                label="上一组"
                on={() => select(prods[(page - 1) * limit].key)}
              />
              <T muted>
                {page + 1} / {Math.ceil(prods.length / limit)}
              </T>
              <Button
                small
                disabled={(page + 1) * limit >= prods.length}
                label="下一组"
                on={() => select(prods[(page + 1) * limit].key)}
              />
            </View>
          )}
        </>
      ) : (
        <Panel>
          <T>暂无在线产品</T>
        </Panel>
      )}
    </View>
  );
  return (
    <View
      onLayout={(e) => resize(e.nativeEvent.layout.width)}
      style={{
        flex: 1,
        flexDirection: narrow ? "column" : "row",
        padding: narrow ? 12 : 20,
        gap: 18,
        backgroundColor: c.surface0,
      }}
    >
      {!narrow && <ScrollView style={{ flex: 1 }}>{map}</ScrollView>}
      <FlatList
        style={narrow ? { flex: 1 } : { width: 300, flexGrow: 0 }}
        data={list}
        keyExtractor={(n) => n.key}
        ListHeaderComponent={
          <View style={{ gap: 12, paddingBottom: 12 }}>
            {narrow && map}
            <View style={row}>
              <T bold size={17} flex>
                {scope.name} · {list.length}
              </T>
              {!!state && (
                <Button small label={state + " ×"} on={() => show("")} />
              )}
            </View>
            {current && (
              <View style={wrap}>
                {series(current, c).map((s) => (
                  <T key={s.name} size={11} color={s.color}>
                    {s.name} {s.count}
                  </T>
                ))}
              </View>
            )}
            <T muted size={11} lines={3}>
              待处理含授权和异常。本轮结束仅代表会话状态，未判定任务交付。
            </T>
          </View>
        }
        ListEmptyComponent={
          <Panel>
            <T>当前范围内没有会话</T>
          </Panel>
        }
        renderItem={({ item }) => {
          const a = item.a!;
          return (
            <Pressable
              onPress={() => nav.agent(a)}
              accessibilityRole="button"
              accessibilityLabel={"打开会话 " + item.name}
              style={({ pressed }) => ({
                padding: 12,
                borderRadius: 12,
                gap: 5,
                backgroundColor: pressed ? c.surface2 : c.surface1,
                marginBottom: 7,
              })}
            >
              <View style={row}>
                <StateTag state={classify(a)} />
                <T muted size={11} flex>
                  {a.provider}
                </T>
                <T muted>↗</T>
              </View>
              <T bold size={14} lines={2}>
                {item.name}
              </T>
              <T muted size={11}>
                {labels.get(a.ref.hostId)} ·{" "}
                {folders.get(a.workspace.key) || a.cwd}
              </T>
            </Pressable>
          );
        }}
      />
    </View>
  );
}
