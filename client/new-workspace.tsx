import React, { useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { getPaseoClient } from "@getpaseo/plugin/client";
import { ActionRow } from "./action-row";
import {
  branchFromTitle,
  createWorkspace,
  workspaceProblem,
  type ProjectLocation,
  type WorkspaceDraft,
} from "./creation";
import { Icon, Tool } from "./icons";
import { titleLimit } from "./rename";
import { Button, Input, Panel, row, T, useColors, useSizes } from "./ui";

// Creates a workspace inside the panel. The user names it, and chooses
// whether it gets its own worktree and branch. Paseo's own New workspace
// screen stays one tap away for checking out a pull request.
export function NewWorkspace({
  location,
  machine,
  available,
  created,
  done,
  openNative,
  close,
}: {
  location: ProjectLocation;
  machine: string;
  available: boolean;
  // Set once the host has accepted the workspace and the list catches up.
  created: boolean;
  done: (id: string, title: string) => void;
  openNative?: () => void;
  close: () => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [title, setTitle] = useState("");
  const [mode, setMode] = useState<WorkspaceDraft["mode"]>(
    location.worktrees ? "worktree" : "directory",
  );
  // The branch follows the name until the user edits it.
  const [typedBranch, typeBranch] = useState<string>();
  const [base, setBase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const previous = useRef<{ fingerprint: string; key: string } | null>(null);
  const branch = typedBranch ?? branchFromTitle(title);
  const draft = { title, mode, branch, base };
  const problem = workspaceProblem(location, draft);
  // Say what is missing only once the user has started on a name.
  const shown = title.trim() ? problem : "";
  const ready = available && !problem && !busy && !created;

  async function submit() {
    if (!ready) return;
    setBusy(true);
    fail("");
    const fingerprint = JSON.stringify(draft);
    // A retry after a dropped connection must not make a second workspace.
    if (previous.current?.fingerprint !== fingerprint)
      previous.current = {
        fingerprint,
        key:
          "sidebar-workspace-" +
          Date.now() +
          "-" +
          Math.random().toString(36).slice(2),
      };
    try {
      const id = await createWorkspace(
        location,
        draft,
        previous.current.key,
        getPaseoClient,
      );
      done(id, title);
    } catch (reason) {
      fail("创建失败" + (reason instanceof Error ? "：" + reason.message : ""));
      setBusy(false);
    }
  }

  const option = (
    value: WorkspaceDraft["mode"],
    name: string,
    detail: string,
    icon: "branch" | "folder",
  ) => (
    <ActionRow
      key={value}
      label={"位置 · " + name}
      selected={mode === value}
      checked={mode === value}
      disabled={busy || created}
      on={() => setMode(value)}
    >
      <Icon name={icon} role="symbol" color={colors.accentText} />
      <View style={{ flex: 1, gap: 2 }}>
        <T bold size={sizes.control}>
          {name}
        </T>
        <T muted size={sizes.secondary} lines={3}>
          {detail}
        </T>
      </View>
      {mode === value && <Icon name="check" color={colors.accentText} />}
    </ActionRow>
  );

  return (
    <View style={{ flex: 1, gap: 6 }}>
      <View style={{ ...row, paddingLeft: 6 }}>
        <T flex bold>
          新建工作区
        </T>
        <Tool icon="close" disabled={busy} label="关闭新建工作区" on={close} />
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 9, paddingBottom: 10 }}
      >
        <Panel>
          <View style={row}>
            <Icon name="host" role="symbol" color={colors.accentText} />
            <T bold flex color={colors.accentText} lines={2}>
              {machine}
            </T>
          </View>
          <T bold lines={2} size={sizes.control}>
            {location.name}
          </T>
          <T muted selectable lines={5} size={sizes.secondary}>
            {location.root}
          </T>
        </Panel>
        {created ? (
          <Panel>
            <T lines={3}>已创建 · 等待主机同步</T>
          </Panel>
        ) : !available ? (
          <Panel>
            <T lines={4} color={colors.statusWarning}>
              主机不可用 · 已保留草稿
            </T>
          </Panel>
        ) : null}
        <T bold size={sizes.control}>
          名称
        </T>
        <Input
          focus
          label="工作区名称"
          placeholder="如 2.0、支付模块"
          value={title}
          set={setTitle}
          maxLength={titleLimit}
          disabled={busy || created}
          submit={() => void submit()}
        />
        <T muted size={sizes.secondary} lines={4}>
          名称代表一条工作线，之后的会话都放在这里。会话的首条消息只用来给会话起名。
        </T>
        <T bold size={sizes.control}>
          位置
        </T>
        {location.worktrees &&
          option(
            "worktree",
            "独立工作树",
            "新建分支和目录，不影响项目里的其他工作区",
            "branch",
          )}
        {option(
          "directory",
          "项目目录",
          "直接在 " + (location.root || "项目目录") + " 里工作",
          "folder",
        )}
        {mode === "worktree" && (
          <>
            <T bold size={sizes.control}>
              新分支
            </T>
            <Input
              label="新分支名"
              placeholder="如 release/2.0"
              value={branch}
              set={typeBranch}
              disabled={busy || created}
              submit={() => void submit()}
            />
            <T bold size={sizes.control}>
              起点分支
            </T>
            <Input
              label="起点分支"
              placeholder="留空用默认分支"
              value={base}
              set={setBase}
              disabled={busy || created}
              submit={() => void submit()}
            />
          </>
        )}
        {!!(shown || error) && (
          <T
            lines={5}
            size={sizes.control}
            color={error ? colors.statusDanger : colors.statusWarning}
          >
            {error || shown}
          </T>
        )}
        {openNative && (
          <Button
            small
            quiet
            label="检出 PR 等更多选项 · 在 Paseo 中打开"
            disabled={busy}
            on={openNative}
          />
        )}
      </ScrollView>
      <View style={row}>
        <Button small label="取消" disabled={busy} on={close} />
        <Button
          fill
          selected
          label={busy || created ? "正在创建…" : "创建工作区"}
          on={() => void submit()}
          disabled={!ready}
        />
      </View>
    </View>
  );
}
