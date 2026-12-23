import React, { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { ActionRow } from "./action-row";
import {
  createdWorkspace,
  projectless,
  projectLocations,
  resolveWorkspace,
  scratchHosts,
  type ProjectLocation,
} from "./creation";
import { Icon, Tool } from "./icons";
import { NewSession } from "./new-session";
import { NewWorkspace } from "./new-workspace";
import {
  hostLabel,
  shortWorkspaceId,
  type A,
  type Host,
  type NodeRow,
  type W,
} from "./model";
import type { Nav } from "./list";
import { projectWorkspaces } from "./sidebar";
import { recentWorkspaces, workspaceGroups } from "./workspace-info";
import { row, T, useColors, useSizes } from "./ui";

export type CreationTarget =
  | { project: NodeRow }
  | { workspace: W; name: string }
  // No place chosen yet: offer recent workspaces, then every project.
  | { projects: NodeRow[] };

export function CreatePanel({
  intent,
  hosts,
  ws,
  scopes,
  agents,
  nav,
  close,
}: {
  intent: CreationTarget;
  hosts: readonly Host[];
  ws: W[];
  scopes: readonly string[];
  agents: A[];
  nav: Nav;
  close: () => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [choice, choose] = useState("workspace" in intent ? intent : undefined);
  const [error, fail] = useState("");
  const [picked, pickProject] = useState<NodeRow>();
  const [place, choosePlace] = useState<ProjectLocation>();
  const [made, setMade] = useState<{ id: string; title: string }>();
  const places = scratchHosts(hosts, scopes);
  // Prefer the host the user is on, then the one at the top of the list.
  const nearest = (ids: (string | undefined)[]) =>
    ids.find((id) => places.some((host) => host.serverId === id)) ??
    places[0]?.serverId;
  // The group of sessions with no project has nothing else to offer.
  const [scratch, startScratch] = useState(() =>
    "project" in intent && projectless(projectWorkspaces(intent.project))
      ? nearest([
          ...(intent.project.children.length > 1 ? [nav.currentHostId] : []),
          ...intent.project.children.map((node) => node.h?.serverId),
        ])
      : undefined,
  );
  const available = (workspace: W) =>
    resolveWorkspace(workspace, hosts, ws, scopes);
  // Once the new workspace reaches the list, go straight on to its first
  // session, which the user may name after the task at hand.
  useEffect(() => {
    if (!place || !made || choice) return;
    const workspace = createdWorkspace(ws, place.ref.hostId, made.id);
    if (workspace) choose({ workspace, name: made.title.trim() });
  }, [ws, place, made, choice]);
  const openNative = (location: ProjectLocation) => {
    try {
      if (!nav.newWorkspace) throw Error();
      nav.newWorkspace(location.ref);
      close();
    } catch {
      fail("新建页面不可用");
    }
  };
  if (scratch)
    return (
      <NewSession
        hostId={scratch}
        places={hosts
          .filter((host) => host.serverId === scratch || places.includes(host))
          .map((host) => ({
            id: host.serverId,
            label: hostLabel(hosts, host.serverId),
          }))}
        move={startScratch}
        label="从头开始"
        machine={hostLabel(hosts, scratch)}
        available={places.some((host) => host.serverId === scratch)}
        agents={agents}
        open={(agent) => {
          nav.agent(agent);
          close();
        }}
        openWorkspace={(id) => {
          const workspace = createdWorkspace(ws, scratch, id);
          if (!workspace) return;
          nav.folder(workspace);
          close();
        }}
        close={close}
      />
    );
  if (choice)
    return (
      <NewSession
        target={choice.workspace}
        hostId={choice.workspace.ref.hostId}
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
  if (place)
    return (
      <NewWorkspace
        location={place}
        machine={hostLabel(hosts, place.ref.hostId)}
        available={hosts.some(
          (host) =>
            host.serverId === place.ref.hostId && host.status === "online",
        )}
        created={!!made}
        done={(id, title) => setMade({ id, title })}
        openNative={nav.newWorkspace ? () => openNative(place) : undefined}
        close={close}
      />
    );
  if ("projects" in intent && !picked) {
    const recent = recentWorkspaces(intent.projects)
      .filter((item) => available(item.workspace))
      .slice(0, 5);
    return (
      <View style={{ flex: 1, gap: 6 }}>
        <View style={{ ...row, paddingLeft: 6 }}>
          <T bold flex>
            选择位置
          </T>
          <Tool icon="close" label="关闭新建菜单" on={close} />
        </View>
        <ScrollView contentContainerStyle={{ gap: 6, paddingBottom: 10 }}>
          {places.length > 0 && (
            <ActionRow
              label="从头开始 · 不选项目"
              on={() => startScratch(nearest([nav.currentHostId]))}
            >
              <Icon name="edit" role="symbol" color={colors.accentText} />
              <View style={{ flex: 1, gap: 2 }}>
                <T bold size={sizes.control}>
                  从头开始
                </T>
                <T muted size={sizes.secondary}>
                  不选项目
                </T>
              </View>
              <Icon name="right" color={colors.foregroundMuted} />
            </ActionRow>
          )}
          {recent.length > 0 && (
            <T size={sizes.control} bold>
              最近的工作区
            </T>
          )}
          {recent.map(({ workspace, label, project }) => {
            const machine = hostLabel(hosts, workspace.ref.hostId);
            return (
              <ActionRow
                key={workspace.ref.key}
                label={
                  "新建会话 " +
                  machine +
                  " · " +
                  label +
                  " · " +
                  workspace.ref.id
                }
                on={() => choose({ workspace, name: label })}
              >
                <Icon
                  name="workspace"
                  role="symbol"
                  color={colors.accentText}
                />
                <View style={{ flex: 1, gap: 2 }}>
                  <T bold size={sizes.control} lines={2}>
                    {label}
                  </T>
                  <T muted size={sizes.secondary} lines={2}>
                    {project} · {machine}
                  </T>
                </View>
                <Icon name="right" color={colors.foregroundMuted} />
              </ActionRow>
            );
          })}
          <T size={sizes.control} bold>
            全部项目
          </T>
          {intent.projects.length === 0 && (
            <T muted size={sizes.control}>
              暂无可见项目
            </T>
          )}
          {intent.projects.map((project) => (
            <ActionRow
              key={project.key}
              label={"选择项目 " + project.name}
              on={() =>
                projectless(projectWorkspaces(project))
                  ? startScratch(
                      nearest([
                        nav.currentHostId,
                        ...project.children.map((node) => node.h?.serverId),
                      ]),
                    )
                  : pickProject(project)
              }
            >
              <Icon name="product" role="symbol" color={colors.accentText} />
              <T flex size={sizes.control} lines={2}>
                {project.name}
              </T>
              <Icon name="right" color={colors.foregroundMuted} />
            </ActionRow>
          ))}
        </ScrollView>
      </View>
    );
  }
  const project = "project" in intent ? intent.project : picked;
  if (!project) return null;
  const items = workspaceGroups(project)
    .flatMap((group) => group.items)
    .filter((item) => available(item.workspace));
  const locations = projectLocations(
    items.map((item) => available(item.workspace)!),
  );
  return (
    <View style={{ flex: 1, gap: 6 }}>
      <View style={{ ...row, paddingLeft: picked ? 0 : 6 }}>
        {picked && (
          <Tool
            icon="left"
            label="返回选择位置"
            on={() => {
              fail("");
              pickProject(undefined);
            }}
          />
        )}
        <T bold flex lines={2}>
          {project.name}
        </T>
        <Tool icon="close" label="关闭新建菜单" on={close} />
      </View>
      <ScrollView contentContainerStyle={{ gap: 6 }}>
        {locations.length > 0 && (
          <>
            <T size={sizes.control} bold>
              新建工作区
            </T>
            {locations.map((location) => {
              const name = hostLabel(hosts, location.ref.hostId);
              return (
                <ActionRow
                  key={location.ref.key}
                  label={"新建工作区 " + name + " · " + location.root}
                  on={() => choosePlace(location)}
                >
                  <Icon name="host" role="symbol" color={colors.accentText} />
                  <View style={{ flex: 1 }}>
                    <T bold lines={2}>
                      {name}
                    </T>
                    {location.name !== project.name && (
                      <T size={sizes.control}>{location.name}</T>
                    )}
                    <T size={sizes.secondary} muted lines={4}>
                      {location.root || location.name}
                    </T>
                  </View>
                  <Icon name="right" color={colors.foregroundMuted} />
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
            暂无可用工作区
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
