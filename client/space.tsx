import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, ScrollView, FlatList } from "react-native";
import { RadarBoard, type Chart } from "./radar-board";
import { radarData, allFilters, type RadarFilter } from "./radar-data";
import { Hero } from "./brand";
import { Entry } from "./entry";
import { Tool } from "./icons";
import { SessionActions, actionSlot } from "./session";
import { useData, useQuota, useUsage } from "./data";
import { FuelDeck, FuelStrip, type Deck } from "./fuel";
import { TouchSheet } from "./touch-sheet";
import { fleetUsage, quotaAccounts } from "./usage";
import { HostRail } from "./radar-hosts";
import { hostCounts, hostRoot } from "./hosts";
import { stageLabels } from "./stages";
import { laneRows, type Lane, type LaneHead } from "./lanes";
import {
  classify,
  sessionLocation,
  stageCounts,
  settledDetail,
  type NodeRow,
  visibleRoot,
} from "./model";
import { Button, T, row, wrap, useColors, useInk, Panel, useSizes } from "./ui";
import type { Nav } from "./list";
import { series } from "./city";
import { Cockpit } from "./cockpit";
import { linkedRepo } from "./tower-data";
import { TaskList } from "./tower-tasks";
import { IssueHighlights, IssueList } from "./tower-issues";
import { StarChart } from "./star-chart";
import { useBoard, useIssues } from "./use-board";
import { issueMentions, rankIssues } from "./issues";
import { AddTask, TowerTabs, type Page } from "./tower-ui";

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
      accessibilityLabel={stageLabels[lane] + " " + count}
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
        {stageLabels[lane]}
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

// Tokens and context follow the list on the right: the same hosts, project
// and filters. A streaming reply moves these readings several times a
// second, so only the strip and the deck listen for them and the rest of the
// tower stays as it is.
function useFleet(sessions: NodeRow[]) {
  const usage = useUsage();
  return useMemo(
    () =>
      fleetUsage(
        sessions.map((item) => {
          const agent = item.a!;
          return {
            key: item.key,
            name: item.name,
            provider: agent.provider ?? "",
            usage: usage.get(agent.ref.hostId)?.get(agent.ref.id),
          };
        }),
      ),
    [sessions, usage],
  );
}

function LiveStrip({
  sessions,
  ...strip
}: Omit<Parameters<typeof FuelStrip>[0], "fleet"> & { sessions: NodeRow[] }) {
  return <FuelStrip {...strip} fleet={useFleet(sessions)} />;
}

function LiveDeck({
  sessions,
  ...deck
}: Omit<Deck, "fleet"> & { sessions: NodeRow[] }) {
  return <FuelDeck {...deck} fleet={useFleet(sessions)} />;
}

