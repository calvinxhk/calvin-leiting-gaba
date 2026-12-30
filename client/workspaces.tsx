import React, { useState } from "react";
import { Pressable, View } from "react-native";
import {
  shortWorkspaceId,
  hostLabel,
  type Host,
  type NodeRow,
  type W,
} from "./model";
import { workspaceGroups, type WorkspaceItem } from "./workspace-info";
import { Icon, Tool, tooltip } from "./icons";
import { RenameForm } from "./rename-workspace";
import { titleLimit } from "./rename";
import { activity } from "./time";
import type { ProjectLocation } from "./creation";
import {
  MenuDivider,
  MenuFrame,
  MenuItem,
  WorkspaceMenu,
  NewWorkspaceItems,
  ProjectSettingsItems,
} from "./workspace-menu";
import { T, row, useColors, useSizes, keyboardFocus } from "./ui";

function WorkspaceLink({
  item,
  machine,
  fields,
  duplicate,
  current,
  hasSessions,
  open,
}: {
  item: WorkspaceItem;
  machine: string;
  fields: string[];
  duplicate: boolean;
  current: boolean;
  hasSessions: boolean;
  open: (workspace: W) => void;
}) {
  const { workspace, label, sessions, collection } = item;
  const colors = useColors();
  const sizes = useSizes();
  const [hovered, hover] = useState(false);
  const [focused, focus] = useState(false);
  const { ref } = workspace;
  const prompt = activity(workspace.lastPromptAt);
  const values: Record<string, string | undefined | null> = {
    分支: workspace.branch,
    标签: workspace.labels.join("、"),
    置顶: workspace.pinnedAt ? "已置顶" : null,
    状态: workspace.indicatorLabel,
    会话数: hasSessions ? sessions + " 会话" : null,
    最近提问: prompt ? "最近提问 " + prompt : null,
    原项目: workspace.projectDisplayName
      ? "原项目 " + workspace.projectDisplayName
      : null,
    "工作区 ID": ref.id,
  };
  const details = [
    current && "当前",
    machine,
    collection && "集合 " + collection,
    ...fields.map((field) => values[field]),
    duplicate &&
      !fields.includes("工作区 ID") &&
      "#" + shortWorkspaceId(ref.id),
  ]
    .filter(Boolean)
    .join(" · ");
  const help =
    "打开工作区 " +
    label +
    " · " +
    machine +
    " · " +
    workspace.directory +
    " · " +
    ref.id;
  const highlighted = hovered || focused;
  const [menu, setMenu] = useState(false);
  return (
    <View>
      <View style={{ ...row, gap: 0 }}>
        <Pressable
          ref={tooltip(help)}
          accessibilityRole="button"
          accessibilityLabel={help}
          accessibilityState={{ selected: current }}
          onHoverIn={() => hover(true)}
          onHoverOut={() => hover(false)}
          onFocus={() => focus(keyboardFocus())}
          onBlur={() => focus(false)}
          onPress={() => open(workspace)}
          style={({ pressed }) => ({
            ...row,
            flex: 1,
            minWidth: 0,
            cursor: "pointer",
            minHeight: sizes.row,
            borderRadius: sizes.radius,
            backgroundColor: highlighted
              ? colors.surface2
              : current
                ? colors.selection
                : undefined,
            paddingVertical: 7,
            paddingHorizontal: 6,
            opacity: pressed ? 0.65 : 1,
          })}
        >
          <Icon name="workspace" role="symbol" color={colors.accentText} />
          <View style={{ flex: 1, gap: 2 }}>
            <T size={sizes.control} bold lines={2}>
              {label}
            </T>
            {!!details && (
              <T muted size={sizes.secondary} lines={4}>
                {details}
              </T>
            )}
          </View>
          <Icon
            name="open"
            color={highlighted ? colors.accentText : colors.foregroundMuted}
          />
        </Pressable>
        {!workspace.pending && (
          <Tool
            icon="more"
            label={"工作区操作 " + label}
            selected={menu}
            expanded={menu}
            on={() => setMenu(!menu)}
          />
        )}
      </View>
      {menu && (
        <WorkspaceMenu
          workspace={workspace}
          name={label}
          machine={machine}
          sessions={sessions}
          close={() => setMenu(false)}
        />
      )}
    </View>
  );
}

// What a project's … button opens. Workspaces that have rows of their own in
// the sidebar are not repeated here: `listed` says whether they do.
export function ProjectMenu({
  project,
  listed,
  hosts,
  fields,
  currentKey,
  locations,
  rename,
  settings,
  open,
  create,
  close,
}: {
  project: NodeRow;
  listed: boolean;
  hosts: readonly Host[];
  fields: string[];
  currentKey?: string;
  locations: ProjectLocation[];
  rename?: { save: (value: string) => Promise<string | null>; detail: string };
  settings: (location: ProjectLocation) => void;
  open: (workspace: W) => void;
  create: (location: ProjectLocation) => void;
  close: () => void;
}) {
  const [editing, edit] = useState(false);
  if (editing && rename)
    return (
      <RenameForm
        heading="重命名项目"
        detail={rename.detail}
        placeholder="项目名称"
        current={project.name}
        shown={project.name}
        limit={titleLimit}
        rename={rename.save}
        close={close}
      />
    );
  const machine = (hostId: string) => hostLabel(hosts, hostId);
  const items = workspaceGroups(project).flatMap((group) => group.items);
  const projectSettings = (
    <>
      <NewWorkspaceItems
        name={project.name}
        locations={locations}
        machine={machine}
        open={create}
      />
      {rename && (
        <MenuItem
          icon="edit"
          label={"重命名项目 " + project.name}
          text="重命名项目"
          on={() => edit(true)}
        />
      )}
      <ProjectSettingsItems
        name={project.name}
        locations={locations}
        machine={machine}
        open={settings}
      />
    </>
  );
  if (items.length === 1) {
    const [{ workspace, label, sessions }] = items;
    return (
      <WorkspaceMenu
        workspace={workspace}
        name={label}
        machine={machine(workspace.ref.hostId)}
        sessions={sessions}
        open={() => open(workspace)}
        close={close}
      >
        {projectSettings}
      </WorkspaceMenu>
    );
  }
  const names = new Map<string, number>();
  for (const { label } of items) names.set(label, (names.get(label) ?? 0) + 1);
  return (
    <MenuFrame>
      {!listed &&
        items.map((item) => (
          <WorkspaceLink
            key={item.workspace.ref.key}
            item={item}
            machine={machine(item.workspace.ref.hostId)}
            fields={fields}
            duplicate={(names.get(item.label) ?? 0) > 1}
            current={item.workspace.ref.key === currentKey}
            hasSessions={project.total > 0}
            open={open}
          />
        ))}
      {!listed && locations.length > 0 && <MenuDivider />}
      {projectSettings}
    </MenuFrame>
  );
}
