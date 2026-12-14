import React, { useState } from "react";
import { ScrollView, View } from "react-native";
import { ActionRow } from "./action-row";
import { projectLocations, resolveWorkspace } from "./creation";
import { Icon, Tool } from "./icons";
import { NewSession } from "./new-session";
import {
  hostLabel,
  shortWorkspaceId,
  type A,
  type Host,
  type NodeRow,
  type W,
} from "./model";
import type { Nav } from "./list";
import { workspaceGroups } from "./workspace-info";
import { row, T, useColors, useSizes } from "./ui";

export type CreationTarget =
  { project: NodeRow } | { workspace: W; name: string };

export function CreatePanel({
  intent,
  hosts,
  ws,
  scope,
  agents,
  nav,
  close,
}: {
  intent: CreationTarget;
  hosts: readonly Host[];
  ws: W[];
  scope: string;
  agents: A[];
  nav: Nav;
  close: () => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [choice, choose] = useState("workspace" in intent ? intent : undefined);
  const [error, fail] = useState("");
  const available = (workspace: W) =>
    resolveWorkspace(workspace, hosts, ws, scope);
  if (choice)
    return (
      <NewSession
        target={choice.workspace}
        label={choice.name}
        machine={hostLabel(hosts, choice.workspace.ref.hostId)}
        available={!!available(choice.workspace)}
        agents={agents}
        open={(agent) => {
          nav.agent(agent);
          close();
        }}
        openWorkspace={() => {
          nav.folder(choice.workspace);
          close();
        }}
        close={close}
      />
    );
  if (!("project" in intent)) return null;
  const items = workspaceGroups(intent.project)
    .flatMap((group) => group.items)
    .filter((item) => available(item.workspace));
  const locations = projectLocations(
    items.map((item) => available(item.workspace)!),
  );
  return (
    <View style={{ flex: 1, gap: 6 }}>
      <View style={{ ...row, paddingLeft: 6 }}>
        <T bold flex lines={2}>
          {intent.project.name}
        </T>
        <Tool icon="close" label="关闭新建菜单" on={close} />
      </View>
      <ScrollView contentContainerStyle={{ gap: 6 }}>
        {locations.length > 0 && (
          <>
            <T size={sizes.control} bold>
              新建工作区
            </T>
            <T size={sizes.secondary} muted lines={3}>
              选择主机和项目，进入 Paseo 选择目录或 Git 工作树。
            </T>
            {locations.map((location) => {
              const name = hostLabel(hosts, location.ref.hostId);
              return (
                <ActionRow
                  key={location.ref.key}
                  label={"新建工作区 " + name + " · " + location.root}
                  on={() => {
                    try {
                      if (!nav.newWorkspace) throw Error();
                      nav.newWorkspace(location.ref);
                      close();
                    } catch {
                      fail("无法打开新建页面，请检查主机和项目。");
                    }
                  }}
                >
                  <Icon name="host" role="symbol" color={colors.accentText} />
                  <View style={{ flex: 1 }}>
                    <T bold lines={2}>
                      {name}
                    </T>
                    {location.name !== intent.project.name && (
                      <T size={sizes.control}>{location.name}</T>
                    )}
                    <T size={sizes.secondary} muted lines={4}>
                      {location.root || location.name}
                    </T>
                  </View>
                  <Icon name="open" color={colors.foregroundMuted} />
                </ActionRow>
              );
            })}
          </>
        )}
        {!!error && (
          <T size={sizes.control} color={colors.statusDanger} lines={3}>
            {error}
          </T>
        )}
        <View
          style={{
            borderTopWidth: 1,
            borderColor: colors.border,
            paddingTop: 10,
          }}
        >
          <T size={sizes.control} bold>
            在已有工作区新建会话
          </T>
        </View>
        {items.length === 0 && (
          <T muted size={sizes.control} lines={4}>
            没有可用的工作区，请先检查主机连接和同步状态。
          </T>
        )}
        {items.map(({ workspace, label }) => {
          const machine = hostLabel(hosts, workspace.ref.hostId);
          return (
            <ActionRow
              key={workspace.ref.key}
              label={
                "新建会话 " + machine + " · " + label + " · " + workspace.ref.id
              }
              on={() => choose({ workspace, name: label })}
            >
              <Icon name="workspace" role="symbol" color={colors.accentText} />
              <View style={{ flex: 1, gap: 2 }}>
                <T bold size={sizes.control} lines={2}>
                  {label}
                </T>
                <T size={sizes.secondary} lines={2}>
                  {machine} · #{shortWorkspaceId(workspace.ref.id)}
                </T>
                <T muted size={sizes.secondary} lines={4}>
                  {[workspace.branch, workspace.directory]
                    .filter(Boolean)
                    .join(" · ")}
                </T>
              </View>
              <Icon name="right" color={colors.foregroundMuted} />
            </ActionRow>
          );
        })}
      </ScrollView>
    </View>
  );
}
