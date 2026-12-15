import React, { useRef, useState } from "react";
import { Platform, Pressable, View } from "react-native";
import { ProviderIcon } from "@getpaseo/plugin/client/ui";
import { classify, levels, states, folderTitle, type NodeRow } from "./model";
import { workspaceCount } from "./workspace-info";
import { activity, elapsed, exactTime } from "./time";
import { Icon, tooltip } from "./icons";
import {
  Lamp,
  row,
  wrap,
  T,
  tone,
  useColors,
  useSizes,
  keyboardFocus,
} from "./ui";
import { initial, projectTone, type IconName } from "./design";

function ExtraFields({
  session,
  shown,
}: {
  session: NodeRow;
  shown: string[];
}) {
  const colors = useColors();
  const sizes = useSizes();
  const { a, w } = session;
  if (!a) return null;
  const info: Record<string, [IconName, string | undefined | null]> = {
    工作区: ["workspace", w && folderTitle(w)],
    分支: ["branch", w?.branch],
    目录: ["folder", a.cwd],
    "会话 ID": ["id", a.ref.id],
    创建时间: ["clock", a.createdAt && activity(a.createdAt)],
  };
  const items = shown.filter((field) => info[field]?.[1]);
  if (!items.length) return null;
  const rowField = (field: string, compact = false) => {
    const [icon, original] = info[field];
    if (!original) return null;
    return (
      <View
        key={field}
        style={{ ...row, gap: 4, flexShrink: 1, minWidth: 0 }}
        ref={tooltip(field + " · " + original)}
      >
        <Icon name={icon} color={colors.foregroundMuted} />
        <T size={sizes.secondary} muted>
          {field === "创建时间"
            ? "创建于 " + original
            : compact && field === "会话 ID" && original.length > 12
              ? original.slice(0, 6) + "…" + original.slice(-4)
              : compactField(field, original)}
        </T>
      </View>
    );
  };
  const meta: string[] = items.filter(
    (field) => field === "创建时间" || field === "会话 ID",
  );
  const context = items.filter((field) => !meta.includes(field));
  return (
    <View style={{ gap: 2, paddingTop: 2 }}>
      {context.map((field) => rowField(field))}
      {!!meta.length && (
        <View style={{ ...wrap, gap: 8 }}>
          {meta.map((field) => rowField(field, meta.length > 1))}
        </View>
      )}
    </View>
  );
}

export function compactField(field: string, value: string) {
  if (field === "会话 ID" && value.length > 19)
    return value.slice(0, 8) + "…" + value.slice(-6);
  if (field === "分支" && value.length > 28)
    return value.slice(0, 9) + "…" + value.slice(-16);
  if (field === "目录" && value.length > 25) {
    const parts = value.split(/[\\/]/).filter(Boolean);
    if (parts.length > 1) return "…/" + parts.at(-1);
  }
  return value;
}

function details(n: NodeRow, shown: string[]) {
  const a = n.a;
  if (n.level === "folder" && n.w) {
    const w = n.w;
    const information: Record<string, string | null | undefined> = {
      分支:
        w.branch && n.name !== w.branch && !n.name.startsWith(w.branch + " · #")
          ? w.branch
          : null,
      标签: w.labels.join("、"),
      置顶: w.pinnedAt ? "已置顶" : null,
      状态: w.indicatorLabel,
      最近提问: activity(w.lastPromptAt),
      原项目: w.projectDisplayName,
      "工作区 ID": w.ref.id,
    };
    return [n.collection, ...shown.map((field) => information[field])]
      .filter(Boolean)
      .join(" · ");
  }
  const value: Record<string, string | undefined | null> = {
    主机数: n.children.length + " 台主机",
    工作区数:
      n.level === "product" && shown.includes("工作区数")
        ? workspaceCount(n) + " 个工作区"
        : null,
    执行中: n.counts.running ? n.counts.running + " 执行中" : null,
    模型: a?.model,
    模式: a?.currentModeId,
    子会话: a?.parentAgentId ? "子会话" : null,
    后台作业: a?.backgroundWork.count
      ? a.backgroundWork.count + " 后台作业"
      : null,
  };
  return shown
    .map((k) => value[k])
    .filter(Boolean)
    .join(" · ");
}

