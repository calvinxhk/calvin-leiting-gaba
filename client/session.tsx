import React, { useState, useSyncExternalStore, type ReactNode } from "react";
import { View } from "react-native";
import { getPaseoClient } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import {
  backgroundJobs,
  classify,
  serviceStatus,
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
import { markService } from "./background";
import { retryBackground } from "./data";
import { serviceLabel, type Job } from "../shared/services";
import { workspacePath } from "./creation";
import { RenameSession } from "./rename-workspace";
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

function BackgroundJobs({ agent }: { agent: A }) {
  const sizes = useSizes();
  const colors = useColors();
  const toast = useToast();
  const [saving, save] = useState("");
  const [error, fail] = useState("");
  const jobs = backgroundJobs(agent);
  const { id, hostId } = agent.ref;
  async function toggle(job: Job) {
    if (saving) return;
    save(job.key);
    fail("");
    try {
      if (await markService(getPaseoClient(hostId).agents, id, job)) {
        toast.show(
          job.service
            ? "靠港前会等待此作业完成"
            : "已标记为常驻服务，不影响靠港",
        );
      } else {
        fail("作业已变化，请核对后再试");
        retryBackground(hostId, id);
      }
    } catch {
      fail("未能保存标记，请重试");
    } finally {
      save("");
    }
  }

  if (jobs === undefined || jobs?.length === 0) return null;
  return (
    <>
      <Section icon="play" title="后台作业" />
      {jobs === null ? (
        <>
          <T size={sizes.secondary} muted lines={0}>
            暂时无法核对后台作业，星港会继续等待。
          </T>
          <Button
            small
            label="重新核对"
            on={() => retryBackground(hostId, id)}
          />
        </>
      ) : (
        <>
          {jobs.map((job) => {
            const action = job.service
              ? job.auto
                ? "等待此作业完成"
                : "取消常驻标记"
              : job.auto
                ? "恢复自动识别"
                : "标记为常驻服务";
            return (
              <View key={job.key} style={{ gap: 4, paddingVertical: 3 }}>
                <T size={sizes.control} bold lines={2}>
                  {job.title}
                </T>
                <T size={sizes.secondary} muted lines={0}>
                  {serviceLabel([job]) || "等待完成"} ·{" "}
                  {exactTime(job.startedAt)} 启动
                </T>
                {job.editable && (
                  <View style={{ ...wrap, justifyContent: "flex-start" }}>
                    <Button
                      small
                      label={saving === job.key ? "保存中…" : action}
                      help={action + " " + job.title}
                      disabled={!!saving}
                      on={() => void toggle(job)}
                    />
                  </View>
                )}
              </View>
            );
          })}
          {jobs.some((job) => job.editable) && (
            <T size={sizes.secondary} muted lines={0}>
              常驻服务不影响靠港。标记只对本次进程生效，不会停止它。
            </T>
          )}
          {!!error && (
            <T color={colors.statusDanger} size={sizes.secondary} lines={0}>
              {error}
            </T>
          )}
        </>
      )}
    </>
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
  const [panel, show] = useState<"archive" | "more" | "rename">();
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
      fail("归档失败" + (error instanceof Error ? error.message : ""));
    }
  }
  const state = classify(agent);
  const service = serviceStatus(agent);
  const active =
    state === "running" ||
    state === "input" ||
    state === "permission" ||
    agent.backgroundWork.count > 0 ||
    !!service;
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
      {panel === "rename" && (
        <TouchSheet title="重命名会话" close={() => toggle()}>
          <RenameSession agent={agent} close={() => toggle()} />
        </TouchSheet>
      )}
      {(panel === "archive" || panel === "more") && (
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
                    {service
                      ? service + "，归档可能中断服务和其他工作"
                      : "仍有待处理任务或请求 · 归档可能中断工作"}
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
                <BackgroundJobs agent={agent} />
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
                    label="重命名"
                    help={"重命名会话 " + name}
                    disabled={busy}
                    on={() => toggle("rename")}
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
