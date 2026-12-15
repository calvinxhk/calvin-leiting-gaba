import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, ScrollView, FlatList } from "react-native";
import { RadarBoard } from "./radar-board";
import { radarData, allFilters, type RadarFilter } from "./radar-data";
import { Hero } from "./brand";
import { Entry } from "./entry";
import { Tool } from "./icons";
import { SessionActions, actionSlot } from "./session";
import { useData } from "./data";
import { HostRail } from "./radar-hosts";
import { hostCounts } from "./hosts";
import { labels } from "./stage-readout";
import { laneRows, type Lane, type LaneHead } from "./lanes";
import {
  build,
  classify,
  hostLabel,
  sessionLocation,
  stageCounts,
  settledDetail,
  type NodeRow,
  visibleRoot,
} from "./model";
import { Button, T, row, wrap, useColors, Panel, useSizes } from "./ui";
import type { Nav } from "./list";
import { series } from "./city";

function LaneHeader({ lane, count }: { lane: Lane; count: number }) {
  const colors = useColors();
  const sizes = useSizes();
  const color =
    lane === "need"
      ? colors.statusWarning
      : lane === "running"
        ? colors.statusSuccess
        : colors.foregroundMuted;
  return (
    <View
      accessibilityRole="header"
      accessibilityLabel={labels[lane] + " " + count}
      style={{
        ...row,
        gap: 6,
        paddingTop: 8,
        paddingBottom: 6,
        paddingLeft: 4,
      }}
    >
      <View
        style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }}
      />
      <T bold size={sizes.control} color={color}>
        {labels[lane]}
      </T>
      <T tabular muted size={sizes.control}>
        {count}
      </T>
      <View
        style={{
          flex: 1,
          height: 1,
          marginLeft: 4,
          backgroundColor: colors.border,
        }}
      />
    </View>
  );
}

// A waiting session wears the warning colour across its card, with a bar on
// the edge that leads the eye down the lane.
function WaitingTint({ danger }: { danger: boolean }) {
  const colors = useColors();
  const color = danger ? colors.lampDanger : colors.lampWarning;
  return (
    <>
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 0,
          bottom: 0,
          backgroundColor: color,
          opacity: colors.dark ? 0.1 : 0.07,
        }}
      />
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: 0,
          top: 6,
          bottom: 6,
          width: 3,
          borderRadius: 2,
          backgroundColor: color,
        }}
      />
    </>
  );
}

