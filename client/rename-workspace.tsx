import React, { useState } from "react";
import { View } from "react-native";
import { getPaseoClient } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import type { W } from "./model";
import { cleanTitle, renameWorkspace, titleLimit } from "./rename";
import { Button, Input, T, row, useColors, useSizes } from "./ui";

// Inline form under the workspace it renames. The new title is saved on the
// host, so it also shows in Paseo's own lists and on other devices.
export function RenameWorkspace({
  workspace,
  shown,
  close,
}: {
  workspace: W;
  // The name the row currently shows, used when no title has been set.
  shown: string;
  close: () => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const toast = useToast();
  const current = workspace.title?.trim() || "";
  const [title, setTitle] = useState(current || shown);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const next = cleanTitle(title);
  async function save(value: string) {
    if (busy) return;
    setBusy(true);
    fail("");
    try {
      const saved = await renameWorkspace(workspace.ref, value, getPaseoClient);
      toast.show(saved ? "已重命名为「" + saved + "」" : "已恢复默认名称", {
        variant: "success",
      });
      close();
    } catch (reason) {
      fail(
        "重命名失败，请检查主机连接。" +
          (reason instanceof Error ? reason.message : ""),
      );
      setBusy(false);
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
      <T bold size={sizes.control}>
        重命名工作区
      </T>
      <Input
        focus
        placeholder="工作区名称"
        value={title}
        set={setTitle}
        maxLength={titleLimit}
        disabled={busy}
        submit={() => next && next !== current && void save(next)}
        escape={close}
      />
      {!!error && (
        <T color={colors.statusDanger} size={sizes.secondary} lines={4}>
          {error}
        </T>
      )}
      <View style={{ ...row, flexWrap: "wrap", justifyContent: "flex-end" }}>
        {!!current && (
          <Button
            small
            quiet
            label="恢复默认名称"
            disabled={busy}
            on={() => void save("")}
          />
        )}
        <View style={{ flex: 1 }} />
        <Button small label="取消" disabled={busy} on={close} />
        <Button
          small
          selected
          label={busy ? "保存中…" : "保存"}
          disabled={busy || !next || next === current}
          on={() => void save(next)}
        />
      </View>
      <T muted size={sizes.secondary} lines={3}>
        名称保存在这台主机上，Paseo 原生列表和其他设备会同步看到。
      </T>
    </View>
  );
}
