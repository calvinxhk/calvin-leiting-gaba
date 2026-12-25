import React, { useMemo, useState } from "react";
import { Platform, Pressable, ScrollView, View } from "react-native";
import { ActionRow } from "./action-row";
import {
  connectionNames,
  hostCounts,
  hostListKey,
  setHostProfile,
  type Machine,
} from "./hosts";
import { Icon, Tool, tooltip } from "./icons";
import { visibleRoot, type Config, type NodeRow } from "./model";
import { reorderHost, type DragGroup } from "./project-order";
import { DropLine, HostGrip, useRowDrag } from "./row-drag";
import {
  Button,
  Input,
  Panel,
  row,
  T,
  useColors,
  useSheetColors,
  wrap,
  useSizes,
} from "./ui";
import {
  guessIcon,
  machineIconNames,
  machineIcons,
  toneNames,
  zonePaint,
  zoneTones,
  type MachineIcon,
  type ZoneTone,
} from "./zones";

type Controls = {
  config: Config;
  saving: boolean;
  save: (next: Config) => Promise<boolean>;
};

function EditMachine({
  machine,
  config,
  saving,
  save,
  close,
}: Controls & {
  machine: Machine;
  close: () => void;
}) {
  const sizes = useSizes();
  const [alias, rename] = useState(machine.alias);
  const [note, annotate] = useState(machine.note);
  const [pinned, pin] = useState(machine.pinned);
  const [color, paint] = useState(machine.color);
  const [glyph, draw] = useState(machine.glyph);
  async function submit() {
    if (
      !saving &&
      (await save(
        setHostProfile(config, machine.serverId, {
          alias,
          note,
          pinned,
          color,
          glyph,
        }),
      ))
    )
      close();
  }
  return (
    <Panel>
      <T bold size={sizes.control} lines={2}>
        {machine.original}
      </T>
      <T selectable muted size={sizes.secondary} lines={3}>
        {machine.serverId}
      </T>
      <View style={{ ...row, justifyContent: "space-between" }}>
        <T muted size={sizes.secondary}>
          本机别名
        </T>
        {!!alias && (
          <Button
            small
            quiet
            label="恢复原名"
            disabled={saving}
            on={() => rename("")}
          />
        )}
      </View>
      <Input
        placeholder="主机别名"
        disabled={saving}
        escape={close}
        submit={() => void submit()}
        value={alias}
        set={rename}
        maxLength={28}
      />
      <Input
        placeholder="用途或位置"
        disabled={saving}
        escape={close}
        submit={() => void submit()}
        value={note}
        set={annotate}
        maxLength={64}
      />
      <ZonePicker
        tone={color ?? machine.tone}
        icon={glyph ?? guessIcon(alias + " " + machine.original)}
        paint={paint}
        draw={draw}
      />
      <View style={wrap}>
        <Tool
          icon="pin"
          label="置顶主机"
          caption={pinned ? "已置顶" : "置顶"}
          selected={pinned}
          on={() => pin(!pinned)}
        />
        <View style={{ flex: 1 }} />
        <Button small label="取消" disabled={saving} on={close} />
        <Button
          small
          selected
          disabled={saving}
          label="保存"
          on={() => void submit()}
        />
      </View>
    </Panel>
  );
}

