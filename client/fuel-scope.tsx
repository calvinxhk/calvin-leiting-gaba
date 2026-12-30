import React, { useMemo, useState } from "react";
import { View } from "react-native";
import { defineSettings } from "@getpaseo/plugin";
import { useSettings } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import { z } from "zod";
import { ActionRow } from "./action-row";
import { Icon, Tool } from "./icons";
import type { Host } from "./model";
import { Button, row, T, useColors, useSizes, wrap } from "./ui";
import { selectedReports, type FuelSelection, type HostQuota } from "./usage";

// A device's fuel choices are independent of project visibility and the
// sidebar host switch. Persist only stable IDs, never login names or balances.
const selection = z.array(z.string()).nullable().default(null);
const settings = defineSettings({
  id: "fuel-display",
  scope: "device",
  version: 1,
  schema: z.object({ hosts: selection, providers: selection }),
});

export function useFuelDisplay(
  all: ReadonlyMap<string, HostQuota>,
  hostId?: string,
) {
  const prefs = useSettings(settings);
  const values = prefs.status === "ready" ? prefs.values : null;
  const reports = useMemo(
    () =>
      values ? selectedReports(all, values) : new Map<string, HostQuota>(),
    [all, values],
  );
  return {
    all,
    reports,
    prefs,
    hostId,
    filtered: !!(values?.hosts || values?.providers),
  };
}
export type FuelDisplay = ReturnType<typeof useFuelDisplay>;

// A selected machine may be offline while other reports are already in.
// A session popover always follows its own machine, even during preference loading.
export function emptyReading(
  display: FuelDisplay,
  hosts: readonly Host[],
  sessionHost?: string,
) {
  const { prefs, all } = display;
  if (!sessionHost && prefs.status !== "ready")
    return prefs.status === "loading"
      ? "正在读取显示范围…"
      : "无法读取燃料设置，请打开显示范围重试";
  const selection =
    !sessionHost && prefs.status === "ready" ? prefs.values : null;
  const ids = sessionHost ? [sessionHost] : selection?.hosts;
  const online = hosts.filter(
    (host) => host.status === "online" && (!ids || ids.includes(host.serverId)),
  );
  if (sessionHost) {
    const blocked = all.get(sessionHost)?.blocked;
    if (blocked === "denied") return "没有权限读取本会话燃料";
    if (blocked === "unsupported") return "这台主机不支持按会话读取燃料";
  }
  if (selection?.providers?.length !== 0) {
    if (online.some((host) => !all.has(host.serverId))) return "正在读取燃料…";
    if (online.some((host) => all.get(host.serverId)?.failed))
      return sessionHost ? "本会话燃料读取失败" : "燃料读取失败";
  }
  if (sessionHost) return "本会话暂无燃料读数";
  return display.filtered ? "所选范围暂无读数，可调整显示范围" : "暂无燃料读数";
}

type Names = ReadonlyMap<string, string>;
const providerLabel = (id: string) =>
  id === "codex" ? "Codex" : id === "claude" ? "Claude" : id;

function Choices({
  label,
  options,
  selected,
  disabled,
  change,
  local,
}: {
  label: string;
  options: Names;
  selected: string[] | null;
  disabled: boolean;
  change: (next: string[] | null) => void;
  local?: string;
}) {
  const sizes = useSizes();
  const colors = useColors();
  const all = [...options.keys()].sort(
    (a, b) => Number(b === local) - Number(a === local),
  );
  const count = selected
    ? all.filter((id) => selected.includes(id)).length
    : all.length;
  return (
    <View
      role="group"
      aria-label={"燃料" + label}
      style={{
        gap: 3,
        flexBasis: 260,
        flexGrow: 1,
        flexShrink: 1,
        minWidth: 0,
        maxWidth: "100%",
      }}
    >
      <View style={row}>
        <T bold size={sizes.control}>
          {label}
        </T>
        <T flex muted tabular size={sizes.secondary}>
          {count + " / " + all.length}
        </T>
        <Button
          small
          quiet
          label="全选"
          help={"全部" + label}
          disabled={disabled || selected === null}
          on={() => change(null)}
        />
      </View>
      {all.map((id) => {
        const checked = !selected || selected.includes(id);
        const name = options.get(id)!;
        return (
          <View key={id} style={{ ...row, gap: 3 }}>
            <ActionRow
              fill
              checked={checked}
              checkRole="checkbox"
              label={name}
              disabled={disabled}
              on={() =>
                change(
                  checked
                    ? (selected ?? all).filter((key) => key !== id)
                    : [...(selected ?? []), id],
                )
              }
            >
              <Icon
                name={checked ? "checked" : "unchecked"}
                color={checked ? colors.accentText : colors.foregroundMuted}
              />
              <View
                style={{
                  ...wrap,
                  flex: 1,
                  minWidth: 0,
                  rowGap: 0,
                  justifyContent: "space-between",
                }}
              >
                <T lines={2} size={sizes.control}>
                  {name}
                </T>
                {id === local && (
                  <T muted size={sizes.secondary}>
                    星港主机
                  </T>
                )}
              </View>
            </ActionRow>
            <Button
              small
              quiet
              label="只看"
              help={"只看" + label + " " + name}
              disabled={disabled}
              on={() => change([id])}
            />
          </View>
        );
      })}
    </View>
  );
}

