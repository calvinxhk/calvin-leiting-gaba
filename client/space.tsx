import React, { useMemo, useState } from "react";
import { View, Pressable, ScrollView, FlatList } from "react-native";
import { Hero } from "./brand";
import { Entry } from "./entry";
import { Tool } from "./icons";
import { SessionActions, actionSlot } from "./session";
import { useData } from "./data";
import { connectionNames, fleetView, hostCounts } from "./hosts";
import { hostLabel, sessionLocation, tasks, visibleRoot } from "./model";
import {
  Button,
  T,
  row,
  wrap,
  useColors,
  Panel,
  useSizes,
  keyboardFocus,
} from "./ui";
import type { Nav } from "./list";
import { City, series } from "./city";

// One host on the radar: who it is, whether it answers, and what it carries.
function HostChip({
  name,
  note,
  online,
  status,
  selected,
  on,
}: {
  name: string;
  note?: string;
  online: boolean;
  status: string;
  selected: boolean;
  on: () => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [hovered, hover] = useState(false);
  const [focused, focus] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={"只看主机 " + name + " · " + status}
      onPress={on}
      onHoverIn={() => hover(true)}
      onHoverOut={() => hover(false)}
      onFocus={() => focus(keyboardFocus())}
      onBlur={() => focus(false)}
      style={({ pressed }) => ({
        flexGrow: 1,
        flexBasis: 140,
        maxWidth: 260,
        minHeight: sizes.finger ? 52 : undefined,
        gap: 2,
        paddingVertical: 8,
        paddingHorizontal: sizes.finger ? 7 : 10,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: selected || focused ? colors.accentText : colors.border,
        backgroundColor: selected
          ? colors.selection
          : hovered
            ? colors.surface2
            : colors.surface1,
        cursor: "pointer",
        opacity: pressed ? 0.7 : online ? 1 : 0.72,
      })}
    >
      <View style={{ ...row, gap: 6 }}>
        <View
          style={{
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: online
              ? colors.lampSuccess
              : colors.foregroundMuted,
          }}
        />
        <T bold flex size={sizes.control}>
          {name}
        </T>
        {!!note && (
          <View style={{ flexShrink: 1, minWidth: 0 }}>
            <T muted size={sizes.secondary}>
              {note}
            </T>
          </View>
        )}
      </View>
      <T muted tabular size={sizes.secondary} lines={2}>
        {status}
      </T>
    </Pressable>
  );
}

