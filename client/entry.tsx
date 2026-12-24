import React, { createContext, useContext, useRef, useState } from "react";
import { Platform, Pressable, View, type ViewStyle } from "react-native";
import { ProviderIcon } from "@getpaseo/plugin/client/ui";
import {
  classify,
  serviceStatus,
  unreadDock,
  levels,
  states,
  folderTitle,
  type NodeRow,
  type State,
  type W,
} from "./model";
import { workspaceCount } from "./workspace-info";
import { activity, elapsed, exactTime } from "./time";
import { Icon, tooltip } from "./icons";
import { press } from "./inline-title";
import {
  Lamp,
  row,
  wrap,
  T,
  tone,
  useColors,
  useSizes,
  keyboardFocus,
  type Palette,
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
  };
  const items = shown.filter((field) => info[field]?.[1]);
  if (!items.length) return null;
  const rowField = (field: string) => {
    const [icon, original] = info[field];
    if (!original) return null;
    return (
      <View
        key={field}
        style={{ ...row, gap: 4, flexShrink: 1, minWidth: 0 }}
        ref={tooltip(field + " · " + original)}
      >
        <Icon name={icon} role="secondary" color={colors.foregroundMuted} />
        <T size={sizes.secondary} muted>
          {compactField(field, original)}
        </T>
      </View>
    );
  };
  return <View style={{ gap: 2, paddingTop: 2 }}>{items.map(rowField)}</View>;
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

// What a workspace's row says after its name.
export function workspaceDetails(
  w: W,
  name: string,
  shown: string[],
  collection?: string,
) {
  const information: Record<string, string | null | undefined> = {
    // A default branch says nothing the workspace's name has not said.
    分支:
      w.branch &&
      !/^(main|master)$/.test(w.branch) &&
      name !== w.branch &&
      !name.startsWith(w.branch + " · #")
        ? w.branch
        : null,
    标签: w.labels.join("、"),
    置顶: w.pinnedAt ? "已置顶" : null,
    状态: w.indicatorLabel,
    最近提问: activity(w.lastPromptAt),
    原项目: w.projectDisplayName,
    "工作区 ID": w.ref.id,
  };
  return [collection, ...shown.map((field) => information[field])]
    .filter(Boolean)
    .join(" · ");
}

