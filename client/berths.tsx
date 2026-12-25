import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { getPaseoClient } from "@getpaseo/plugin/client";
import type { CreationTarget } from "./create-panel";
import { workspaceDetails } from "./entry";
import type { Machine } from "./hosts";
import { Icon, tooltip } from "./icons";
import { InlineTitle, press } from "./inline-title";
import type { Nav } from "./list";
import { MachineTile } from "./machine-tile";
import { folderTitle, hostLabel, type Config, type NodeRow } from "./model";
import { projectSignal } from "./project-icon";
import { renameWorkspace, titleLimit } from "./rename";
import { DragHandle, DropLine, type RowDrag } from "./row-drag";
import { lineId, type SidebarLine } from "./sidebar";
import { TouchSheet } from "./touch-sheet";
import { Lamp, T, keyboardFocus, row, useColors, useSizes } from "./ui";
import { WorkspaceMenu } from "./workspace-menu";

// One workspace as a button. Pressing opens it, dragging moves it among the
// others, and its menu is a right click, a held finger or the dots away.
function Berth({
  id,
  index,
  count,
  node,
  active,
  machine,
  line,
  config,
  drag,
  menuOpen,
  menu,
  open,
}: {
  id: string;
  index: number;
  count: number;
  node: NodeRow;
  active: boolean;
  // Named where workspaces of several hosts share a group.
  machine?: Machine;
  line: SidebarLine;
  config: Config;
  drag: RowDrag;
  menuOpen: boolean;
  menu: () => void;
  open: () => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [hover, over] = useState(false);
  const [inside, enter] = useState(false);
  const [editing, edit] = useState(false);
  const touch = sizes.finger;
  const workspace = node.w!;
  const signal = projectSignal(node);
  const shown = config.rowFields[node.key] ?? config.fields.folder;
  const { hint } = drag;
  const target = hint?.group.id === lineId(line) ? hint.slot : undefined;
  const moving = hint?.source === id;
  const revealed = !workspace.pending && (touch ? active : hover || inside);
  const label =
    (active ? "当前" : "") +
    "工作区 " +
    node.name +
    (node.total ? " " + node.total + " 会话" : "") +
    (node.need ? " · " + node.need + " 待应答" : "") +
    (machine ? " · " + machine.label : "");
  const extra = workspaceDetails(
    workspace,
    node.name,
    shown,
    config.collections[workspace.ref.key],
  );
  if (editing)
    return (
      <View
        style={{
          ...row,
          flexGrow: 1,
          minWidth: 140,
          minHeight: 30,
          paddingLeft: 8,
        }}
      >
        <InlineTitle
          label={"工作区名称 " + node.name}
          value={folderTitle(workspace)}
          size={sizes.title}
          limit={titleLimit}
          save={(next) => renameWorkspace(workspace.ref, next, getPaseoClient)}
          close={() => edit(false)}
        />
      </View>
    );
  const dots = (
    <Pressable
      ref={tooltip("工作区操作 " + node.name)}
      accessibilityRole="button"
      accessibilityLabel={"工作区操作 " + node.name}
      accessibilityState={{ expanded: menuOpen }}
      aria-expanded={menuOpen}
      onPress={menu}
      style={({ pressed }) => ({
        alignItems: "center",
        justifyContent: "center",
        cursor: "pointer",
        opacity: pressed ? 0.6 : 1,
        ...(touch
          ? {
              width: sizes.hit,
              borderLeftWidth: 1,
              borderColor: colors.border,
            }
          : {
              position: "absolute",
              right: 0,
              top: 0,
              bottom: 0,
              width: 26,
              borderRadius: sizes.radius,
              backgroundColor: active ? colors.selection : colors.surface2,
            }),
      })}
    >
      <Icon name="more" color={colors.foreground} />
    </Pressable>
  );
  return (
    <View
      ref={(view) => drag.register(id, index, view)}
      collapsable={false}
      onPointerEnter={(event) =>
        over(event.nativeEvent.pointerType === "mouse")
      }
      onPointerLeave={() => over(false)}
      onFocus={() => enter(keyboardFocus())}
      onBlur={() => enter(false)}
      style={{
        flexDirection: "row",
        maxWidth: "100%",
        borderRadius: sizes.radius,
        borderWidth: 1,
        borderColor: active ? colors.accentText : colors.border,
        backgroundColor: active
          ? colors.selection
          : hover || menuOpen || drag.lifted === id
            ? colors.surface2
            : colors.surface0,
        opacity: moving ? 0.55 : 1,
      }}
    >
      {(target === index || (target === count && index === count - 1)) && (
        <DropLine
          style={{
            top: 0,
            bottom: 0,
            width: 2,
            height: undefined,
            ...(target === index ? { left: -5 } : { right: -5 }),
          }}
        />
      )}
      <DragHandle
        button
        id={id}
        label={[label, extra].filter(Boolean).join(" · ")}
        hint="打开工作区，拖动或按上下键调整顺序"
        selected={active}
        drag={drag}
        press={(event) =>
          press(
            event,
            open,
            touch || workspace.pending ? undefined : () => edit(true),
          )
        }
        menu={workspace.pending ? undefined : menu}
        style={{
          ...row,
          gap: 6,
          flexShrink: 1,
          minWidth: touch ? sizes.hit : 40,
          minHeight: touch ? sizes.hit : 26,
          paddingLeft: touch ? 11 : 8,
          paddingRight: touch ? 11 : 8,
        }}
      >
        {() => (
          <>
            {machine && <MachineTile machine={machine} size={16} />}
            {signal && <Lamp state={signal} />}
            <View style={{ flexShrink: 1, minWidth: 0 }}>
              <T medium size={sizes.control}>
                {node.name}
              </T>
            </View>
            <View
              style={{
                // The dots take this place, so they never move a neighbour.
                minWidth: touch ? 0 : 18,
                alignItems: "flex-end",
                opacity: revealed && !touch ? 0 : 1,
              }}
            >
              {node.need > 0 ? (
                <T
                  tabular
                  bold
                  size={sizes.secondary}
                  color={colors.statusWarning}
                >
                  待 {node.need}
                </T>
              ) : (
                shown.includes("会话数") &&
                node.total > 0 && (
                  <T tabular muted size={sizes.secondary}>
                    {node.total}
                  </T>
                )
              )}
            </View>
          </>
        )}
      </DragHandle>
      {revealed && dots}
    </View>
  );
}

// The workspaces of one project, side by side under its name.
export function Berths({
  line,
  config,
  nav,
  hosts,
  picker,
  pick,
  create,
  drag,
}: {
  line: SidebarLine;
  config: Config;
  nav: Nav;
  hosts: readonly Machine[];
  picker: string;
  pick: (value: string) => void;
  create: (intent: CreationTarget) => void;
  drag: RowDrag;
}) {
  const sizes = useSizes();
  const { children, name } = line.n;
  const ids = children.map((n) => lineId({ n, section: line.section }));
  const chosen = children[ids.indexOf(picker)];
  const close = () => pick("");
  return (
    <View>
      <View
        role="group"
        accessibilityLabel={"工作区 · " + name}
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          gap: sizes.finger ? 8 : 6,
          // In line with the project's name.
          paddingLeft: sizes.finger ? 10 : sizes.avatar + 13,
          paddingRight: 6,
          paddingTop: 2,
          paddingBottom: 6,
        }}
      >
        {children.map((node, index) => (
          <Berth
            key={ids[index]}
            id={ids[index]}
            index={index}
            count={children.length}
            node={node}
            active={line.berths?.active === node.key}
            machine={
              line.showHost
                ? hosts.find(({ serverId }) => serverId === node.w!.ref.hostId)
                : undefined
            }
            line={line}
            config={config}
            drag={drag}
            menuOpen={picker === ids[index]}
            menu={() => pick(picker === ids[index] ? "" : ids[index])}
            open={() => nav.folder(node.w!)}
          />
        ))}
      </View>
      {chosen?.w && (
        <TouchSheet title="工作区" close={close}>
          <WorkspaceMenu
            key={chosen.key}
            workspace={chosen.w}
            name={chosen.name}
            machine={hostLabel(hosts, chosen.w.ref.hostId)}
            sessions={chosen.total}
            create={() => {
              close();
              create({ place: { workspace: chosen.w! } });
            }}
            open={() => {
              close();
              nav.folder(chosen.w!);
            }}
            close={close}
          />
        </TouchSheet>
      )}
    </View>
  );
}
