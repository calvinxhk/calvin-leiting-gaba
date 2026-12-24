import React, { useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { ActionRow } from "./action-row";
import { ProjectMark } from "./project-icon";
import { connectionNames, setHostProfile, type Machine } from "./hosts";
import { Icon, tooltip } from "./icons";
import { InlineTitle, press, useInlineRename } from "./inline-title";
import type { Sizes } from "./design";
import type { Config, NodeRow } from "./model";
import type { SidebarLine } from "./sidebar";
import { T, keyboardFocus, row, useColors, useSizes } from "./ui";
import { zonePaint } from "./zones";

const corner = 13;
const card = 9;
export const plateHeight = (sizes: Sizes) => (sizes.finger ? 58 : 46);

// The machine as a small square of its colour. It marks the host wherever it
// is named: on its nameplate, on the launch button and in the pickers.
export function MachineTile({
  machine,
  size,
  strong = true,
}: {
  machine: Machine;
  size: number;
  // Other machines wear a wash of their colour, and one that is away none.
  strong?: boolean;
}) {
  const colors = useColors();
  const paint = zonePaint(machine.tone, colors.dark);
  const online = machine.status === "online";
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.28),
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: !online
          ? colors.surface2
          : strong
            ? paint.solid
            : paint.chip,
      }}
    >
      <Icon
        name={machine.icon}
        role={size < 24 ? "secondary" : "symbol"}
        color={
          !online ? colors.foregroundMuted : strong ? "#FFFFFF" : paint.ink
        }
      />
    </View>
  );
}

// A host's rows stand in one tinted room, though the list renders them one by
// one: each brings its own stretch of the walls, and the last closes it. A
// project and all that belongs to it lie on one card inside.
export function ZoneRow({
  machine,
  current,
  line: { cap, foot, tail, marks },
  children,
}: {
  machine: Machine;
  current: boolean;
  line: SidebarLine;
  children: ReactNode;
}) {
  const colors = useColors();
  const paint = zonePaint(machine.tone, colors.dark);
  return (
    <View
      style={{
        backgroundColor: paint.room,
        borderColor: current ? paint.strong : paint.edge,
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderBottomWidth: tail ? 1 : 0,
        borderBottomLeftRadius: tail ? corner : 0,
        borderBottomRightRadius: tail ? corner : 0,
        paddingHorizontal: 5,
        paddingBottom: tail ? 5 : foot ? 5 : 0,
        marginBottom: tail ? 12 : 0,
      }}
    >
      <View
        style={{
          backgroundColor: marks ? undefined : colors.surface1,
          borderTopLeftRadius: cap ? card : 0,
          borderTopRightRadius: cap ? card : 0,
          borderBottomLeftRadius: foot ? card : 0,
          borderBottomRightRadius: foot ? card : 0,
          paddingHorizontal: marks ? 0 : 2,
          paddingTop: cap ? 2 : 0,
          paddingBottom: foot ? 2 : 0,
        }}
      >
        {children}
      </View>
    </View>
  );
}