function details(n: NodeRow, shown: string[]) {
  const a = n.a;
  if (n.level === "folder" && n.w)
    return workspaceDetails(n.w, n.name, shown, n.collection);
  const value: Record<string, string | undefined | null> = {
    // A single host is named on the row itself; a count says nothing new.
    主机数: n.children.length > 1 ? n.children.length + " 台主机" : null,
    工作区数:
      n.level === "product" && shown.includes("工作区数")
        ? workspaceCount(n) + " 个工作区"
        : null,
    执行中: n.counts.running ? n.counts.running + " 执行中" : null,
    模型:
      a?.model &&
      shortModel(a.model, shown.includes("提供方") ? a.provider : ""),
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

// The provider is already named beside the model: claude · opus-5-5.
export function shortModel(model: string, provider?: string | null) {
  const prefix = provider ? provider.toLowerCase() + "-" : "";
  return prefix &&
    model.toLowerCase().startsWith(prefix) &&
    model.length > prefix.length
    ? model.slice(prefix.length)
    : model;
}

// Monograms come from every project's name, so the sidebar and its sheets
// agree. Without a provider the first character stands in.
export const Monograms = createContext<Map<string, string> | null>(null);

const orbitOrder: State[] = [
  "error",
  "input",
  "permission",
  "running",
  "finished",
  "idle",
  "closed",
];

function satelliteColor(colors: Palette, state: State) {
  if (state === "error") return colors.lampDanger;
  if (state === "input" || state === "permission") return colors.lampWarning;
  if (state === "running") return colors.statusSuccess;
  if (state === "finished") return colors.lampSuccess;
  return colors.foregroundMuted;
}

// One satellite per session, waiting ones first from twelve o'clock. Large
// projects share out a fixed number of places, and every state present
// keeps at least one so a single waiting session is never rounded away.
export function satellites(counts: Record<State, number>, places = 12) {
  const present = orbitOrder.filter((state) => counts[state] > 0);
  const total = present.reduce((sum, state) => sum + counts[state], 0);
  if (total <= places)
    return present.flatMap((state) => Array<State>(counts[state]).fill(state));
  const share = new Map(present.map((state) => [state, 1]));
  let left = places - present.length;
  const exact = present.map((state) => ({
    state,
    want: (counts[state] / total) * places - 1,
  }));
  for (const item of exact) {
    const whole = Math.max(0, Math.floor(item.want));
    share.set(item.state, share.get(item.state)! + whole);
    left -= whole;
    item.want -= whole;
  }
  exact.sort((one, other) => other.want - one.want);
  for (const item of exact) {
    if (left <= 0) break;
    share.set(item.state, share.get(item.state)! + 1);
    left--;
  }
  return present.flatMap((state) =>
    Array<State>(share.get(state)!).fill(state),
  );
}

// A porthole for each project. Its monogram sits in the window and its
// sessions orbit the frame in their status colours, so amber stands out down
// the column before any number is read.
export function ProjectMark({
  project,
  grip = false,
}: {
  project: NodeRow;
  grip?: boolean;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const marks = useContext(Monograms);
  const mark = projectTone(project.name, colors.dark);
  const letters = marks?.get(project.name) ?? initial(project.name);
  const frame = sizes.avatar + 6;
  const window = sizes.avatar - 2;
  const dot = sizes.finger ? 5 : 4;
  const orbit = satellites(project.counts);
  const radius = frame / 2 - 0.5;
  return (
    <View
      accessible={false}
      style={{
        width: frame,
        height: frame,
        alignItems: "center",
        justifyContent: "center",
        opacity: project.total ? 1 : 0.55,
      }}
    >
      <View
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: frame,
          height: frame,
          borderRadius: frame / 2,
          borderWidth: 1,
          borderStyle: project.total ? "solid" : "dashed",
          borderColor: mark.ring,
        }}
      />
      <View
        style={{
          width: window,
          height: window,
          borderRadius: window / 2,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: mark.background,
        }}
      >
        {grip ? (
          <Icon name="grip" color={mark.foreground} />
        ) : (
          <T
            bold
            size={letters.length > 1 ? sizes.secondary - 2 : sizes.secondary}
            color={mark.foreground}
          >
            {letters}
          </T>
        )}
      </View>
      {orbit.map((state, index) => {
        const angle = -Math.PI / 2 + (index * 2 * Math.PI) / orbit.length;
        return (
          <View
            key={index}
            style={{
              position: "absolute",
              left: frame / 2 + radius * Math.cos(angle) - dot / 2,
              top: frame / 2 + radius * Math.sin(angle) - dot / 2,
              width: dot,
              height: dot,
              borderRadius: dot / 2,
              backgroundColor: satelliteColor(colors, state),
              opacity: state === "idle" || state === "closed" ? 0.6 : 1,
            }}
          />
        );
      })}
    </View>
  );
}

// Lists the sessions of a workspace whose row opens the workspace itself.
export function SessionToggle({
  name,
  count,
  counted,
  folded,
  on,
}: {
  name: string;
  count: number;
  // Off when the sidebar is set not to show session counts.
  counted: boolean;
  folded: boolean;
  on: () => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [hover, setHover] = useState(false);
  const [focused, focus] = useState(false);
  const label =
    (folded ? "展开会话 · " : "收起会话 · ") + name + " · " + count + " 会话";
  return (
    <Pressable
      ref={tooltip(label)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded: !folded }}
      aria-expanded={!folded}
      onPress={on}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      onFocus={() => focus(keyboardFocus())}
      onBlur={() => focus(false)}
      style={({ pressed }) => ({
        ...row,
        gap: 2,
        justifyContent: "flex-end",
        minWidth: sizes.finger ? sizes.hit : 34,
        minHeight: sizes.finger ? sizes.hit : 26,
        paddingHorizontal: 5,
        borderRadius: sizes.radius,
        borderWidth: 1,
        borderColor: focused ? colors.accentText : "transparent",
        cursor: "pointer",
        backgroundColor: hover ? colors.selection : undefined,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      {counted && (
        <T tabular muted size={sizes.secondary}>
          {count}
        </T>
      )}
      <Icon name={folded ? "right" : "down"} color={colors.foregroundMuted} />
    </Pressable>
  );
}

// Waiting sessions first, in the warning colour; then the plain total.
export function Totals({
  node,
  shown,
  plain = false,
  inline = false,
}: {
  node: NodeRow;
  shown: string[];
  // A narrowed list already counts only what the tab asked for.
  plain?: boolean;
  // Sits inside a row that already has its own side padding.
  inline?: boolean;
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
        // Counts end on the same line as the sessions' times.
        paddingRight: sizes.finger || inline ? 0 : 5,
        paddingLeft: 2,
      }}
    >
      {waiting && (
        <View
          ref={tooltip(node.need + " 待应答")}
          accessibilityLabel={node.need + " 待应答"}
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
            待 {node.need}
          </T>
        </View>
      )}
      {shown.includes("会话数") && (
        <View
          ref={tooltip(node.total + " 会话")}
          accessibilityLabel={node.total + " 会话"}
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
  rename,
  editor,
  home,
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
  // Double-clicking the row starts renaming it.
  rename?: () => void;
  // Takes the title's place while it is being renamed.
  editor?: React.ReactNode;
  // The project's only workspace, named under the project on the same row.
  home?: {
    name: string;
    text: string;
    // Double-clicking the workspace's name renames that instead.
    rename?: () => void;
    editor?: React.ReactNode;
  };
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [hover, setHover] = useState(false);
  const [focused, focus] = useState(false);
  // Touch browsers synthesize a click at release. Opening a sheet before
  // then can send the click to its backdrop or to an action under the finger.
  const held = useRef(false);
  const aimed = useRef(false);
  const deferSheet = Platform.OS === "web" && !!onLongPress;
  const project = n.level === "product";
  const workspace = n.level === "folder";
  const section = project || workspace;
  const agent = n.a;
  const expands = expandable ?? (section && n.total > 0);
  const empty = project && !n.total;
  const extra = details(n, shown);
  const state = agent ? classify(agent) : undefined;
  const unread = agent && unreadDock(agent);
  const stateLabel =
    state === "permission" && agent?.activity?.request === "confirm"
      ? "待确认"
      : state
        ? states[state]
        : "";
  const status = shown.includes("状态") ? state : undefined;
  const service = agent && status && serviceStatus(agent);
  const created =
    agent?.createdAt &&
    shown.includes("创建时间") &&
    "创建于 " + activity(agent.createdAt);
  const provider = agent && shown.includes("提供方") && agent.provider;
  const time =
    agent && shown.includes("活动时间") && elapsed(agent.lastActivityAt);
  const label =
    (overview ? "打开" : isActive ? "当前" : "") +
    levels[n.level] +
    " " +
    n.name +
    (home && home.name !== n.name ? " · " + home.name : "") +
    (section && shown.includes("会话数") ? " " + n.total + " 会话" : "") +
    (host && !overview ? " · " + host : "") +
    (creator ? " · 创建者 " + creator : "") +
    (sizes.finger && section && n.need ? " · " + n.need + " 待处理" : "") +
    (sizes.finger && state ? " · " + stateLabel : "") +
    (service ? " · " + service : "") +
    (unread ? " · 靠港未读" : "");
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
      {icon && (
        <Icon name={icon} role="secondary" color={colors.foregroundMuted} />
      )}
      <T size={sizes.secondary} muted>
        {text}
      </T>
    </View>
  );
  const captions = [
    !!creator && caption("person", creator, "creator"),
    !!host && caption("host", host, "host"),
  ].filter(Boolean);
  // A session's model and mode join its status line, so a row reads in two
  // lines: what it is, then where it stands and what runs it.
  const extraBeside = (section || !!agent) && !!extra;
  const hasSecondLine =
    unread ||
    !!status ||
    !!provider ||
    !!created ||
    (!!time && !timeBeside) ||
    captions.length > 0 ||
    !!home?.text ||
    !!home?.editor ||
    extraBeside;
  const frame = (pressed: boolean): ViewStyle => ({
    flexDirection: "row",
    flex: 1,
    gap: sizes.gap + 2,
    minWidth: 0,
    alignItems: sizes.finger ? "center" : "flex-start",
    minHeight: sizes.row,
    cursor: editor ? "auto" : "pointer",
    borderRadius: sizes.radius,
    backgroundColor:
      (hover || focused || pressed) && !isActive && !bare
        ? colors.surface2
        : undefined,
    borderWidth: 1,
    borderColor: focused && !editor ? colors.accentText : "transparent",
    opacity: pressed && sizes.finger ? 0.58 : 1,
    paddingVertical: sizes.finger
      ? 5
      : agent
        ? 4
        : Math.max(3, (sizes.row - 2 - lineHeight) / 2),
    paddingLeft: project ? (sizes.finger ? 1 : 4) : 6,
    paddingRight: 4,
  });
  const content = (
    <>
      {!project && (
        <View
          style={{
            width: sizes.symbol,
            height: lineHeight,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {state && <Lamp state={state} />}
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
          {editor ?? (
            <T
              bold={project}
              medium={
                workspace ||
                isActive ||
                !!agent?.requiresAttention ||
                (!!agent && !!n.need)
              }
              size={titleSize}
              lines={agent || sizes.finger ? 2 : 1}
              color={
                state === "closed" || empty ? colors.foregroundMuted : undefined
              }
            >
              {n.name}
            </T>
          )}
          {expands && !sizes.finger && !editor && (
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
              overflow: home?.editor ? "visible" : "hidden",
            }}
          >
            {home?.editor ??
              (!!home?.text && (
                <View
                  ref={tooltip(home.text)}
                  onPointerDown={() => {
                    aimed.current = true;
                  }}
                  style={{ flexShrink: 1, minWidth: 0 }}
                >
                  <T size={sizes.control} muted>
                    {home.text}
                  </T>
                </View>
              ))}
            {unread && (
              <T medium size={sizes.secondary} color={colors.accentText}>
                未读
              </T>
            )}
            {status && (
              // The lamp already carries the state's colour. Words take it
              // only when the session is waiting for the user.
              <T
                size={sizes.secondary}
                color={n.need ? tone(colors, status) : colors.foregroundMuted}
              >
                {stateLabel}
              </T>
            )}
            {!!service && (
              <T size={sizes.secondary} muted>
                {service}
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
            {!!created && (
              <T tabular size={sizes.secondary} muted>
                {created}
              </T>
            )}
            {captions}
            {extraBeside && (
              <View ref={tooltip(extra)} style={{ flexShrink: 1, minWidth: 0 }}>
                <T size={sizes.secondary} muted>
                  {extra}
                </T>
              </View>
            )}
          </View>
        )}
        {!section && !agent && !!extra && (
          <View ref={tooltip(extra)}>
            <T size={sizes.secondary} muted>
              {extra}
            </T>
          </View>
        )}
        {agent && <ExtraFields session={n} shown={shown} />}
      </View>
      {trailing}
      {sizes.finger && empty && !expands && !home && (
        <Icon name="folder" color={colors.foregroundMuted} />
      )}
      {sizes.finger && expands && (
        <Icon name={folded ? "right" : "down"} color={colors.foregroundMuted} />
      )}
    </>
  );
  // A field inside a button would press it with every space and Enter.
  if (editor || home?.editor)
    return <View style={frame(false)}>{content}</View>;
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
          : empty && !home
            ? "查看工作区"
            : workspace || home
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
      onPress={(event) => {
        const wanted = aimed.current ? home?.rename : rename;
        aimed.current = false;
        press(event, action, wanted);
      }}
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
      style={({ pressed }) => frame(pressed)}
    >
      {content}
    </Pressable>
  );
}
