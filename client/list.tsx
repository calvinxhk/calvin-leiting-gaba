import React, {
  useState,
  useMemo,
  useLayoutEffect,
  useEffect,
  useRef,
} from "react";
import {
  View,
  FlatList,
  Platform,
  useWindowDimensions,
  type ViewStyle,
} from "react-native";
import {
  projectVisible,
  folderTitle,
  settledDetail,
  unreadDock,
  unreadDocks,
  hostLabel,
  type Config,
  type A,
  type W,
} from "./model";
import { ProjectSettings } from "./project-settings";
import { SidebarItem } from "./sidebar-item";
import { Berths } from "./berths";
import { Monograms } from "./project-icon";
import { useRowDrag } from "./row-drag";
import {
  dragGroups,
  groupEnd,
  reorderProject,
  reorderRows,
  type DragGroup,
} from "./project-order";
import { setProjectVisible, showAllProjects } from "./project-preferences";
import {
  expandProject,
  projectWorkspaces,
  narrowRoot,
  selectedProject,
  selectedWorkspaceKey,
  sessionMatcher,
  sidebarRows,
  hostSidebarRows,
  lineId,
  type Selection,
  type SidebarLine,
} from "./sidebar";
import type { Focus } from "./stages";
import { compactStatus, monograms, type IconName } from "./design";
import { Icon, Tool } from "./icons";
import { ActionRow } from "./action-row";
import { RadarButton } from "./brand";
import { useBrandRow } from "./bridge";
import { HostPicker } from "./host-picker";
import { connectionNames, inScope } from "./hosts";
import { CreatePanel, type CreationTarget } from "./create-panel";
import { useData } from "./data";
import { StationBackdrop, Wordmark } from "./orbit";
import { StatusTabs } from "./status-tabs";
import { QuickCreate } from "./quick-create";
import { resolveWorkspace } from "./creation";
import { defaultPlace, placeHost, placeName } from "./places";
import { Button, T, row, useColors, useSizes, Panel } from "./ui";
import { type Tab, Settings } from "./settings";
import { TouchSheet } from "./touch-sheet";
import { Dock, HostPlate, IdleShelf, ZoneRow, plateHeight } from "./zone";
import { ViewMenu } from "./view-menu";
export type Nav = Selection & {
  newWorkspace?: (project: NonNullable<W["project"]>) => void;
  // Paseo's own page for a project's name and icon.
  projectSettings?: (project: NonNullable<W["project"]>) => void;
  agent: (a: A) => void;
  folder: (w: Pick<W, "ref">) => void;
};
// On a low panel the tabs and what belongs under them scroll with the lines.
type Row = SidebarLine | "tabs" | "notes";
const emptyFocus: Record<Exclude<Focus, "all">, string> = {
  need: "暂无待应答会话",
  running: "暂无执行中会话",
  finished: "暂无已靠港会话",
};

function Empty({
  icon,
  title,
  children,
}: {
  icon: IconName;
  title: string;
  children?: React.ReactNode;
}) {
  const colors = useColors();
  return (
    <View
      style={{
        alignItems: "center",
        gap: 6,
        paddingVertical: 36,
        paddingHorizontal: 16,
      }}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 18,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: colors.surface1,
          borderWidth: 1,
          borderColor: colors.border,
          marginBottom: 4,
        }}
      >
        <Icon name={icon} role="symbol" color={colors.foregroundMuted} />
      </View>
      <T bold lines={2}>
        {title}
      </T>
      {children && (
        <View style={{ ...row, flexWrap: "wrap", paddingTop: 6 }}>
          {children}
        </View>
      )}
    </View>
  );
}