// The nameplate over a host's zone. The machine on screen has its tile in full
// colour and a firmer edge. The others are washed out, and one that is away
// has no colour at all.
export function HostPlate({
  line,
  machine,
  config,
  current,
  saving,
  save,
}: {
  line: SidebarLine;
  machine: Machine;
  config: Config;
  current: boolean;
  saving: boolean;
  save: (config: Config) => Promise<boolean>;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [hover, setHover] = useState(false);
  const [focused, focus] = useState(false);
  const { n, folded, tail } = line;
  const empty = !n.children.length;
  const online = machine.status === "online";
  const fold = () => {
    if (!saving && !empty)
      void save({ ...config, fold: { ...config.fold, [n.key]: !folded } });
  };
  const { editing, remember, start, stop } = useInlineRename(
    folded,
    saving,
    fold,
  );
  const paint = zonePaint(machine.tone, colors.dark);
  const ink = online ? paint.ink : colors.foregroundMuted;
  const lamp = online
    ? colors.lampSuccess
    : machine.status === "error"
      ? colors.lampDanger
      : machine.status === "connecting"
        ? colors.lampWarning
        : colors.foregroundMuted;
  const content = (
    <>
      <MachineTile
        machine={machine}
        size={sizes.finger ? 34 : 28}
        strong={current}
      />
      <View style={{ flex: 1, minWidth: 0 }}>
        {editing ? (
          <InlineTitle
            label={"主机名称 " + n.name}
            value={n.name}
            size={sizes.project}
            limit={28}
            // The alias this device shows for the host, as in 主机管理.
            save={async (alias) => {
              const saved = await save(
                setHostProfile(config, machine.serverId, { ...machine, alias }),
              );
              if (!saved) throw Error("设置没有保存");
            }}
            close={stop}
          />
        ) : (
          <T bold size={sizes.project} color={ink}>
            {n.name}
          </T>
        )}
        <View style={{ ...row, gap: 5 }}>
          <View
            style={{
              width: 6,
              height: 6,
              borderRadius: 3,
              backgroundColor: lamp,
            }}
          />
          <T muted size={sizes.secondary}>
            {connectionNames[machine.status]}
          </T>
        </View>
      </View>
      {folded && n.need > 0 && (
        <View
          accessibilityLabel={n.need + " 待应答"}
          style={{
            paddingHorizontal: 7,
            borderRadius: 20,
            backgroundColor: colors.dark ? "rgba(255,180,111,0.18)" : "#FBE6D3",
          }}
        >
          <T
            bold
            tabular
            size={sizes.secondary}
            color={colors.dark ? colors.statusWarning : "#8B380C"}
          >
            待 {n.need}
          </T>
        </View>
      )}
      {!empty && (
        <Icon name={folded ? "right" : "down"} color={colors.foregroundMuted} />
      )}
    </>
  );
  const plate = {
    ...row,
    gap: 9,
    minHeight: plateHeight(sizes),
    paddingHorizontal: 9,
    paddingVertical: 6,
  };
  return (
    <View
      style={{
        // The plate stays on top while its rows scroll under it.
        backgroundColor: online ? paint.plate : colors.surface1,
        borderWidth: 1,
        borderColor: !online
          ? colors.border
          : current
            ? paint.strong
            : paint.edge,
        borderBottomWidth: tail ? 1 : 0,
        borderTopLeftRadius: corner,
        borderTopRightRadius: corner,
        borderBottomLeftRadius: tail ? corner : 0,
        borderBottomRightRadius: tail ? corner : 0,
        marginBottom: tail ? 12 : 0,
        overflow: "hidden",
      }}
    >
      <View>
        {editing || empty ? (
          <View style={plate}>{content}</View>
        ) : (
          <Pressable
            ref={tooltip(n.name + " · " + n.total + " 会话")}
            accessibilityRole="button"
            accessibilityLabel={n.name + " · " + n.total + " 会话"}
            accessibilityState={{ expanded: !folded }}
            aria-expanded={!folded}
            onHoverIn={() => setHover(true)}
            onHoverOut={() => setHover(false)}
            onFocus={() => focus(keyboardFocus())}
            onBlur={() => focus(false)}
            onPress={(event) =>
              press(
                event,
                () => {
                  remember();
                  fold();
                },
                sizes.finger ? undefined : start,
              )
            }
            style={({ pressed }) => ({
              ...plate,
              cursor: "pointer",
              opacity: pressed ? 0.75 : 1,
              backgroundColor: !hover
                ? undefined
                : online
                  ? paint.chip
                  : colors.surface2,
              // Drawn inside, since the plate clips anything outside it.
              boxShadow: focused ? "inset 0 0 0 2px " + ink : undefined,
            })}
          >
            {content}
          </Pressable>
        )}
      </View>
    </View>
  );
}

// Portholes in a row stand for projects that have no rows of their own.
export function Marks({
  projects,
  limit,
  overlap = false,
}: {
  projects: NodeRow[];
  limit: number;
  overlap?: boolean;
}) {
  const shown = projects.slice(0, limit);
  return (
    <View
      style={{ flexDirection: "row", flexWrap: "wrap", gap: overlap ? 0 : 7 }}
    >
      {shown.map((project, index) => (
        <View
          key={project.key}
          ref={tooltip(project.name)}
          style={{ marginLeft: overlap && index ? -5 : 0 }}
        >
          <ProjectMark project={project} />
        </View>
      ))}
    </View>
  );
}

// A folded host still shows what it holds. Its plate is the control people
// reach by keyboard; a press here does the same.
export function Dock({ line, open }: { line: SidebarLine; open: () => void }) {
  return (
    <Pressable
      accessible={false}
      tabIndex={-1}
      onPress={open}
      style={{ padding: 5, cursor: "pointer" }}
    >
      <Marks projects={line.n.children} limit={12} />
    </Pressable>
  );
}

// One row for the projects nobody is working in. Opening it lists them.
export function IdleShelf({
  line,
  config,
  saving,
  save,
}: {
  line: SidebarLine;
  config: Config;
  saving: boolean;
  save: (config: Config) => Promise<boolean>;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const { n, folded, index } = line;
  const count = n.children.length;
  return (
    <View
      style={{
        marginTop: index ? 5 : 0,
        paddingTop: index ? 4 : 0,
        borderTopWidth: index ? 1 : 0,
        borderColor: colors.border,
      }}
    >
      <ActionRow
        label={"空闲项目 " + count}
        expanded={!folded}
        on={() => {
          if (!saving)
            void save({
              ...config,
              fold: { ...config.fold, [n.key]: !folded },
            });
        }}
      >
        {folded && <Marks overlap projects={n.children} limit={4} />}
        <View style={{ flex: 1, minWidth: 0, paddingLeft: folded ? 4 : 2 }}>
          <T size={sizes.control} muted>
            空闲项目
          </T>
        </View>
        <T tabular muted size={sizes.secondary}>
          {count}
        </T>
        <Icon name={folded ? "right" : "down"} color={colors.foregroundMuted} />
      </ActionRow>
    </View>
  );
}