export function Space({ nav }: { nav: Nav }) {
  const sizes = useSizes();
  const c = useColors(),
    { hosts, ws, agents, view, prefs } = useData();
  const [filter, change] = useState<RadarFilter>(allFilters);
  const { status: state, age, provider } = filter;
  const [width, resize] = useState(0);
  const [minute, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((value) => value + 1), 60_000);
    return () => clearInterval(timer);
  }, []);
  const results = useRef<FlatList<NodeRow | LaneHead>>(null);
  const listBounds = useRef({ height: 0, content: 0, chart: 0 });
  const narrow = width < 750;
  const phone = narrow && sizes.finger;
  function showResults() {
    // Keep the small chart entry on screen for a quick return to filters.
    const { height, content, chart } = listBounds.current;
    const offset = Math.max(0, Math.min(chart, content - height));
    results.current?.scrollToOffset({ offset, animated: false });
  }
  // The radar always sweeps every host. Watching one of them is a choice made
  // on this page, apart from the host the sidebar is narrowed to.
  const [watched, watch] = useState("");
  const names = useMemo(
    () => new Map(hosts.map((item) => [item.serverId, item.label])),
    [hosts],
  );
  useEffect(() => {
    if (!narrow)
      results.current?.scrollToOffset({ offset: 0, animated: false });
  }, [filter, watched, narrow]);
  const cfg = prefs.status === "ready" ? prefs.values : null;
  const host = hosts.find((item) => item.serverId === watched);
  const root = useMemo(() => {
    if (!view || !cfg) return undefined;
    return host
      ? visibleRoot(build([host], ws, agents, cfg), cfg)
      : visibleRoot(view.all, cfg);
  }, [view, cfg, host, ws, agents]);
  const perHost = useMemo(
    () => (view && cfg ? hostCounts(view.all, cfg) : undefined),
    [view, cfg],
  );
  const data = useMemo(
    () => root && radarData(root, Date.now(), filter),
    [root, minute, filter],
  );
  if (!view || !cfg || !root || !perHost || !data)
    return (
      <Panel>
        <T>{prefs.status === "loading" ? "正在获取数据…" : "设置不可用"}</T>
        <Button label="重新读取" on={() => void prefs.reload()} />
      </Panel>
    );
  const { online } = view;
  const { selected: current, sessions: list, waiting } = data;
  const creator = current && cfg.projectCreators[current.key];
  function switchHost(id: string) {
    watch(id);
    change({ ...allFilters, status: state });
  }
  const counts = stageCounts(root);
  const hero = (
    <Hero
      narrow={
        phone || (narrow ? width < 455 : width < (sizes.finger ? 860 : 764))
      }
      fleet={{
        online: host ? +(host.status === "online") : online,
        scoped: !!host,
        ...counts,
      }}
      hostsOnline={online}
      hostsTotal={hosts.length}
      picked={state}
      pick={(status) => change({ ...allFilters, status })}
      next={waiting?.a ? () => nav.agent(waiting.a!) : undefined}
    />
  );
  const map = (
    <View style={{ gap: 10 }}>
      {hero}
      {hosts.length > 1 && (
        <HostRail
          hosts={hosts}
          counts={perHost}
          selected={host?.serverId}
          online={online}
          pick={switchHost}
        />
      )}
      {root.children.length ? (
        <View
          onLayout={(event) => {
            listBounds.current.chart = event.nativeEvent.layout.y;
          }}
        >
          <RadarBoard
            showResults={showResults}
            data={data}
            phone={phone}
            host={host?.serverId ?? ""}
            names={names}
            filter={filter}
            change={change}
            watch={watch}
          />
        </View>
      ) : (
        <Panel>
          <T lines={3}>
            {host && host.status !== "online"
              ? "这台主机不在线，连上之后它的项目会回到雷达上。"
              : !online
                ? "暂无在线主机。"
                : "没有可见项目。可在侧栏「视图设置 → 项目显隐」中恢复项目。"}
          </T>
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
        padding: narrow ? 12 : 16,
        gap: 18,
        backgroundColor: c.surface0,
      }}
    >
      {!narrow && <ScrollView style={{ flex: 1 }}>{map}</ScrollView>}
      <FlatList
        ref={results}
        onLayout={(event) => {
          listBounds.current.height = event.nativeEvent.layout.height;
        }}
        onContentSizeChange={(_, height) => {
          listBounds.current.content = height;
        }}
        style={
          narrow
            ? { flex: 1 }
            : {
                width: Math.min(500, Math.max(300, Math.floor(width * 0.24))),
                flexGrow: 0,
              }
        }
        data={state ? list : laneRows(list)}
        keyExtractor={(n) => n.key}
        ListHeaderComponent={
          <View style={{ gap: 12, paddingBottom: 12 }}>
            {narrow && map}
            <View style={wrap}>
              <View
                style={{
                  flexGrow: 1,
                  flexShrink: 1,
                  flexBasis: 148,
                }}
              >
                <T bold size={17} lines={phone ? 2 : 1}>
                  {current ? current.name : host ? host.label : "全部主机"} ·{" "}
                  {list.length}
                </T>
              </View>
              {(state || age || provider || current || (phone && host)) && (
                <View style={{ ...wrap, maxWidth: "100%" }}>
                  {phone && host && (
                    <Tool
                      icon="close"
                      caption="全部主机"
                      label="清除主机筛选"
                      on={() => watch("")}
                    />
                  )}
                  {current && (
                    <Tool
                      icon="close"
                      caption="全部项目"
                      label="清除项目筛选"
                      on={() => change({ ...filter, project: "" })}
                    />
                  )}
                  {!!provider && (
                    <Tool
                      icon="close"
                      caption={provider}
                      label={"清除提供方 " + provider}
                      on={() => change({ ...filter, provider: "" })}
                    />
                  )}
                  {!!age && (
                    <Tool
                      icon="close"
                      caption={age}
                      label={"清除时间 " + age}
                      on={() => change({ ...filter, age: "" })}
                    />
                  )}
                  {!!state && (
                    <Tool
                      icon="close"
                      caption={state}
                      label={"清除状态 " + state}
                      on={() => change({ ...filter, status: "" })}
                    />
                  )}
                </View>
              )}
            </View>
            {creator && (
              <T muted size={sizes.control} lines={2}>
                创建者 · {creator}
              </T>
            )}
            {current && (
              <View style={wrap}>
                {series(data.summary, c).map((s) => (
                  <T key={s.name} size={sizes.secondary} color={s.color}>
                    {s.name} {s.count}
                  </T>
                ))}
              </View>
            )}
            {list.length > 0 && (state === "待处理" || state === "收工") && (
              <T muted tabular size={sizes.secondary} lines={3}>
                {state === "待处理"
                  ? "等待回答、确认或处理异常的会话"
                  : settledDetail(data.summary)}
              </T>
            )}
          </View>
        }
        ListEmptyComponent={
          <Panel>
            <T>当前范围内没有会话</T>
          </Panel>
        }
        renderItem={({ item: entry }) => {
          if ("lane" in entry)
            return <LaneHeader lane={entry.lane} count={entry.count} />;
          const item = entry;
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
                overflow: "hidden",
              }}
            >
              {!!item.need && <WaitingTint danger={classify(a) === "error"} />}
              <SessionActions
                agent={a}
                name={item.name}
                location={location}
                host={host}
                openWorkspace={() => nav.folder({ ref: a.workspace })}
              >
                {(covered, details) => (
                  <Entry
                    n={item}
                    overview
                    slot={actionSlot(sizes)}
                    covered={covered}
                    action={() => nav.agent(a)}
                    onLongPress={sizes.finger ? details : undefined}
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