export function Directory({
  nav,
  overview,
}: {
  nav: Nav;
  overview: () => void;
}) {
  const colors = useColors(),
    { hosts, ws, agents, prefs, view } = useData();
  const [tab, setTab] = useState<Tab>(),
    [manual, reorder] = useState(false);
  const [edit, editing] = useState(false),
    [target, choose] = useState("");
  const [options, setOptions] = useState(false);

  const [managingHosts, manageHosts] = useState(false);
  const [creating, create] = useState<CreationTarget>();
  const [picker, pick] = useState("");
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set());
  const sizes = useSizes();
  const [focus, setFocus] = useState<Focus>("all");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const brandRow = useBrandRow();
  const [width, measure] = useState(0);
  const [panelHeight, measurePanel] = useState(0);
  const [entranceHeight, measureEntrances] = useState(0);
  const [tabsHeight, measureTabs] = useState(0);
  const [viewportHeight, measureViewport] = useState(0);
  const [contentHeight, measureContent] = useState(0);
  const tight = width > 0 && width < 272;
  const touch = sizes.finger;
  const { fontScale, height: windowHeight } = useWindowDimensions();
  const [, tick] = useState(0);
  // Elapsed times such as "3 分钟前" keep moving while nothing else changes.
  useEffect(() => {
    const timer = setInterval(() => tick((count) => count + 1), 60000);
    return () => clearInterval(timer);
  }, []);
  const narrowed = focus !== "all";
  const { agentKey, workspaceKey } = nav;
  const c = prefs.status === "ready" ? prefs.values : null;
  const root = view?.root;
  const unread = useMemo(
    () => (root ? unreadDocks(root) : { count: 0, latest: undefined }),
    [root],
  );
  const filtering = focus === "finished" && unreadOnly && !!unread.count;
  // Effects below restart when the set of hosts in view changes.
  const scopeKey = c?.hostScopes.join("\n");
  useEffect(() => setUnreadOnly(false), [scopeKey]);
  useEffect(() => {
    if (!unread.count) setUnreadOnly(false);
  }, [unread.count]);
  const marks = useMemo(
    () => (view ? monograms(view.all.children.map(({ name }) => name)) : null),
    [view?.all],
  );
  const outside = !!(c && nav.currentHostId && !inScope(c, nav.currentHostId));
  const current = useMemo(
    () =>
      !outside && view
        ? selectedProject(view.scoped.children, { agentKey, workspaceKey })
        : undefined,
    [view, outside, agentKey, workspaceKey],
  );
  const hiddenCurrent =
    current && c && !projectVisible(current, c) ? current : undefined;
  const currentKey = hiddenCurrent ? undefined : current?.key;
  const currentWorkspace = useMemo(
    () =>
      currentKey
        ? selectedWorkspaceKey(current, { agentKey, workspaceKey })
        : undefined,
    [currentKey, current, agentKey, workspaceKey],
  );
  // Going to a session reveals it once. Changing the host scope or coming
  // back to the sidebar must not reopen what the user has folded.
  const revealed = useRef("");
  useLayoutEffect(() => {
    pick("");
    if (!currentKey) return;
    const place = [agentKey, workspaceKey, currentKey, currentWorkspace].join(
      "\n",
    );
    if (revealed.current === place) return;
    const entering = !revealed.current;
    revealed.current = place;
    const open = (previous: ReadonlySet<string>, key?: string) =>
      entering && key && c?.fold[key] ? previous : expandProject(previous, key);
    setOpened((previous) => open(open(previous, currentKey), currentWorkspace));
  }, [agentKey, workspaceKey, currentKey, currentWorkspace, scopeKey]);
  const listed = useMemo(
    () =>
      root && focus !== "all"
        ? narrowRoot(
            root,
            filtering
              ? (node) => !!node.a && unreadDock(node.a)
              : sessionMatcher(focus),
          )
        : root,
    [root, focus, filtering],
  );
  // A status tab shows a project with only the workspaces that hold a match.
  // Starting a session from it still offers every workspace the project has.
  // The place the button last pointed at. It stays put while sessions elsewhere
  // come and go, so the target never changes under the pointer.
  const berth = useRef<string>(undefined);
  const begin = (intent: CreationTarget) =>
    create(
      "project" in intent
        ? {
            project:
              root?.children.find(({ key }) => key === intent.project.key) ??
              intent.project,
          }
        : intent,
    );
  const hostFirst = c?.groupBy === "host" && hosts.length > 1;
  const whole = manual || edit;
  const lines = useMemo(() => {
    if (!c || !listed) return [];
    const selection =
      outside || hiddenCurrent ? {} : { agentKey, workspaceKey };
    const options = { opened, narrowed, whole };
    return hostFirst
      ? hostSidebarRows(
          listed,
          c,
          selection,
          hosts.filter((host) => inScope(c, host.serverId)),
          options,
        )
      : sidebarRows(listed, c, selection, options);
  }, [
    listed,
    c,
    agentKey,
    workspaceKey,
    outside,
    hiddenCurrent,
    opened,
    narrowed,
    whole,
    hostFirst,
    hosts,
  ]);
  // A phone on its side, or a small one, has room for little more than the
  // list. There all but the tabs scrolls away with it, in the same order.
  const low = panelHeight < (touch ? 420 : 340);
  const rows = useMemo<Row[]>(
    () => (low ? ["tabs", "notes", ...lines] : lines),
    [low, lines],
  );
  const plates = useMemo(
    () =>
      // The list counts its own header as the first child.
      lines.flatMap(({ n }, index) =>
        n.key.startsWith("host:") ? [index + 1] : [],
      ),
    [lines],
  );
  const groups = useMemo(() => dragGroups(lines), [lines]);
  function drop(group: DragGroup, id: string, slot: number) {
    if (!view || !c) return;
    const { level, store, keys, section } = group;
    const source = keys[group.ids.indexOf(id)];
    const next =
      level === "folder" || level === "agent"
        ? reorderRows(c, level, store, keys, source, slot)
        : reorderProject(c, view.all, keys, source, slot, section);
    if (next !== c) void save(next);
  }
  const drag = useRowDrag(
    groups,
    !!prefs.saving ||
      !root ||
      narrowed ||
      manual ||
      edit ||
      !!creating ||
      managingHosts ||
      tab === "项目",
    drop,
  );
  const { hint } = drag;
  const last =
    hint && hint.slot === hint.group.ids.length
      ? groupEnd(lines, hint.group)
      : undefined;
  // Changing the host starts a new list. Opening and dismissing a settings
  // sheet without changing the scope must keep the current scroll position.
  useLayoutEffect(() => {
    if (touch)
      drag.list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [touch, drag.list, scopeKey]);
  if (!c || !root || !view || !listed)
    return (
      <Panel>
        <T lines={3}>
          {prefs.status === "loading"
            ? "正在读取视图…"
            : "无法读取本机视图设置"}
        </T>
        <Button label="重新加载" on={() => void prefs.reload()} />
      </Panel>
    );
  async function save(next: Config) {
    if (prefs.status !== "ready" || prefs.saving) return false;
    return prefs.save(next, prefs.revision);
  }
  const { all, scoped, online, scopeName, selection } = view;
  // The workspace on screen, if a session can be started in it right now.
  const here: W | undefined =
    current && currentWorkspace
      ? projectWorkspaces(current).find(
          (workspace) => "w:" + workspace.ref.key === currentWorkspace,
        )
      : undefined;
  const available = (workspace: W) =>
    resolveWorkspace(workspace, hosts, ws, c.hostScopes);
  const startHere = here && available(here);
  const launch = startHere
    ? { workspace: startHere }
    : defaultPlace(
        berth.current,
        root.children,
        hosts,
        c.hostScopes,
        nav.currentHostId,
        available,
      );
  berth.current =
    launch && "workspace" in launch ? launch.workspace.ref.key : undefined;
  const scoped_ = c.hostScopes.length > 0;
  const selectedOnline = selection.filter(
    (host) => host.status === "online",
  ).length;
  function changeFocus(next: Focus, onlyUnread = false) {
    // Results start right below the tabs.
    drag.list.current?.scrollToOffset({
      offset: low ? entranceHeight : 0,
      animated: false,
    });
    setFocus(next);
    setUnreadOnly(onlyUnread);
  }
  const hiddenCount = scoped.children.length - root.children.length;
  const unavailable = scoped_ && !selectedOnline;
  function manageProjects() {
    setOptions(true);
    setTab("项目");
    editing(false);
    reorder(false);
    pick("");
  }
  const onlineHosts = new Set(
    hosts.filter((h) => h.status === "online").map((h) => h.serverId),
  );
  const failure = prefs.saveError && (
    <Panel>
      <T lines={3} color={colors.statusDanger}>
        保存失败 · {prefs.saveError}
      </T>
      <Button label="重读设置" on={() => void prefs.reload()} />
    </Panel>
  );
  const healthy = scoped_
    ? selectedOnline > 0 && selectedOnline === selection.length
    : online === hosts.length && online > 0;
  // One host keeps its name. Several lead with the first and count the rest.
  const [lead] = selection;
  const more = selection.length - 1;
  const overviewMenu = (
    <View pointerEvents={prefs.saving ? "none" : "auto"}>
      <ViewMenu
        config={c}
        save={(next) => void save(next)}
        hidden={hiddenCount}
        several={hosts.length > 1}
        open={(next) => (next === "项目" ? manageProjects() : setTab(next))}
      />
    </View>
  );
  const closeOptions = () => {
    setOptions(false);
    setTab(undefined);
  };
  const titleRoom =
    (width - (brandRow ? 0 : sizes.hit)) / Math.max(1, fontScale);
  const wordmark = titleRoom >= (touch ? 263 : 206);
  const abbreviated = titleRoom < (touch ? 310 : 250);
  const showOnline = !wordmark || titleRoom >= (touch ? 360 : 286);
  const toolbar = (
    <View style={{ gap: 6, paddingBottom: touch ? 2 : 6 }}>
      <View
        style={{ ...row, gap: 2, paddingLeft: wordmark && brandRow ? 6 : 0 }}
      >
        {!brandRow && <RadarButton on={overview} />}
        {wordmark && <Wordmark small abbreviated={abbreviated} />}
        <ActionRow
          label={
            "切换和管理主机 · " +
            (more > 0
              ? selection.map((host) => host.label).join("、")
              : scopeName)
          }
          fill
          on={() => manageHosts(true)}
        >
          {wordmark && <View style={{ flexGrow: 1 }} />}
          <View
            style={{
              width: 8,
              height: 8,
              borderRadius: 4,
              marginHorizontal: 2,
              backgroundColor: healthy
                ? colors.lampSuccess
                : colors.lampWarning,
            }}
          />
          <T bold size={sizes.title} lines={touch ? 2 : 1}>
            {more > 0 ? lead.label : scopeName}
          </T>
          {more > 0 && (
            <View
              style={{
                flexShrink: 0,
                minWidth: 20,
                paddingHorizontal: 5,
                borderRadius: 9,
                alignItems: "center",
                backgroundColor: colors.selection,
              }}
            >
              <T bold tabular size={sizes.secondary} color={colors.accentText}>
                {"+" + more}
              </T>
            </View>
          )}
          {showOnline &&
            (!healthy || (touch && !scoped_ && hosts.length > 1)) && (
              <View style={{ flexShrink: 0 }}>
                <T
                  color={colors.foregroundMuted}
                  tabular
                  size={sizes.secondary}
                >
                  {scoped_
                    ? more > 0
                      ? selectedOnline + "/" + selection.length
                      : lead
                        ? connectionNames[lead.status]
                        : "未连接"
                    : healthy
                      ? online + " 台在线"
                      : online +
                        "/" +
                        hosts.length +
                        (tight || titleRoom < 380 ? "" : " 在线")}
                </T>
              </View>
            )}
          <Icon name="down" color={colors.foregroundMuted} />
        </ActionRow>
        <Tool
          strong
          icon="options"
          label="视图设置"
          selected={options}
          expanded={options}
          on={() => {
            setOptions(!options);
            setTab(undefined);
          }}
        />
      </View>
      {!touch && options && !tab && overviewMenu}
      {failure}
    </View>
  );
  const layout = {
    flex: 1,
    minHeight: 0,
    backgroundColor: colors.surface0,
    paddingHorizontal: touch ? 10 : 8,
    paddingVertical: touch ? 2 : 8,
  };
  const hostPicker = managingHosts && (
    <>
      {failure}
      <HostPicker
        hosts={hosts}
        config={c}
        all={all}
        currentHostId={nav.currentHostId}
        saving={prefs.saving}
        save={save}
        close={() => manageHosts(false)}
      />
    </>
  );
  if (managingHosts && !touch) return <View style={layout}>{hostPicker}</View>;
  if (creating)
    return (
      <Monograms.Provider value={marks}>
        <View style={layout}>
          <CreatePanel
            intent={creating}
            projects={root.children}
            hosts={hosts}
            scopes={c.hostScopes}
            ws={ws}
            agents={agents}
            nav={nav}
            close={() => create(undefined)}
          />
        </View>
      </Monograms.Provider>
    );
  const projectSettings = tab === "项目" && (
    <ProjectSettings
      projects={scoped.children}
      config={c}
      saving={prefs.saving}
      save={save}
      close={closeOptions}
    />
  );
  if (!touch && projectSettings)
    return (
      <View style={layout}>
        {toolbar}
        {projectSettings}
      </View>
    );
  const controls = (
    <>
      {tab && tab !== "项目" && (
        <View pointerEvents={prefs.saving ? "none" : "auto"}>
          <Settings
            tab={tab}
            c={c}
            save={save}
            hosts={hosts}
            ws={ws.filter(
              (w) =>
                !w.background &&
                onlineHosts.has(w.ref.hostId) &&
                inScope(c, w.ref.hostId),
            )}
            close={() => setTab(undefined)}
          />
        </View>
      )}
      {tab === "字段" && (
        <Button
          label={edit ? "完成单条设置" : "设置单个条目"}
          selected={edit}
          on={() => {
            setOptions(false);
            editing(!edit);
            reorder(false);
            setTab(undefined);
          }}
        />
      )}
      {tab === "排序" && (
        <Button
          label={manual ? "完成调整" : "调整顺序"}
          selected={manual}
          on={() => {
            setOptions(false);
            reorder(!manual);
            editing(false);
            setTab(undefined);
          }}
        />
      )}
    </>
  );
  const quickCreate = launch && !manual && !edit && (
    <QuickCreate
      name={placeName(launch, root.children)}
      machine={hosts.find((host) => host.serverId === placeHost(launch))}
      single={hosts.length < 2}
      start={() => begin({ place: launch })}
      choose={() => begin({ from: launch })}
    />
  );
  const latest = unread.latest;
  // Neither of these depends on the tab in use, so both stand above the tabs.
  const entrances = (
    <View
      onLayout={(event) => measureEntrances(event.nativeEvent.layout.height)}
    >
      {quickCreate}
      {latest?.a && !manual && !edit && (
        <View
          accessibilityLiveRegion="polite"
          style={{
            ...row,
            paddingHorizontal: 4,
            marginBottom: 8,
            borderRadius: sizes.radius,
            backgroundColor: colors.surface1,
          }}
        >
          <ActionRow
            fill
            label={
              "打开最新靠港未读会话 " +
              latest.name +
              " · " +
              hostLabel(hosts, latest.a.ref.hostId)
            }
            on={() => nav.agent(latest.a!)}
          >
            <Icon name="agent" color={colors.accentText} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T bold tabular color={colors.accentText} size={sizes.secondary}>
                靠港未读 {unread.count}
              </T>
              <T size={sizes.control}>{latest.name}</T>
            </View>
            <Icon name="open" color={colors.foregroundMuted} />
          </ActionRow>
          <Button
            small
            label={filtering ? "全部已靠港" : "只看未读"}
            on={() => changeFocus("finished", !filtering)}
          />
        </View>
      )}
    </View>
  );
  const header = (
    <View
      style={{
        gap: 4,
        paddingBottom:
          (!touch && tab) || hiddenCurrent || manual || edit ? 8 : 0,
      }}
    >
      {!touch && controls}
      {focus === "finished" && listed.total > 0 && (
        <View style={{ paddingHorizontal: 8, paddingVertical: 5 }}>
          <T muted tabular size={sizes.secondary} lines={3}>
            {settledDetail(listed)}
          </T>
        </View>
      )}
      {edit && tab !== "字段" && (
        <Button label="完成单条设置" on={() => editing(false)} />
      )}
      {manual && tab !== "排序" && (
        <Button label="完成调整" on={() => reorder(false)} />
      )}
      {hiddenCurrent && (
        <View style={{ ...row, paddingHorizontal: 5 }}>
          <T muted flex size={sizes.secondary} lines={2}>
            {agentKey ? "当前会话所在项目已隐藏" : "当前项目已隐藏"}
          </T>
          <Button
            small
            label="显示当前项目"
            disabled={prefs.saving}
            on={() => void save(setProjectVisible(c, hiddenCurrent, true))}
          />
        </View>
      )}
    </View>
  );
  const tabs = (
    <View
      onLayout={(event) => measureTabs(event.nativeEvent.layout.height)}
      style={{
        paddingBottom: 6,
        // Rows pass under the tabs once they stay at the top.
        backgroundColor: low ? colors.surface0 : undefined,
      }}
    >
      {(drag.hint || drag.lifted) && (
        <View
          style={{
            ...row,
            position: "absolute",
            left: 6,
            right: 6,
            top: 0,
            bottom: 6,
          }}
        >
          <T bold size={sizes.control} color={colors.accentText}>
            {!drag.hint
              ? "拖到目标位置后松手"
              : drag.hint.slot === drag.hint.group.ids.length
                ? drag.hint.group.level === "product"
                  ? "放到末尾"
                  : "放到最后"
                : "放到「" + drag.hint.group.names[drag.hint.slot] + "」前"}
          </T>
        </View>
      )}
      <View style={{ opacity: drag.hint || drag.lifted ? 0 : 1 }}>
        <StatusTabs
          root={root}
          tight={compactStatus(width, root.total, fontScale, sizes)}
          width={width}
          value={focus}
          unread={unread.count}
          change={(next) =>
            // Pressing the tab in use only returns to the top.
            changeFocus(next, next === focus && unreadOnly)
          }
        />
      </View>
    </View>
  );
  const elsewhere = outside && nav.currentHostId && (
    <View style={{ ...row, paddingHorizontal: 6, paddingBottom: 6 }}>
      <T flex muted lines={2} size={sizes.secondary}>
        {agentKey ? "当前会话在 " : "当前工作区在 "}
        {hostLabel(hosts, nav.currentHostId)}
      </T>
      <Button
        small
        label="定位当前"
        disabled={prefs.saving}
        on={() => {
          // Bring the current host into view beside the chosen ones.
          const hostScopes = [...c.hostScopes, nav.currentHostId!];
          const project = selectedProject(all.children, nav);
          const next = project ? setProjectVisible(c, project, true) : c;
          void save({ ...next, hostScopes });
        }}
      />
    </View>
  );
  const empty =
    focus !== "all" ? (
      <Empty
        icon={focus === "need" ? "done" : "agent"}
        title={emptyFocus[focus]}
      >
        <Button small label="查看全部" on={() => changeFocus("all")} />
      </Empty>
    ) : (
      <Empty
        icon={unavailable || !online ? "host" : "product"}
        title={
          unavailable
            ? "所选主机尚未连接"
            : !online
              ? "等待主机连接"
              : hiddenCount
                ? "已隐藏全部项目"
                : "当前没有可见工作区"
        }
      >
        {scoped_ && (
          <Button
            small
            label="查看全部主机"
            disabled={prefs.saving}
            on={() => void save({ ...c, hostScopes: [] })}
          />
        )}
        {!!hiddenCount && (
          <Button
            label="全部显示"
            small
            disabled={prefs.saving}
            on={() => void save(showAllProjects(c))}
          />
        )}
      </Empty>
    );
  return (
    <Monograms.Provider value={marks}>
      <View
        style={layout}
        onLayout={({ nativeEvent }) => {
          measure(nativeEvent.layout.width);
          measurePanel(nativeEvent.layout.height);
        }}
      >
        <StationBackdrop
          width={width}
          viewport={viewportHeight}
          content={contentHeight}
        />
        {toolbar}
        {touch && managingHosts && (
          <TouchSheet title="切换主机" close={() => manageHosts(false)}>
            {hostPicker}
          </TouchSheet>
        )}
        {touch && options && (
          <TouchSheet
            title={projectSettings ? "项目显隐" : "视图设置"}
            close={closeOptions}
            scrollable={!projectSettings}
          >
            {failure}
            {projectSettings || (tab ? controls : overviewMenu)}
          </TouchSheet>
        )}
        {/* The arrangement depends on the height, so nothing shows before it
            is known. Rows would otherwise be built twice. */}
        {panelHeight > 0 && (
          <>
            {!low && entrances}
            {!low && tabs}
            {!low && elsewhere}
            <View
              style={{
                flex: 1,
                minHeight: 0,
                // A browser would otherwise let the longest name in the list
                // widen a sidebar that sizes itself to its content.
                ...(Platform.OS === "web" && { width: 0, minWidth: "100%" }),
              }}
              ref={drag.viewport}
              onLayout={(event) =>
                measureViewport(event.nativeEvent.layout.height)
              }
              collapsable={false}
            >
              <FlatList
                ref={(node) => {
                  drag.list.current = node;
                }}
                initialNumToRender={Math.max(
                  10,
                  Math.ceil(windowHeight / sizes.row),
                )}
                onContentSizeChange={(_, height) => {
                  drag.contentHeight(height);
                  measureContent(height);
                }}
                onScroll={(event) =>
                  drag.onScroll(event.nativeEvent.contentOffset.y)
                }
                scrollEventThrottle={16}
                scrollEnabled={!drag.lifted}
                ListFooterComponent={
                  <View style={{ paddingBottom: 12 }}>
                    {hiddenCount > 0 && !narrowed && lines.length > 0 && (
                      <View
                        style={{
                          ...row,
                          paddingTop: touch ? 3 : 10,
                          paddingLeft: 2,
                        }}
                      >
                        <Tool
                          icon="hidden"
                          label="管理已隐藏项目"
                          caption={"已隐藏 " + hiddenCount + " 个项目"}
                          on={manageProjects}
                        />
                      </View>
                    )}
                  </View>
                }
                // A browser that scrolls to a focused row stops it below the
                // nameplate instead of under it.
                style={
                  {
                    flex: 1,
                    scrollPaddingTop: low
                      ? tabsHeight
                      : hostFirst
                        ? plateHeight(sizes) + 4
                        : 0,
                  } as ViewStyle
                }
                keyboardShouldPersistTaps="handled"
                data={rows}
                // The header above the rows counts as the first child.
                stickyHeaderIndices={low ? [1] : plates}
                keyExtractor={(item) =>
                  typeof item === "string" ? item : lineId(item)
                }
                ListHeaderComponent={low ? entrances : header}
                ListEmptyComponent={low ? undefined : empty}
                renderItem={({ item, index }) => {
                  if (item === "tabs") return tabs;
                  if (item === "notes")
                    return (
                      <>
                        {elsewhere}
                        {header}
                        {!lines.length && empty}
                      </>
                    );
                  const above = rows[index - 1];
                  const machine =
                    item.section &&
                    hosts.find((host) => host.serverId === item.section);
                  if (machine && item.n.key.startsWith("host:"))
                    return (
                      <HostPlate
                        line={item}
                        machine={machine}
                        config={c}
                        current={item.section === nav.currentHostId}
                        saving={prefs.saving}
                        save={save}
                      />
                    );
                  const content = item.berths ? (
                    <Berths
                      line={item}
                      config={c}
                      nav={nav}
                      hosts={hosts}
                      picker={picker}
                      pick={pick}
                      create={begin}
                      drag={drag}
                    />
                  ) : item.marks === "dock" ? (
                    <Dock
                      line={item}
                      open={() =>
                        void save({
                          ...c,
                          fold: {
                            ...c.fold,
                            ["host:" + item.section]: false,
                          },
                        })
                      }
                    />
                  ) : item.marks ? (
                    <IdleShelf
                      line={item}
                      config={c}
                      saving={prefs.saving}
                      save={save}
                    />
                  ) : (
                    <SidebarItem
                      moveRow={(id, slot) => {
                        const group = groups.get(id);
                        if (group) drop(group, id, slot);
                      }}
                      last={lineId(item) === last}
                      line={item}
                      afterGroup={typeof above === "object" && !!above.n.a}
                      config={c}
                      nav={nav}
                      hosts={hosts}
                      saving={prefs.saving}
                      save={save}
                      edit={edit}
                      manual={manual}
                      picker={picker}
                      pick={pick}
                      target={target}
                      choose={choose}
                      create={begin}
                      drag={drag}
                      triage={narrowed}
                      collapse={(key) =>
                        setOpened((previous) => {
                          if (!previous.has(key)) return previous;
                          const next = new Set(previous);
                          next.delete(key);
                          return next;
                        })
                      }
                    />
                  );
                  return machine ? (
                    <ZoneRow
                      machine={machine}
                      current={item.section === nav.currentHostId}
                      line={item}
                    >
                      {content}
                    </ZoneRow>
                  ) : (
                    content
                  );
                }}
              />
            </View>
          </>
        )}
      </View>
    </Monograms.Provider>
  );
}