function Editor({
  display,
  names,
  close,
}: {
  display: FuelDisplay;
  names: Names;
  close: () => void;
}) {
  const { all, prefs, hostId, filtered } = display;
  const colors = useColors();
  const sizes = useSizes();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const disabled = busy || prefs.saving;
  async function save(patch: Partial<FuelSelection>) {
    if (disabled || prefs.status !== "ready") return;
    setBusy(true);
    try {
      if (!(await prefs.save({ ...prefs.values, ...patch }, prefs.revision))) {
        toast.error("燃料显示范围未保存，请重试");
        await prefs.reload();
      }
    } catch {
      toast.error("燃料显示范围保存失败");
    } finally {
      setBusy(false);
    }
  }
  if (prefs.status !== "ready")
    return (
      <Button
        small
        label={
          prefs.status === "invalid" ? "重置燃料显示范围" : "重新读取显示范围"
        }
        disabled={disabled || prefs.status === "loading"}
        on={() =>
          void (prefs.status === "invalid" ? prefs.reset() : prefs.reload())
        }
      />
    );

  const { hosts, providers } = prefs.values;
  const ids = new Set(providers);
  for (const report of all.values())
    for (const source of report.providers)
      ids.add(source.providerId.toLowerCase());
  const options = new Map([...ids].sort().map((id) => [id, providerLabel(id)]));
  return (
    <View
      style={{
        gap: 6,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: colors.border,
        padding: 8,
      }}
    >
      <T lines={3} muted size={sizes.secondary}>
        仅影响侧栏和塔台的燃料，自动保存在此设备。
      </T>
      <View style={{ ...wrap, alignItems: "flex-start", columnGap: 20 }}>
        <Choices
          label="主机"
          options={names}
          local={hostId}
          selected={hosts}
          disabled={disabled}
          change={(hosts) => void save({ hosts })}
        />
        {!!options.size && (
          <Choices
            label="提供方"
            options={options}
            selected={providers}
            disabled={disabled}
            change={(providers) => void save({ providers })}
          />
        )}
      </View>
      <View style={{ ...row, justifyContent: "space-between" }}>
        <Button
          small
          label="恢复全部"
          disabled={!filtered || disabled}
          on={() => void save({ hosts: null, providers: null })}
        />
        <Button small selected label="完成" on={close} disabled={disabled} />
      </View>
    </View>
  );
}

export function useFuelControls(
  display: FuelDisplay | undefined,
  names: Names,
  onClose?: () => void,
) {
  const [editing, edit] = useState(false);
  const sizes = useSizes();
  if (!display) return {};
  const { filtered, prefs } = display;
  const values = prefs.status === "ready" ? prefs.values : null;
  function close() {
    edit(false);
    onClose?.();
  }
  const empty =
    values?.hosts?.length === 0
      ? "未选择主机"
      : values?.providers?.length === 0
        ? "未选择提供方"
        : "";
  const filters = [
    values?.hosts &&
      (values.hosts.length === 1
        ? (names.get(values.hosts[0]) ?? "主机已移除")
        : values.hosts.length + " 台主机"),
    values?.providers &&
      (values.providers.length === 1
        ? providerLabel(values.providers[0])
        : values.providers.length + " 个提供方"),
  ].filter(Boolean);
  return {
    button: (
      <Tool
        icon="options"
        label="燃料显示范围"
        caption="显示范围"
        expanded={editing}
        selected={editing || filtered}
        on={() => (editing ? close() : edit(true))}
      />
    ),
    panel: editing ? (
      <Editor display={display} names={names} close={close} />
    ) : null,
    summary:
      !editing && filtered ? (
        <T muted size={sizes.secondary} lines={2}>
          {empty || "只看 " + filters.join(" · ")}
        </T>
      ) : null,
  };
}