// The project's coloured initial. A small lamp on its corner says that
// something inside is working right now.
export function ProjectMark({
  project,
  grip = false,
}: {
  project: NodeRow;
  grip?: boolean;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const mark = projectTone(project.name, colors.dark);
  const live = project.counts.running > 0;
  return (
    <View
      accessible={false}
      style={{
        width: sizes.avatar,
        height: sizes.avatar,
        borderRadius: Math.round(sizes.avatar * 0.3),
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: mark.background,
        opacity: project.total ? 1 : 0.55,
      }}
    >
      {grip ? (
        <Icon name="grip" color={mark.foreground} />
      ) : (
        <T bold size={sizes.secondary} color={mark.foreground}>
          {initial(project.name)}
        </T>
      )}
      {live && !grip && (
        <View
          style={{
            position: "absolute",
            right: -3,
            bottom: -3,
            width: sizes.finger ? 11 : 9,
            height: sizes.finger ? 11 : 9,
            borderRadius: 5,
            borderWidth: 2,
            borderColor: colors.surface0,
            backgroundColor: colors.lampSuccess,
          }}
        />
      )}
    </View>
  );
}

// Waiting sessions first, in the warning colour; then the plain total.
export function Totals({
  node,
  shown,
  plain = false,
}: {
  node: NodeRow;
  shown: string[];
  // A narrowed list already counts only what the tab asked for.
  plain?: boolean;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const waiting =
    !plain &&
    node.need > 0 &&
    (node.level !== "product" || shown.includes("待处理"));
  return (
    <View
      style={{
        ...row,
        gap: 6,
        paddingRight: sizes.finger ? 0 : 6,
        paddingLeft: 2,
      }}
    >
      {waiting && (
        <View
          ref={tooltip(node.need + " 待处理")}
          accessibilityLabel={node.need + " 待处理"}
          style={{
            minWidth: sizes.secondary + 7,
            paddingHorizontal: 5,
            borderRadius: 20,
            alignItems: "center",
            overflow: "hidden",
          }}
        >
          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 0,
              bottom: 0,
              backgroundColor: colors.lampWarning,
              opacity: 0.2,
            }}
          />
          <T tabular bold size={sizes.secondary} color={colors.statusWarning}>
            {node.need}
          </T>
        </View>
      )}
      {shown.includes("会话数") && (
        <View
          ref={tooltip(node.total + " 会话")}
          style={{ minWidth: sizes.secondary + 5, alignItems: "flex-end" }}
        >
          <T tabular muted size={sizes.secondary}>
            {node.total}
          </T>
        </View>
      )}
    </View>
  );
}

