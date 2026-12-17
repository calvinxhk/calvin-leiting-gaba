import React, { useState } from "react";
import { ScrollView, View } from "react-native";
import { ActionRow } from "./action-row";
import {
  connectionNames,
  hostCounts,
  setHostProfile,
  type Machine,
} from "./hosts";
import { Icon, Tool } from "./icons";
import { visibleRoot, type Config, type NodeRow } from "./model";
import { Button, Input, Panel, row, T, useColors, wrap, useSizes } from "./ui";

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
  async function submit() {
    if (
      !saving &&
      (await save(
        setHostProfile(config, machine.serverId, { alias, note, pinned }),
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
  const Body = sizes.finger ? View : ScrollView;
  const counts = hostCounts(all, config);
  const visible = visibleRoot(all, config);
  const online = hosts.filter((host) => host.status === "online").length;
  async function choose(id: string) {
    if (id === config.hostScope || (await save({ ...config, hostScope: id })))
      close();
  }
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
      <Body
        {...(sizes.finger
          ? {}
          : {
              style: { flex: 1 },
              keyboardShouldPersistTaps: "handled" as const,
            })}
      >
        <ActionRow
          label="查看全部主机"
          selected={!config.hostScope}
          disabled={saving}
          on={() => void choose("")}
        >
          <Icon name="host" role="symbol" color={colors.accentText} />
          <T flex bold>
            全部主机
          </T>
          <T size={sizes.secondary} muted>
            {visible.children.length} 项目 · {visible.total} 会话
          </T>
          {!config.hostScope && <Icon name="check" color={colors.accentText} />}
        </ActionRow>
        {hosts.map((machine) => {
          const { serverId, status, label, original, alias, pinned, note } =
            machine;
          const selected = serverId === config.hostScope;
          const live = status === "online";
          const count = counts.get(serverId);
          const extra = [note, alias && alias !== original && original]
            .filter(Boolean)
            .join(" · ");
          return (
            <View
              key={serverId}
              style={{
                borderBottomWidth: 1,
                borderColor: colors.border,
                paddingVertical: 4,
              }}
            >
              <View style={{ ...row, gap: 2 }}>
                <ActionRow
                  fill
                  selected={selected}
                  disabled={saving || !live}
                  label={
                    (live ? "只看 " : connectionNames[status] + " ") +
                    [label, original !== label && original, serverId]
                      .filter(Boolean)
                      .join(" · ")
                  }
                  on={() => void choose(serverId)}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={{ ...row, gap: 4 }}>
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
                        color={
                          live ? colors.foreground : colors.foregroundMuted
                        }
                      >
                        {label}
                      </T>
                      {pinned && <Icon name="pin" color={colors.accentText} />}
                      {selected && (
                        <Icon name="check" color={colors.accentText} />
                      )}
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
                      <T size={sizes.secondary} muted lines={2}>
                        {extra}
                      </T>
                    )}
                    <View style={{ ...wrap, gap: 4 }}>
                      {currentHostId === serverId && (
                        <T
                          bold
                          size={sizes.secondary}
                          color={colors.accentText}
                        >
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
      </Body>
    </View>
  );
}
