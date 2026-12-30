import React, { useState, useSyncExternalStore } from "react";
import { View } from "react-native";
import { getPaseoClient } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import { archiveWorkspace, isPending, subscribe } from "./archive";
import { Icon } from "./icons";
import { shortWorkspaceId, type W } from "./model";
import { Button, T, row, useColors, useSizes } from "./ui";

// Paseo may remove managed worktrees. Keep the full warning visible and
// never force an archive.
export function ArchiveWorkspace({
  workspace,
  machine,
  shown,
  sessions,
  close,
}: {
  workspace: W;
  machine: string;
  // The name the row currently shows.
  shown: string;
  sessions: number;
  close: () => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const toast = useToast();
  const busy = useSyncExternalStore(subscribe, () =>
    isPending(workspace.ref.key),
  );
  const [error, fail] = useState("");
  async function archive() {
    if (busy) return;
    fail("");
    try {
      if (!(await archiveWorkspace(workspace.ref, getPaseoClient))) return;
      toast.show("已归档工作区「" + shown + "」", {
        variant: "success",
      });
      close();
    } catch (reason) {
      fail(
        "归档失败" + (reason instanceof Error ? " · " + reason.message : ""),
      );
    }
  }
  return (
    <View
      style={{
        marginTop: 2,
        marginBottom: 6,
        padding: 10,
        gap: 8,
        backgroundColor: colors.surface1,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: sizes.radius + 2,
      }}
    >
      <View style={{ ...row, alignItems: "flex-start" }}>
        <View style={{ paddingTop: 2 }}>
          <Icon name="warn" color={colors.statusWarning} />
        </View>
        <T bold flex size={sizes.control} lines={3}>
          归档工作区「{shown}」？
        </T>
      </View>
      <T muted selectable size={sizes.secondary} lines={3}>
        {machine} · #{shortWorkspaceId(workspace.ref.id)}
      </T>
      <T muted selectable size={sizes.secondary} lines={sizes.finger ? 0 : 4}>
        {workspace.directory}
      </T>
      <T size={sizes.control} lines={0}>
        从 Paseo 列表移除 · {sessions} 个会话
      </T>
      {workspace.kind === "worktree" ? (
        <T bold color={colors.statusDanger} size={sizes.control} lines={0}>
          可能删除工作树目录及未提交的改动
        </T>
      ) : workspace.project === null ? (
        <T bold color={colors.statusDanger} size={sizes.control} lines={0}>
          这是 Paseo 托管的无项目工作区，归档可能永久删除目录及其中的文件。
        </T>
      ) : (
        <T muted size={sizes.control} lines={0}>
          保留磁盘目录
        </T>
      )}
      {!!error && (
        <T
          color={colors.statusDanger}
          selectable
          size={sizes.secondary}
          lines={0}
        >
          {error}
        </T>
      )}
      <View style={{ ...row, flexWrap: "wrap", justifyContent: "flex-end" }}>
        <Button small label="取消" disabled={busy} on={close} />
        <Button
          small
          destructive
          label={busy ? "归档中…" : "确认归档"}
          disabled={busy}
          on={() => void archive()}
        />
      </View>
    </View>
  );
}