// How the host's zone looks in the sidebar: its colour and its machine.
function ZonePicker({
  tone,
  icon,
  paint,
  draw,
}: {
  tone: ZoneTone;
  icon: MachineIcon;
  paint: (tone: ZoneTone) => void;
  draw: (icon: MachineIcon) => void;
}) {
  const colors = useSheetColors();
  const sizes = useSizes();
  // React Native Web presses a radio on Enter but keeps Space for buttons.
  const keys = (choose: () => void) =>
    Platform.OS === "web"
      ? {
          onKeyDown(event: { key: string; preventDefault(): void }) {
            if (event.key !== " ") return;
            event.preventDefault();
            choose();
          },
        }
      : {};
  const chip = (selected: boolean, background: string) =>
    ({
      width: sizes.hit - 6,
      height: sizes.hit - 6,
      borderRadius: 9,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: background,
      borderWidth: 2,
      borderColor: selected ? colors.foreground : "transparent",
    }) as const;
  const target = {
    width: sizes.hit,
    height: sizes.hit,
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
  } as const;
  return (
    <View style={{ gap: 2 }}>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="主机颜色"
        style={{ ...wrap, gap: 0 }}
      >
        {toneNames.map((name) => (
          <Pressable
            key={name}
            ref={tooltip(zoneTones[name].name)}
            accessibilityRole="radio"
            accessibilityLabel={zoneTones[name].name}
            accessibilityState={{ checked: tone === name }}
            aria-checked={tone === name}
            onPress={() => paint(name)}
            {...keys(() => paint(name))}
            style={target}
          >
            <View style={chip(tone === name, zonePaint(name, false).solid)}>
              {tone === name && <Icon name="check" color="#FFFFFF" />}
            </View>
          </Pressable>
        ))}
      </View>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="主机机型"
        style={{ ...wrap, gap: 0 }}
      >
        {machineIconNames.map((name) => (
          <Pressable
            key={name}
            ref={tooltip(machineIcons[name])}
            accessibilityRole="radio"
            accessibilityLabel={machineIcons[name]}
            accessibilityState={{ checked: icon === name }}
            aria-checked={icon === name}
            onPress={() => draw(name)}
            {...keys(() => draw(name))}
            style={target}
          >
            <View style={chip(icon === name, colors.surface2)}>
              <Icon name={name} role="symbol" color={colors.foreground} />
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function HostPicker({
  hosts,
  currentHostId,
  all,
  config,
  saving,
  save,
  close,
}: Controls & {
  hosts: Machine[];
  currentHostId?: string;
  all: NodeRow;
  close: () => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [editing, edit] = useState("");
  const counts = hostCounts(all, config);
  const visible = visibleRoot(all, config);
  const online = hosts.filter((host) => host.status === "online").length;
  const scopes = config.hostScopes;
  const everything = !scopes.length;
  const groups = useMemo(() => {
    const ids = hosts.map((host) => host.serverId);
    const group: DragGroup = {
      id: hostListKey,
      store: hostListKey,
      level: "host",
      ids,
      keys: ids,
      names: hosts.map((host) => host.label),
    };
    return new Map(ids.length > 1 ? ids.map((id) => [id, group]) : []);
  }, [hosts]);
  const drag = useRowDrag(groups, saving || !!editing, (_, source, slot) => {
    const next = reorderHost(config, hosts, source, slot);
    if (next !== config) void save(next);
  });
  // Every host again is a final choice, like before, and ends the picker.
  async function showAll() {
    if (everything || (await save({ ...config, hostScopes: [] }))) close();
  }
  // Hosts add up while the picker stays open. A host that is no longer in
  // the directory cannot be unticked here, so it leaves with the next change.
  function toggle(id: string) {
    const known = new Set(hosts.map((host) => host.serverId));
    const next = scopes.includes(id)
      ? scopes.filter((item) => item !== id)
      : [...scopes, id];
    void save({
      ...config,
      hostScopes: next.filter((item) => known.has(item)),
    });
  }
  const rows = (
    <>
      <ActionRow
        label="查看全部主机"
        selected={everything}
        disabled={saving}
        on={() => void showAll()}
      >
        <Icon name="host" role="symbol" color={colors.accentText} />
        <T flex bold>
          全部主机
        </T>
        <T size={sizes.secondary} muted>
          {visible.children.length} 项目 · {visible.total} 会话
        </T>
        {everything && <Icon name="check" color={colors.accentText} />}
      </ActionRow>
      {hosts.map((machine, index) => {
        const { serverId, status, label, original, alias, pinned, note } =
          machine;
        const selected = scopes.includes(serverId);
        const live = status === "online";
        // A ticked host that went offline can still be unticked.
        const locked = saving || (!live && !selected);
        const choose = () => {
          if (!locked) toggle(serverId);
        };
        const count = counts.get(serverId);
        const extra = [note, alias && alias !== original && original]
          .filter(Boolean)
          .join(" · ");
        return (
          <View
            key={serverId}
            style={{
              opacity: drag.hint?.source === serverId ? 0.55 : 1,
              borderBottomWidth: 1,
              borderColor: colors.border,
              paddingVertical: 4,
            }}
          >
            {drag.hint?.slot === index && (
              <DropLine style={{ left: 2, right: 2, top: -1 }} />
            )}
            {drag.hint?.slot === hosts.length && index === hosts.length - 1 && (
              <DropLine style={{ left: 2, right: 2, bottom: -1 }} />
            )}
            <View
              ref={(node) => drag.register(serverId, index, node)}
              collapsable={false}
              style={{ ...row, gap: 2 }}
            >
              {hosts.length > 1 && (
                <HostGrip machine={machine} drag={drag} press={choose} />
              )}
              <ActionRow
                fill
                checked={selected}
                checkRole="checkbox"
                selected={selected}
                disabled={locked}
                label={
                  (live ? "" : connectionNames[status] + " ") +
                  [label, original !== label && original, serverId]
                    .filter(Boolean)
                    .join(" · ")
                }
                on={choose}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ ...row, gap: 4 }}>
                    <Icon
                      name={selected ? "checked" : "unchecked"}
                      color={
                        selected
                          ? colors.accentText
                          : live
                            ? colors.foregroundMuted
                            : colors.border
                      }
                    />
                    <View
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 4,
                        marginHorizontal: 2,
                        backgroundColor: live
                          ? colors.lampSuccess
                          : status === "error"
                            ? colors.lampDanger
                            : status === "connecting"
                              ? colors.lampWarning
                              : colors.border,
                      }}
                    />
                    <T
                      bold
                      flex
                      lines={2}
                      color={live ? colors.foreground : colors.foregroundMuted}
                    >
                      {label}
                    </T>
                    {pinned && <Icon name="pin" color={colors.accentText} />}
                    <T
                      size={sizes.secondary}
                      color={
                        live
                          ? colors.statusSuccess
                          : status === "error"
                            ? colors.statusDanger
                            : colors.foregroundMuted
                      }
                    >
                      {connectionNames[status]}
                    </T>
                  </View>
                  {!!extra && (
                    <View style={{ paddingLeft: sizes.action + 4 }}>
                      <T size={sizes.secondary} muted lines={2}>
                        {extra}
                      </T>
                    </View>
                  )}
                  <View
                    style={{ ...wrap, gap: 4, paddingLeft: sizes.action + 4 }}
                  >
                    {currentHostId === serverId && (
                      <T bold size={sizes.secondary} color={colors.accentText}>
                        当前所在
                      </T>
                    )}
                    {live && (
                      <T muted size={sizes.secondary}>
                        {count?.projects || 0} 项目 · {count?.sessions || 0}{" "}
                        会话
                      </T>
                    )}
                    {!!count?.need && (
                      <T size={sizes.secondary} color={colors.statusWarning}>
                        {count.need} 待处理
                      </T>
                    )}
                  </View>
                </View>
              </ActionRow>
              <Tool
                icon="edit"
                label={"编辑主机 " + label}
                selected={editing === serverId}
                on={() => edit(editing === serverId ? "" : serverId)}
              />
            </View>
            {editing === serverId && (
              <EditMachine
                machine={machine}
                config={config}
                saving={saving}
                save={save}
                close={() => edit("")}
              />
            )}
          </View>
        );
      })}
      {!hosts.length && (
        <T muted size={sizes.control}>
          暂无主机
        </T>
      )}
    </>
  );
  return (
    <View style={{ flex: sizes.finger ? undefined : 1, gap: 6 }}>
      {!sizes.finger && (
        <View style={{ ...row, paddingLeft: 6 }}>
          <T bold flex>
            主机
          </T>
          <T muted size={sizes.secondary}>
            {online}/{hosts.length} 在线
          </T>
          <Tool icon="close" label="关闭主机管理" on={close} />
        </View>
      )}
      <View
        ref={drag.viewport}
        collapsable={false}
        style={{ flex: sizes.finger ? undefined : 1 }}
      >
        {sizes.finger ? (
          rows
        ) : (
          <ScrollView
            ref={(node) => {
              drag.list.current = node && {
                scrollToOffset: ({ offset, animated }) =>
                  node.scrollTo({ y: offset, animated }),
              };
            }}
            style={{ flex: 1 }}
            keyboardShouldPersistTaps="handled"
            scrollEventThrottle={16}
            onScroll={({ nativeEvent }) =>
              drag.onScroll(nativeEvent.contentOffset.y)
            }
            onContentSizeChange={(_, height) => drag.contentHeight(height)}
          >
            {rows}
          </ScrollView>
        )}
      </View>
    </View>
  );
}