export function Space({ nav, fuelEntry }: { nav: Nav; fuelEntry?: string }) {
  const sizes = useSizes();
  const c = useColors(),
    ink = useInk(),
    { hosts, view, prefs } = useData();
  const quota = useQuota();
  const [chart, show] = useState<Chart>("radar");
  const [fuelSheet, openFuel] = useState(false);
  const [filter, change] = useState<RadarFilter>(allFilters);
  const { status: state, age, provider } = filter;
  const [width, resize] = useState(0);
  const [minute, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((value) => value + 1), 60_000);
    return () => clearInterval(timer);
  }, []);
  const results = useRef<FlatList<NodeRow | LaneHead>>(null);
  const listBounds = useRef({ height: 0, content: 0, chart: 0, panel: 0 });
  const column = useRef<ScrollView>(null);
  const [page, switchTo] = useState<Page>("overview");
  const [taskFocus, selectTask] = useState<string>();
  const store = useBoard();
  const withIssues = page === "issues" || page === "cockpit";
  function go(next: Page, task?: string) {
    selectTask(task);
    switchTo(next);
    column.current?.scrollTo({ y: 0, animated: false });
    results.current?.scrollToOffset({ offset: 0, animated: false });
  }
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
  const lastEntry = useRef<string | undefined>(undefined);
  useEffect(() => {
    // Wait for the actual column width before choosing a sheet or a tab.
    if (!width || lastEntry.current === fuelEntry) return;
    lastEntry.current = fuelEntry;
    if (!fuelEntry) return;
    go("overview");
    watch("");
    change(allFilters);
    openFuel(phone);
    show(phone ? "radar" : "fuel");
  }, [width, phone, fuelEntry]);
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
    if ((host?.serverId ?? "") === cfg.hostScope) return view.root;
    return visibleRoot(
      host ? hostRoot(view.all, host.serverId, cfg) : view.all,
      cfg,
    );
  }, [view, cfg, host]);
  const perHost = useMemo(
    () => (view && cfg ? hostCounts(view.all, cfg) : undefined),
    [view, cfg],
  );
  const data = useMemo(
    () => root && radarData(root, Date.now(), filter),
    [root, minute, filter],
  );
  const projectKey = data?.selected?.key ?? "";
  const feed = useIssues(linkedRepo(store.board, projectKey), withIssues);
  const mentions = useMemo(
    () =>
      issueMentions(
        withIssues && data ? data.sessions : [],
        projectKey ? feed.repo : "",
      ),
    [withIssues, data, projectKey, feed.repo],
  );
  const ranked = useMemo(
    () => rankIssues(feed.issues, mentions),
    [feed.issues, mentions],
  );
  const taskRoot = useMemo(
    () =>
      page === "tasks" && view && cfg ? visibleRoot(view.all, cfg) : undefined,
    [page, view, cfg],
  );
  const rows = useMemo(
    () => data && (state ? data.sessions : laneRows(data.sessions)),
    [data, state],
  );
  const accounts = useMemo(
    () => quotaAccounts(quota.hosts, host?.serverId ?? ""),
    [quota.hosts, host?.serverId],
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
  const reports = [...quota.hosts]
    .filter(([id]) => !host || id === host.serverId)
    .map(([, report]) => report);
  const deck = (
    <LiveDeck
      accounts={accounts}
      sessions={list}
      names={names}
      now={Date.now()}
      titled={!phone}
      loading={!reports.length && !!online}
      failed={reports.some((report) => report.failed)}
      refresh={quota.refresh}
      open={(key) => {
        const session = list.find((item) => item.key === key)?.a;
        if (!session) return;
        openFuel(false);
        nav.agent(session);
      }}
    />
  );
  const board = !phone && chart === "fuel";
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
  const tabs = (
    <TowerTabs
      page={page}
      go={go}
      count={store.board.items.filter((item) => !item.done).length}
    />
  );
  const scope = [
    host?.label,
    page !== "stars" && current?.name,
    state,
    age,
    provider,
  ]
    .filter(Boolean)
    .join(" · ");
  const issueProps = { feed, ranked, store, nav, go };
  const jump = narrow
    ? () =>
        results.current?.scrollToOffset({
          offset: listBounds.current.panel,
          animated: false,
        })
    : undefined;
  const map = (
    <View
      style={{ gap: 10 }}
      onLayout={(e) => {
        listBounds.current.panel = e.nativeEvent.layout.height;
      }}
    >
      {page === "overview" && hero}
      {page !== "tasks" && hosts.length > 1 && (
        <HostRail
          hosts={hosts}
          counts={perHost}
          selected={host?.serverId}
          online={online}
          pick={switchHost}
        />
      )}
      {page !== "overview" && page !== "tasks" && !!scope && (
        <View style={row}>
          <T flex muted lines={2} size={sizes.control}>
            {scope} · {list.length} 个会话
          </T>
          <Button
            small
            label="清除筛选"
            on={() => {
              watch("");
              change(allFilters);
            }}
          />
        </View>
      )}
      {page !== "overview" && page !== "stars" && store.loading && (
        <T muted>正在读取任务…</T>
      )}
      {page !== "overview" && page !== "stars" && !!store.error && (
        <View style={wrap}>
          <T flex color={c.statusDanger} lines={4}>
            {store.error}
          </T>
          <Button small label="重新读取任务" on={store.reload} />
        </View>
      )}
      {page === "cockpit" && (
        <Cockpit
          data={data}
          cfg={cfg}
          names={names}
          store={store}
          go={go}
          nav={nav}
        >
          <IssueHighlights {...issueProps} />
        </Cockpit>
      )}
      {page === "tasks" && taskRoot && !store.loading && (
        <TaskList
          key={taskFocus}
          root={taskRoot}
          store={store}
          nav={nav}
          focus={taskFocus}
          jump={list.length ? jump : undefined}
        />
      )}
      {page === "issues" && (
        <IssueList
          key={projectKey + "|" + feed.repo}
          project={current}
          {...issueProps}
          mentions={mentions}
          errors={list.filter((item) => item.counts.error)}
          names={names}
        />
      )}
      {page === "stars" && (
        <StarChart
          data={data}
          names={names}
          choose={(project) => change({ ...filter, project })}
          jump={jump}
        />
      )}
      {page === "overview" && (
        <>
          <LiveStrip
            accounts={accounts}
            sessions={list}
            now={Date.now()}
            selected={board}
            open={() =>
              phone ? openFuel(true) : show(chart === "fuel" ? "radar" : "fuel")
            }
          />
          {phone && fuelSheet && (
            <TouchSheet title="燃料舱" close={() => openFuel(false)}>
              {deck}
            </TouchSheet>
          )}
          {!root.children.length && board && (
            <View
              style={{
                padding: 16,
                borderRadius: 18,
                borderWidth: 1,
                borderColor: ink.edge,
                backgroundColor: ink.background,
              }}
            >
              {deck}
            </View>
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
                mode={chart}
                show={show}
                fuel={deck}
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
        padding: narrow ? 12 : 16,
        gap: narrow ? 8 : 18,
        backgroundColor: c.surface0,
      }}
    >
      {narrow ? (
        tabs
      ) : (
        <View style={{ flex: 1, gap: 10 }}>
          {tabs}
          <ScrollView
            ref={column}
            style={{ flex: 1 }}
            keyboardShouldPersistTaps="handled"
          >
            {map}
          </ScrollView>
        </View>
      )}
      <FlatList
        ref={results}
        keyboardShouldPersistTaps="handled"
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
        data={rows}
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
            {list.length > 0 &&
              (state === "待处理" || state === stageLabels.finished) && (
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
          const host = names.get(a.ref.hostId) ?? a.ref.hostId;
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
              {page === "tasks" && (
                <View
                  style={{ ...row, justifyContent: "flex-end", padding: 6 }}
                >
                  <AddTask
                    store={store}
                    title={item.name}
                    source={{ kind: "session", key: item.key }}
                    go={go}
                  />
                </View>
              )}
            </View>
          );
        }}
      />
    </View>
  );
}
