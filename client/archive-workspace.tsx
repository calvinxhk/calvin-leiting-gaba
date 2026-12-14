import React, { useState, useSyncExternalStore } from "react";
import { View } from "react-native";
import { getPaseoClient } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import { archiveWorkspace, isPending, subscribe } from "./archive";
import { Icon } from "./icons";
import { shortWorkspaceId, type W } from "./model";
import { Button, T, row, useColors, useSizes } from "./ui";

// Inline confirmation under the workspace it archives. Archiving is Paseo's
// own way of removing a workspace, and it is never forced from here.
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
      toast.show("嘎巴！已归档工作区「" + shown + "」", {
        variant: "success",
      });
      close();
    } catch (reason) {
      fail(
        "归档失败。" +
          (reason instanceof Error ? reason.message : "请检查主机连接。"),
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
      <T muted selectable size={sizes.secondary} lines={4}>
        {workspace.directory}
      </T>
      <T muted size={sizes.secondary} lines={6}>
        归档后它会从 Paseo 的列表里移除
        {sessions ? "，里面还有 " + sessions + " 个会话" : ""}。
        {workspace.kind === "worktree"
          ? "这是 Paseo 建的 worktree，归档可能会删除工作树目录。请先检查未提交的改动。"
          : "磁盘上的目录不会被删除。"}
      </T>
      {!!error && (
        <T color={colors.statusDanger} size={sizes.secondary} lines={5}>
          {error}
        </T>
      )}
      <View style={{ ...row, justifyContent: "flex-end" }}>
        <Button small label="取消" disabled={busy} on={close} />
        <Button
          small
          selected
          label={busy ? "归档中…" : "确认归档"}
          disabled={busy}
          on={() => void archive()}
        />
      </View>
    </View>
  );
}
