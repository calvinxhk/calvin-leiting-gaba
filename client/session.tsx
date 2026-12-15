import React, { useState, useSyncExternalStore, type ReactNode } from "react";
import { View } from "react-native";
import { getPaseoClient } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import {
  classify,
  shortWorkspaceId,
  type A,
  type sessionLocation,
} from "./model";
import { Icon, Tool, tooltip } from "./icons";
import type { IconName, Sizes } from "./design";
import {
  Button,
  T,
  row,
  useColors,
  useSheetColors,
  wrap,
  useSizes,
  keyboardFocus,
} from "./ui";

import { subscribe, isPending, archiveSession } from "./archive";
import { workspacePath } from "./creation";
import { TouchSheet } from "./touch-sheet";
import { exactTime } from "./time";

function Detail({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  const sizes = useSizes();
  return (
    <View style={{ ...row, alignItems: "flex-start" }}>
      <View style={{ width: sizes.secondary * 5 }}>
        <T muted size={sizes.secondary} lines={sizes.finger ? 3 : 1}>
          {label}
        </T>
      </View>
      <View style={{ flex: 1, minWidth: 0 }} ref={tooltip(hint || value)}>
        <T selectable size={sizes.control} lines={6}>
          {value}
        </T>
      </View>
    </View>
  );
}

function Section({ icon, title }: { icon: IconName; title: string }) {
  const colors = useColors();
  const sizes = useSizes();
  return (
    <View
      style={{
        ...row,
        paddingTop: 7,
        borderTopWidth: 1,
        borderTopColor: colors.border,
      }}
    >
      <Icon name={icon} color={colors.accentText} />
      <T size={sizes.secondary} color={colors.accentText} bold>
        {title}
      </T>
    </View>
  );
}

// Room the row keeps free for its actions: archive and more with a mouse,
// a single more button under a finger.
export function actionSlot(sizes: Sizes) {
  return sizes.finger ? sizes.hit : sizes.hit * 2;
}

export function SessionActions({
  agent,
  name,
  location,
  host,
  current = false,
  openWorkspace,
  children,
}: {
  agent: A;
  name: string;
  location: ReturnType<typeof sessionLocation>;
  host: string;
  current?: boolean;
  openWorkspace: () => void;
  // Receives whether the actions are showing over the row's time.
  children: (covered: boolean, details: () => void) => ReactNode;
}) {
  const sheet = useSheetColors();
  const sizes = useSizes();
  const toast = useToast();
  const [panel, show] = useState<"archive" | "more">();
  const [error, fail] = useState("");
  const [hover, over] = useState(false);
  const [inside, enter] = useState(false);
  const { key, id } = agent.ref;
  const separateDirectory =
    location.directory &&
    workspacePath(location.directory) !== workspacePath(agent.cwd);
  const workspaceId = agent.workspace.id;
  const busy = useSyncExternalStore(subscribe, () => isPending(key));
  // With a mouse the buttons wait for the pointer or keyboard focus. A finger
  // cannot hover, so its single button is always there.
  const revealed = sizes.finger || hover || inside || !!panel;
  function toggle(next?: typeof panel) {
    fail("");
    show(next === panel ? undefined : next);
  }
  async function archive() {
    fail("");
    try {
      if (await archiveSession(agent.ref, getPaseoClient)) {
        show(undefined);
        toast.show("已归档「" + name + "」", { variant: "success" });
      }
    } catch (error) {
      fail(
        "归档失败，请检查主机连接。" +
          (error instanceof Error ? error.message : ""),
      );
    }
  }
  const state = classify(agent);
  const active =
    state === "running" ||
    state === "input" ||
    state === "permission" ||
    agent.backgroundWork.count > 0;
  return (
    <View
      onPointerEnter={() => over(true)}
      onPointerLeave={() => over(false)}
      onFocus={() => enter(keyboardFocus())}
      onBlur={() => enter(false)}
    >
      <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
        {children(revealed, () => toggle("more"))}
        <View
          pointerEvents={revealed ? "auto" : "none"}
          style={{
            ...row,
            position: "absolute",
            right: 3,
            top: sizes.finger ? 0 : 1,
            bottom: sizes.finger ? 0 : undefined,
            gap: 0,
            opacity: revealed ? 1 : 0,
          }}
        >
          {!sizes.finger && (
            <Tool
              icon="archive"
              label={"归档会话 " + name}
              selected={panel === "archive"}
              disabled={busy}
              on={() => toggle("archive")}
            />
          )}
          <Tool
            icon="more"
            label={"更多操作 " + name}
            selected={panel === "more"}
            disabled={busy}
            on={() => toggle(sizes.finger && panel ? undefined : "more")}
          />
        </View>
      </View>
      {panel && (
        <TouchSheet
          title={panel === "archive" ? "归档会话" : "会话详情"}
          close={() => toggle()}
        >
          <View
            style={{
              marginLeft: sizes.finger ? 0 : sizes.symbol + sizes.gap + 8,
              marginRight: 4,
              marginTop: 2,
              marginBottom: 6,
              padding: 10,
              gap: 6,
              backgroundColor: current ? sheet.surface0 : sheet.surface1,
              borderWidth: 1,
              borderColor: sheet.border,
              borderRadius: sizes.radius + 2,
            }}
          >
            {sizes.finger && (
              <T bold lines={3}>
                {name}
              </T>
            )}
            {panel === "archive" ? (
              <>
                <View ref={tooltip("归档「" + name + "」？")}>
                  <T bold size={sizes.control}>
                    归档此会话？
                  </T>
                </View>
                <T muted size={sizes.secondary} lines={3}>
                  {host} · 包含全部回合
                </T>
                {active && (
                  <T
                    color={sheet.statusWarning}
                    lines={0}
                    size={sizes.secondary}
                  >
                    仍有任务或请求待处理，归档可能中断工作。
                  </T>
                )}
                {!!error && (
                  <T
                    color={sheet.statusDanger}
                    lines={4}
                    size={sizes.secondary}
                  >
                    {error}
                  </T>
                )}
                <View style={{ ...wrap, justifyContent: "flex-end" }}>
                  <Button
                    small
                    disabled={busy}
                    label="取消"
                    on={() => toggle()}
                  />
                  <Button
                    small
                    destructive
                    disabled={busy}
                    label={busy ? "归档中…" : "确认归档"}
                    on={() => void archive()}
                  />
                </View>
              </>
            ) : (
              <>
                {!sizes.finger && (
                  <View style={row}>
                    <T size={sizes.title} bold flex>
                      会话详情
                    </T>
                    <Tool
                      icon="close"
                      label="关闭会话详情"
                      on={() => toggle()}
                    />
                  </View>
                )}
                <Section icon="workspace" title="工作区与目录" />
                {location.group !== location.project && (
                  <Detail label="侧栏分组" value={location.group} />
                )}
                <Detail label="项目" value={location.project || "未关联"} />
                <Detail
                  label="工作区"
                  value={
                    location.workspace + " · #" + shortWorkspaceId(workspaceId)
                  }
                  hint={location.workspace + " · " + workspaceId}
                />
                <Detail label="主机" value={host} />
                <Detail
                  label={separateDirectory ? "工作区目录" : "目录"}
                  value={location.directory || agent.cwd}
                />
                {!!separateDirectory && (
                  <Detail label="会话目录" value={agent.cwd} />
                )}
                {location.branch && (
                  <Detail label="分支" value={location.branch} />
                )}
                <Section icon="agent" title="会话信息" />
                <Detail label="提供方" value={agent.provider} />
                {agent.model && <Detail label="模型" value={agent.model} />}
                {agent.currentModeId && (
                  <Detail label="模式" value={agent.currentModeId} />
                )}
                {agent.createdAt && (
                  <Detail label="创建时间" value={exactTime(agent.createdAt)} />
                )}
                <Detail
                  label="最近活动"
                  value={exactTime(agent.lastActivityAt)}
                />
                <Detail label="会话 ID" value={id} />
                <View style={{ ...wrap, justifyContent: "flex-end" }}>
                  <Button
                    small
                    destructive={sizes.finger}
                    label="归档会话"
                    help={"归档 " + name}
                    disabled={busy}
                    on={() => toggle("archive")}
                  />
                  <Button
                    small
                    label="打开工作区"
                    on={() => {
                      toggle();
                      openWorkspace();
                    }}
                  />
                </View>
              </>
            )}
          </View>
        </TouchSheet>
      )}
    </View>
  );
}