export function Entry({
  n,
  host,
  creator,
  folded = false,
  isActive = false,
  shown,
  action,
  overview = false,
  expandable,
  slot = 0,
  covered = false,
  bare = false,
  onLongPress,
  trailing,
}: {
  n: NodeRow;
  host?: string;
  creator?: string;
  folded?: boolean;
  isActive?: boolean;
  shown: string[];
  action: () => void;
  overview?: boolean;
  expandable?: boolean;
  // Width kept free at the right of the title for the row's actions.
  slot?: number;
  // The actions are showing in the slot, so the time steps aside.
  covered?: boolean;
  // The surrounding row paints hover for the whole line, buttons included.
  bare?: boolean;
  onLongPress?: () => void;
  trailing?: React.ReactNode;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [hover, setHover] = useState(false);
  const [focused, focus] = useState(false);
  // Touch browsers synthesize a click at release. Opening a sheet before
  // then can send the click to its backdrop or to an action under the finger.
  const held = useRef(false);
  const deferSheet = Platform.OS === "web" && !!onLongPress;
  const project = n.level === "product";
  const workspace = n.level === "folder";
  const section = project || workspace;
  const agent = n.a;
  const expands = expandable ?? (section && n.total > 0);
  const empty = project && !n.total;
  const extra = details(n, shown);
  const state = agent ? classify(agent) : undefined;
  const stateLabel =
    state === "permission" && agent?.activity?.request === "confirm"
      ? "待确认"
      : state
        ? states[state]
        : "";
  const status =
    state && shown.includes("状态") && state !== "idle" ? state : undefined;
  const provider = agent && shown.includes("提供方") && agent.provider;
  const time =
    agent && shown.includes("活动时间") && elapsed(agent.lastActivityAt);
  const label =
    (overview ? "打开" : isActive ? "当前" : "") +
    levels[n.level] +
    " " +
    n.name +
    (section && shown.includes("会话数") ? " " + n.total + " 会话" : "") +
    (host && !overview ? " · " + host : "") +
    (creator ? " · 创建者 " + creator : "") +
    (sizes.finger && section && n.need ? " · " + n.need + " 待处理" : "") +
    (sizes.finger && state ? " · " + stateLabel : "");
  const titleSize = project
    ? sizes.project
    : workspace
      ? sizes.control
      : sizes.title;
  const lineHeight = Math.ceil(titleSize * 1.45);
  // On a phone the time joins the second line; the slot only holds a button.
  const timeBeside = !!time && !sizes.finger;
  // A long branch must still leave the workspace's host recognizable.
  const reserveHost = workspace && !!extra && !sizes.finger;
  const caption = (icon: IconName | undefined, text: string, key: string) => (
    <View
      key={key}
      ref={tooltip(text)}
      style={{
        ...row,
        gap: 4,
        flexShrink: reserveHost ? 0 : 1,
        maxWidth: reserveHost ? "60%" : undefined,
        minWidth: 0,
      }}
    >
      {icon && <Icon name={icon} color={colors.foregroundMuted} />}
      <T size={sizes.secondary} muted>
        {text}
      </T>
    </View>
  );
  const captions = [
    !!creator && caption("person", creator, "creator"),
    !!host && caption("host", host, "host"),
  ].filter(Boolean);
  const hasSecondLine =
    !!status ||
    !!provider ||
    (!!time && !timeBeside) ||
    captions.length > 0 ||
    (section && !!extra);
  return (
    <Pressable
      ref={tooltip(label)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={
        expands
          ? folded
            ? "展开"
            : "折叠"
          : empty
            ? "查看工作区"
            : workspace
              ? "打开工作区"
              : undefined
      }
      aria-expanded={expands ? !folded : undefined}
      accessibilityState={{
        selected: isActive,
        expanded: expands ? !folded : undefined,
      }}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      onFocus={() => focus(keyboardFocus())}
      onBlur={() => focus(false)}
      onPress={action}
      onLongPress={
        deferSheet
          ? () => {
              held.current = true;
            }
          : onLongPress
      }
      onPressOut={
        deferSheet
          ? (event) => {
              if (!held.current) return;
              held.current = false;
              const type = (event.nativeEvent as { type?: string }).type;
              if (type === "touchend" || type === "mouseup")
                requestAnimationFrame(() => onLongPress?.());
            }
          : undefined
      }
      delayLongPress={400}
      style={({ pressed }) => ({
        flexDirection: "row",
        flex: 1,
        gap: sizes.gap + 2,
        minWidth: 0,
        alignItems: sizes.finger ? "center" : "flex-start",
        minHeight: sizes.row,
        cursor: "pointer",
        borderRadius: sizes.radius,
        backgroundColor:
          (hover || focused || pressed) && !isActive && !bare
            ? colors.surface2
            : undefined,
        borderWidth: 1,
        borderColor: focused ? colors.accentText : "transparent",
        opacity: pressed && sizes.finger ? 0.58 : 1,
        paddingVertical: sizes.finger
          ? 5
          : Math.max(3, (sizes.row - 2 - lineHeight) / 2),
        paddingLeft: project ? (sizes.finger ? 1 : 4) : 6,
        paddingRight: 4,
      })}
    >
      {!project && (
        <View
          style={{
            width: sizes.symbol,
            height: lineHeight,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {state ? (
            <Lamp state={state} />
          ) : (
            <Icon
              name="workspace"
              color={isActive ? colors.accentText : colors.foregroundMuted}
            />
          )}
        </View>
      )}
      <View
        style={{
          flex: 1,
          minWidth: 0,
          gap: 1,
          paddingRight: sizes.finger ? slot : 0,
        }}
      >
        <View style={{ ...row, gap: 4, paddingRight: sizes.finger ? 0 : slot }}>
          <T
            bold={
              project ||
              isActive ||
              !!agent?.requiresAttention ||
              (!!agent && !!n.need) ||
              (sizes.finger && workspace)
            }
            size={titleSize}
            lines={agent || sizes.finger ? 2 : 1}
            color={
              state === "closed" || empty ? colors.foregroundMuted : undefined
            }
          >
            {n.name}
          </T>
          {expands && !sizes.finger && (
            <Icon
              name={folded ? "right" : "down"}
              color={colors.foregroundMuted}
            />
          )}
        </View>
        {timeBeside && !covered && (
          <View
            ref={tooltip("最近活动 " + exactTime(agent!.lastActivityAt))}
            style={{
              position: "absolute",
              right: 0,
              top: 0,
              height: lineHeight,
              justifyContent: "center",
            }}
          >
            <T tabular muted size={sizes.secondary}>
              {time}
            </T>
          </View>
        )}
        {hasSecondLine && (
          <View
            style={{
              ...row,
              columnGap: sizes.finger ? 6 : 8,
              rowGap: 0,
              // Desktop rows must keep their height when hover actions appear.
              flexWrap: section && !sizes.finger ? "nowrap" : "wrap",
              overflow: "hidden",
            }}
          >
            {status && (
              <T size={sizes.secondary} color={tone(colors, status)}>
                {stateLabel}
              </T>
            )}
            {!!provider && (
              <View style={{ ...row, gap: 4 }}>
                <ProviderIcon
                  provider={provider}
                  hostId={agent!.ref.hostId}
                  size={sizes.secondary}
                  color={colors.foregroundMuted}
                />
                <T size={sizes.secondary} muted>
                  {provider}
                </T>
              </View>
            )}
            {!!time && !timeBeside && (
              <T tabular size={sizes.secondary} muted>
                {time}
              </T>
            )}
            {captions}
            {section && !!extra && (
              <View ref={tooltip(extra)} style={{ flexShrink: 1, minWidth: 0 }}>
                <T size={sizes.secondary} muted>
                  {extra}
                </T>
              </View>
            )}
          </View>
        )}
        {!section && !!extra && (
          <View ref={tooltip(extra)}>
            <T size={sizes.secondary} muted>
              {extra}
            </T>
          </View>
        )}
        {agent && <ExtraFields session={n} shown={shown} />}
      </View>
      {trailing}
      {sizes.finger && empty && !expands && (
        <Icon name="folder" color={colors.foregroundMuted} />
      )}
      {sizes.finger && expands && (
        <Icon name={folded ? "right" : "down"} color={colors.foregroundMuted} />
      )}
    </Pressable>
  );
}
