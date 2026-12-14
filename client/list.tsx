import React, { useState, useMemo, useSyncExternalStore } from "react";
import { View, FlatList, Pressable } from "react-native";
import {
  build,
  blank,
  classify,
  move,
  fields,
  states,
  folderTitle,
  type Config,
  type NodeRow,
  type Filter,
  type A,
  type W,
} from "./model";
import { useData } from "./data";
import { Button, Input, T, row, wrap, StateTag, useColors, Panel } from "./ui";
import { tabs, type Tab, Settings } from "./settings";
export type Nav = {
  agent: (a: A) => void;
  folder: (w: W) => void;
  active?: string;
};
// A temporary search belongs to the current device session, never its saved product mapping.
let liveFilter: Filter = blank;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function filter(next: Filter) {
  liveFilter = next;
  for (const f of listeners) f();
}
const timeFormatter = new Intl.DateTimeFormat("zh-CN", {
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const fmt = (date?: string | null) =>
  date && Number.isFinite(Date.parse(date))
    ? timeFormatter.format(new Date(date))
    : "";
function details(n: NodeRow, c: Config) {
  const a = n.a,
    w = n.w;
  const combine = (fn: (w: W) => string | null) =>
    Array.from(new Set(n.folders?.map(fn).filter(Boolean))).join(" / ");
  const value: Record<string, string | undefined | null> = {
    主机数: n.children.length + " 台主机",
    工作区数:
      (n.level === "product"
        ? n.children.reduce((s, h) => s + h.children.length, 0)
        : n.children.length) + " 个工作区",
    会话数: n.total + " 会话",
    待处理: n.need ? n.need + " 待处理" : null,
    执行中: n.counts.running ? n.counts.running + " 执行中" : null,
    "主机 ID": n.h?.serverId,
    路径: combine((w) => w.directory),
    分支: combine((w) => w.branch),
    标签: combine((w) => w.labels.map((l) => "#" + l).join(" ")),
    置顶: n.folders?.some((w) => w.pinnedAt) ? "已置顶" : null,
    状态: w ? combine((w) => w.indicatorLabel) : null,
    最近提问: fmt(
      n.folders
        ?.map((w) => w.lastPromptAt || "")
        .sort()
        .pop(),
    ),
    原项目: combine((w) => w.projectDisplayName),
    提供方: a?.provider,
    模型: a?.model,
    活动时间: fmt(a?.lastActivityAt),
    "会话 ID": a?.ref.id,
    模式: a?.currentModeId,
    子会话: a?.parentAgentId ? "子会话" : null,
    后台作业: a?.backgroundWork.count
      ? a.backgroundWork.count + " 后台作业"
      : null,
    目录: a?.cwd,
  };
  return (c.rowFields[n.key] ?? c.fields[n.level])
    .map((k) => value[k])
    .filter(Boolean)
    .join("  ·  ");
}
type Line = {
  n: NodeRow;
  parent: NodeRow;
  depth: number;
  index: number;
  folded: boolean;
};
function flatten(
  parent: NodeRow,
  fold: Config["fold"],
  search: boolean,
  depth = 0,
  dense = parent.children.length > 8 ||
    parent.children.reduce((sum, p) => sum + p.children.length, 0) > 24,
): Line[] {
  return parent.children.flatMap((n, index) => {
    const folded =
      fold[n.key] ?? (!search && (depth >= 2 || (dense && depth === 0)));
    const line = { n, parent, index, depth, folded };
    return folded
      ? [line]
      : [line, ...flatten(n, fold, search, depth + 1, dense)];
  });
}
export function Directory({
  nav,
  side = false,
  overview,
  expand,
}: {
  nav: Nav;
  side?: boolean;
  overview: () => void;
  expand?: () => void;
}) {
  const colors = useColors(),
    { hosts, ws, agents, prefs } = useData();
  const f = useSyncExternalStore(subscribe, () => liveFilter),
    [tab, setTab] = useState<Tab>(),
    [manual, reorder] = useState(false);
  const [edit, editing] = useState(false),
    [target, choose] = useState("");
  const [picker, pick] = useState("");
  const [override, setOverride] = useState<Config["fold"]>({});
  const active = JSON.stringify(f) !== JSON.stringify(blank);
  const c = prefs.status === "ready" ? prefs.values : null;
  const root = useMemo(
    () => (c ? build(hosts, ws, agents, c, f) : null),
    [hosts, ws, agents, c, f],
  );
  const lines = useMemo(
    () => (c && root ? flatten(root, active ? override : c.fold, active) : []),
    [c, root, active, override],
  );
  if (!c || !root)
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
  function save(next: Config) {
    if (prefs.status === "ready" && !prefs.saving)
      void prefs.save(next, prefs.revision);
  }
  const onlineHosts = new Set(
    hosts.filter((h) => h.status === "online").map((h) => h.serverId),
  );
  const online = onlineHosts.size;
  const change = (next: Filter) => {
    filter(next);
    setOverride({});
  };
  const collapse = (next: Config["fold"]) =>
    active ? setOverride(next) : save({ ...c, fold: next });
  const header = (
    <View style={{ gap: 9, paddingBottom: 10 }}>
      <View style={row}>
        <Button label="◈  空间概览" fill on={overview} />
        <Button
          label="▤  产品目录"
          fill
          selected
          on={expand || (() => setTab(undefined))}
        />
      </View>
      {!side && (
        <View style={{ paddingVertical: 12, gap: 4 }}>
          <T size={23} bold>
            产品目录
          </T>
          <T muted>跨主机工作区 · calvin-雷霆嘎巴</T>
        </View>
      )}
      <View style={row}>
        <View style={{ flex: 1 }}>
          <Input
            value={f.q}
            set={(q) => change({ ...f, q })}
            placeholder="搜索产品、路径或会话"
          />
        </View>
        {active && <Button small label="清空" on={() => change(blank)} />}
      </View>
      <View style={wrap}>
        {tabs.map((t) => (
          <Button
            small
            key={t}
            label={t + (t === "筛选" && active ? " •" : "")}
            selected={tab === t}
            on={() => setTab(t === tab ? undefined : t)}
          />
        ))}
      </View>
      {active && (
        <T size={11} muted lines={3}>
          {[
            ...f.states.map((k) => states[k]),
            ...f.hosts.map(
              (id) => hosts.find((h) => h.serverId === id)?.label || id,
            ),
            f.tag && "#" + f.tag,
            f.provider,
            f.pinned && "仅置顶",
            f.roots && "仅主会话",
            f.background && "含后台助手",
          ]
            .filter(Boolean)
            .join(" · ") || "按关键词搜索"}
        </T>
      )}
      {prefs.saveError && (
        <Panel>
          <T lines={3} color={colors.statusDanger}>
            保存失败 · {prefs.saveError}
          </T>
          <Button label="重读设置" on={() => void prefs.reload()} />
        </Panel>
      )}
      {tab && (
        <View pointerEvents={prefs.saving ? "none" : "auto"}>
          <Settings
            tab={tab}
            c={c}
            f={f}
            filter={change}
            save={save}
            hosts={hosts}
            ws={ws.filter((w) => onlineHosts.has(w.ref.hostId))}
            close={() => setTab(undefined)}
          />
        </View>
      )}
      {tab === "字段" && (
        <Button
          label={edit ? "完成单条设置" : "设置单个条目"}
          selected={edit}
          on={() => {
            editing(!edit);
            reorder(false);
            setTab(undefined);
          }}
        />
      )}
      {edit && tab !== "字段" && (
        <Button label="完成单条设置" on={() => editing(false)} />
      )}
      {tab === "排序" && (
        <Button
          label={manual ? "完成调整" : "调整顺序"}
          selected={manual}
          on={() => {
            reorder(!manual);
            editing(false);
            setTab(undefined);
          }}
        />
      )}
      {manual && tab !== "排序" && (
        <Button label="完成调整" on={() => reorder(false)} />
      )}
      <View style={wrap}>
        <T size={11} muted>
          {root.children.length} 产品 · {root.total} 会话 · {online}/
          {hosts.length} 主机在线
        </T>
        {root.need > 0 && (
          <T size={11} color={colors.statusWarning}>
            {root.need} 待处理
          </T>
        )}
      </View>
      {online !== hosts.length && (
        <T size={11} muted lines={3}>
          未计入 ·{" "}
          {hosts
            .filter((h) => h.status !== "online")
            .map((h) => h.label)
            .join("、")}
        </T>
      )}
      <View style={row}>
        <Button
          small
          label="展开全部"
          on={() =>
            collapse(
              Object.fromEntries(
                flatten(root, {}, true)
                  .filter((l) => !l.n.a)
                  .map((l) => [l.n.key, false]),
              ),
            )
          }
        />
        <Button
          small
          label="折叠全部"
          on={() =>
            collapse(
              Object.fromEntries(root.children.map((n) => [n.key, true])),
            )
          }
        />
      </View>
    </View>
  );
  return (
    <View
      style={{
        flex: 1,
        minHeight: 0,
        backgroundColor: colors.surface0,
        padding: side ? 8 : 18,
      }}
    >
      <FlatList
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        data={lines}
        keyExtractor={(l) => l.n.key}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <Panel>
            <T lines={3}>
              {!online
                ? "等待主机连接"
                : active
                  ? "没有符合条件的工作区"
                  : "当前没有可见工作区"}
            </T>
            {active && <Button label="重置筛选" on={() => change(blank)} />}
          </Panel>
        }
        renderItem={({ item: { n, parent, index, depth, folded } }) => {
          const d = details(n, c),
            isActive =
              !!nav.active &&
              (n.a
                ? nav.active === n.a.ref.key
                : !!n.folders?.some((w) => w.ref.key === nav.active));
          const same =
            n.h && hosts.filter((h) => h.label === n.h?.label).length > 1;
          const shown = c.rowFields[n.key] ?? c.fields[n.level];
          const grouped = !!n.w && !!c.collections[n.w.ref.key];
          const showFolders = () => pick(picker === n.key ? "" : n.key);
          const action = () => {
            if (!n.children.length && grouped) showFolders();
            else if (n.a) nav.agent(n.a);
            else if (!n.children.length && n.w) nav.folder(n.w);
            else
              collapse({ ...(active ? override : c.fold), [n.key]: !folded });
          };
          return (
            <View>
              <View
                style={{
                  ...row,
                  gap: 2,
                  marginLeft: depth * (side ? 10 : 21),
                  borderRadius: 8,
                  marginTop: depth === 0 ? 6 : 1,
                  backgroundColor: isActive
                    ? colors.surface2
                    : depth === 0
                      ? colors.surface1
                      : undefined,
                }}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={n.name}
                  accessibilityState={{
                    selected: isActive,
                    expanded: n.children.length ? !folded : undefined,
                  }}
                  onPress={action}
                  style={({ pressed }) => ({
                    ...row,
                    flex: 1,
                    paddingVertical: 6,
                    paddingHorizontal: 5,
                    opacity: pressed ? 0.6 : 1,
                  })}
                >
                  <T
                    size={14}
                    color={depth === 0 ? colors.accent : colors.foregroundMuted}
                  >
                    {n.children.length ? (folded ? "▸" : "▾") : n.a ? "·" : "◇"}
                  </T>
                  <View style={{ flex: 1, gap: 1 }}>
                    <T
                      bold={depth < 2 || isActive}
                      size={depth === 0 ? 14 : 13}
                      lines={2}
                    >
                      {n.name}
                      {grouped ? " · " + n.folders?.length + " 目录" : null}
                      {same ? " · " + n.h?.serverId.slice(-6) : ""}
                    </T>
                    <View style={wrap}>
                      {n.a && shown.includes("状态") && (
                        <StateTag state={classify(n.a)} />
                      )}
                      {!!d && (
                        <T size={11} muted lines={3}>
                          {d}
                        </T>
                      )}
                    </View>
                  </View>
                </Pressable>
                {edit ? (
                  <Button
                    small
                    label="字段"
                    help={"设置字段 " + n.name}
                    selected={target === n.key}
                    on={() => choose(target === n.key ? "" : n.key)}
                  />
                ) : manual ? (
                  <View style={{ gap: 2 }}>
                    {[-1, 1].map((i) => (
                      <Button
                        key={i}
                        small
                        label={i === 1 ? "↓" : "↑"}
                        help={(i === 1 ? "下移" : "上移") + n.name}
                        disabled={!parent.children[index + i] || prefs.saving}
                        on={() => save(move(c, parent, n, i))}
                      />
                    ))}
                  </View>
                ) : grouped ? (
                  <Button
                    small
                    label="▤"
                    help={"查看目录 " + n.name}
                    on={showFolders}
                  />
                ) : n.w && n.children.length > 0 ? (
                  <Button
                    small
                    label="↗"
                    help={"打开工作区 " + n.name}
                    on={() => nav.folder(n.w!)}
                  />
                ) : null}
              </View>
              {edit && target === n.key && (
                <Panel>
                  <T size={12} bold>
                    只调整「{n.name}」
                  </T>
                  <View style={wrap}>
                    {fields[n.level].map((k) => (
                      <Button
                        key={k}
                        small
                        label={k}
                        disabled={prefs.saving}
                        selected={shown.includes(k)}
                        on={() =>
                          save({
                            ...c,
                            rowFields: {
                              ...c.rowFields,
                              [n.key]: shown.includes(k)
                                ? shown.filter((v) => v !== k)
                                : [...shown, k],
                            },
                          })
                        }
                      />
                    ))}
                  </View>
                  <Button
                    small
                    label="恢复层级默认"
                    on={() => {
                      const next = { ...c.rowFields };
                      delete next[n.key];
                      save({ ...c, rowFields: next });
                    }}
                  />
                </Panel>
              )}
              {picker === n.key && n.w && (
                <Panel>
                  {n.folders?.map((w) => (
                    <Pressable
                      accessibilityRole="button"
                      key={w.ref.key}
                      onPress={() => nav.folder(w)}
                    >
                      <T size={12} bold>
                        {folderTitle(w)} ↗
                      </T>
                      <T muted lines={4} size={11}>
                        {w.directory}
                      </T>
                    </Pressable>
                  ))}
                </Panel>
              )}
            </View>
          );
        }}
      />
    </View>
  );
}
