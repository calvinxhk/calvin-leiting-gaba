import React, { useState } from "react";
import { View } from "react-native";
import { getPaseoClient } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import type { A, W } from "./model";
import {
  cleanTitle,
  renameSession,
  renameWorkspace,
  sessionTitleLimit,
  titleLimit,
} from "./rename";
import { Button, Input, T, row, useColors, useSizes } from "./ui";

// Inline form under the row it renames. The new title is saved on the host,
// so it also shows in Paseo's own lists and on other devices.
export function RenameForm({
  heading,
  detail,
  placeholder,
  current,
  shown,
  limit,
  reset = false,
  rename,
  close,
}: {
  heading: string;
  detail?: string;
  placeholder: string;
  current: string;
  // The name the row currently shows, used when no title has been set.
  shown: string;
  limit: number;
  // The host has a default name to go back to.
  reset?: boolean;
  rename: (value: string) => Promise<string | null>;
  close: () => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const toast = useToast();
  const [title, setTitle] = useState(current || shown);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const next = cleanTitle(title, limit);
  async function save(value: string) {
    if (busy) return;
    setBusy(true);
    fail("");
    try {
      const saved = await rename(value);
      toast.show(saved ? "已重命名为「" + saved + "」" : "已恢复默认名称", {
        variant: "success",
      });
      close();
    } catch (reason) {
      fail(
        "重命名失败" + (reason instanceof Error ? " · " + reason.message : ""),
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
        {heading}
      </T>
      {!!detail && (
        <T muted size={sizes.secondary} lines={0}>
          {detail}
        </T>
      )}
      <Input
        focus
        placeholder={placeholder}
        value={title}
        set={setTitle}
        maxLength={Math.max(limit, current.length)}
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
        {reset && !!current && (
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
    </View>
  );
}

export function RenameWorkspace({
  workspace,
  shown,
  close,
}: {
  workspace: W;
  shown: string;
  close: () => void;
}) {
  return (
    <RenameForm
      reset
      heading="重命名工作区"
      placeholder="工作区名称"
      current={workspace.title?.trim() || ""}
      shown={shown}
      limit={titleLimit}
      rename={(value) => renameWorkspace(workspace.ref, value, getPaseoClient)}
      close={close}
    />
  );
}

export function RenameSession({
  agent,
  close,
}: {
  agent: A;
  close: () => void;
}) {
  const current = agent.title?.trim() || "";
  return (
    <RenameForm
      heading="重命名会话"
      placeholder="会话名称"
      current={current}
      shown={current}
      limit={sessionTitleLimit}
      rename={(value) => renameSession(agent.ref, value, getPaseoClient)}
      close={close}
    />
  );
}