export function Space({ nav }: { nav: Nav }) {
  const sizes = useSizes();
  const c = useColors(),
    { hosts, ws, agents, view, prefs } = useData();
  const [focus, select] = useState(""),
    [state, show] = useState(""),
    [width, resize] = useState(0);
  // The radar always sweeps every host. Watching one of them is a choice made
  // on this page, apart from the host the sidebar is narrowed to.
  const [watched, watch] = useState("");
  const cfg = prefs.status === "ready" ? prefs.values : null;
  const host = hosts.find((item) => item.serverId === watched);
  const root = useMemo(() => {
    if (!view || !cfg) return undefined;
    return host
      ? fleetView(hosts, ws, agents, { ...cfg, hostScope: host.serverId }).root
      : visibleRoot(view.all, cfg);
  }, [view, cfg, host, hosts, ws, agents]);
  const perHost = useMemo(
    () => (view && cfg ? hostCounts(view.all, cfg) : undefined),
    [view, cfg],
  );
  if (!view || !cfg || !root || !perHost)
    return (
      <Panel>
        <T>{prefs.status === "loading" ? "正在获取数据…" : "设置不可用"}</T>
        <Button label="重新读取" on={() => void prefs.reload()} />
      </Panel>
    );
  const { online } = view;
  const narrow = width < 750,
    limit = narrow ? 4 : 9,
    prods = root.children;
  const current = prods.find((p) => p.key === focus);
  const creator = current && cfg.projectCreators[current.key];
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
  // Paseo exposes last activity, not the time a permission was requested.
  const [waiting] = tasks(root)
    .filter((task) => task.need)
    .sort((left, right) => left.time - right.time);
  const hero = (
    <Hero
      narrow={width < 860}
      fleet={{
        online: host ? +(host.status === "online") : online,
        scoped: !!host,
        total: root.total,
        need: root.need,
        running: root.counts.running,
        finished: root.counts.finished,
      }}
      hostsOnline={online}
      hostsTotal={hosts.length}
      picked={state}
      pick={(name) => {
        // Gauge totals cover every project on the selected host.
        if (name) select("");
        show(name);
      }}
      next={waiting?.a ? () => nav.agent(waiting.a!) : undefined}
      gauges={[
        { name: "待处理", label: "等你拍板", count: root.need, loud: true },
        { name: "执行中", label: "在干活", count: root.counts.running },
        { name: "本轮结束", label: "收工", count: root.counts.finished },
        {
          name: "空闲 / 关闭",
          label: "待命",
          count: root.counts.idle + root.counts.closed,
        },
      ]}
    />
  );
  const fleet = hosts.length > 1 && (
    <View style={{ ...wrap, gap: narrow ? 6 : 8 }}>
      <HostChip
        name="全部主机"
        online={online > 0}
        status={online + "/" + hosts.length + " 台在线"}
        selected={!host}
        on={() => {
          select("");
          watch("");
        }}
      />
      {hosts.map((item) => {
        const count = perHost.get(item.serverId);
        const live = item.status === "online";
        return (
          <HostChip
            key={item.serverId}
            name={item.label}
            note={item.note}
            online={live}
            status={
              !live
                ? connectionNames[item.status]
                : count
                  ? (count.need ? count.need + "等你 · " : "") +
                    (count.running ? count.running + "在干 · " : "") +
                    "共" +
                    count.sessions
                  : "没有会话"
            }
            selected={host?.serverId === item.serverId}
            on={() => {
              select("");
              watch(host?.serverId === item.serverId ? "" : item.serverId);
            }}
          />
        );
      })}
    </View>
  );
  // Keep the filtered sessions within reach on a phone.
  const map = (
    <View style={{ gap: narrow ? 10 : 14 }}>
      {hero}
      {fleet}
      {!(narrow && state) && (
        <>
          <T muted size={sizes.control} lines={2}>
            {host ? host.label : "全部主机"} · {prods.length} 个项目 ·{" "}
            {root.total} 个会话
          </T>
          {prods.length ? (
            <>
              <City
                products={visible}
                height={
                  narrow
                    ? 340
                    : Math.min(560, Math.max(380, (width - 385) * 0.74))
                }
                focus={current?.key || ""}
                select={(key) => select(focus === key ? "" : key)}
              />
              <T size={sizes.secondary} muted lines={3}>
                左右拖动旋转 ·
                每座平台代表一个项目，柱高按本页会话数等比显示。点选平台查看会话。
              </T>
              <View style={wrap}>
                <Button
                  small
                  label="全部项目"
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
              <T lines={3}>
                {host && host.status !== "online"
                  ? "这台主机不在线，连上之后它的项目会回到雷达上。"
                  : !online
                    ? "断电了，主机都不在线。"
                    : "雷达上空空如也。项目被隐藏时，可在侧栏「视图设置 → 项目显隐」里恢复。"}
              </T>
            </Panel>
          )}
        </>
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
                {current ? current.name : host ? host.label : "全部主机"} ·{" "}
                {list.length}
              </T>
              {!!state && (
                <Tool
                  icon="close"
                  caption={state}
                  label={"清除状态 " + state}
                  on={() => show("")}
                />
              )}
            </View>
            {creator && (
              <T muted size={sizes.control} lines={2}>
                创建者 · {creator}
              </T>
            )}
            {current && (
              <View style={wrap}>
                {series(current, c).map((s) => (
                  <T key={s.name} size={sizes.secondary} color={s.color}>
                    {s.name} {s.count}
                  </T>
                ))}
              </View>
            )}
            <T muted size={sizes.secondary} lines={3}>
              等你拍板含待授权和异常。收工只说明这一轮结束，不代表任务已交付。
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
          const host = hostLabel(hosts, a.ref.hostId);
          const location = sessionLocation(item, cfg);
          return (
            <View
              style={{
                paddingHorizontal: 4,
                borderRadius: sizes.radius,
                backgroundColor: c.surface1,
                marginBottom: 4,
              }}
            >
              <SessionActions
                agent={a}
                name={item.name}
                location={location}
                host={host}
                openWorkspace={() => nav.folder({ ref: a.workspace })}
              >
                {(covered) => (
                  <Entry
                    n={item}
                    overview
                    slot={actionSlot(sizes)}
                    covered={covered}
                    action={() => nav.agent(a)}
                    shown={cfg.rowFields[item.key] ?? cfg.fields.agent}
                    host={!current ? location.group + " · " + host : host}
                  />
                )}
              </SessionActions>
            </View>
          );
        }}
      />
    </View>
  );
}
