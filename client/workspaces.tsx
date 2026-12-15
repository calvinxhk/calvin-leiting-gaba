import React, { useState } from "react";
import { Pressable, View } from "react-native";
import {
  shortWorkspaceId,
  hostLabel,
  type Host,
  type NodeRow,
  type W,
} from "./model";
import {
  workspaceCount,
  workspaceGroups,
  type WorkspaceItem,
} from "./workspace-info";
import { Icon, Tool, tooltip } from "./icons";
import { activity } from "./time";
import { projectLocations } from "./creation";
import { ArchiveWorkspace } from "./archive-workspace";
import { RenameWorkspace } from "./rename-workspace";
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
  const [panel, setPanel] = useState<"" | "rename" | "archive">("");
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
          <>
            <Tool
              icon="edit"
              label={"重命名工作区 " + label}
              selected={panel === "rename"}
              on={() => setPanel(panel === "rename" ? "" : "rename")}
            />
            <Tool
              icon="archive"
              label={"归档工作区 " + label}
              selected={panel === "archive"}
              on={() => setPanel(panel === "archive" ? "" : "archive")}
            />
          </>
        )}
      </View>
      {panel === "rename" && (
        <RenameWorkspace
          workspace={workspace}
          shown={label}
          close={() => setPanel("")}
        />
      )}
      {panel === "archive" && (
        <ArchiveWorkspace
          machine={machine}
          workspace={workspace}
          shown={label}
          sessions={sessions}
          close={() => setPanel("")}
        />
      )}
    </View>
  );
}

export function Workspaces({
  project,
  hosts,
  fields,
  currentKey,
  close,
  open,
  settings,
}: {
  project: NodeRow;
  hosts: readonly Host[];
  fields: string[];
  currentKey?: string;
  close: () => void;
  open: (workspace: W) => void;
  settings?: (project: NonNullable<W["project"]>) => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const groups = workspaceGroups(project);
  // One settings button per Paseo project, on the first place it appears.
  const listed = new Set<string>();
  const owners = groups.map(({ items }) =>
    projectLocations(items.map((item) => item.workspace)).filter(({ ref }) => {
      if (listed.has(ref.key)) return false;
      listed.add(ref.key);
      return true;
    }),
  );
  return (
    <View
      style={{
        marginTop: 4,
        marginBottom: 6,
        padding: 8,
        gap: 5,
        borderRadius: sizes.radius,
        backgroundColor: colors.surface0,
        borderWidth: 1,
        borderColor: colors.border,
      }}
    >
      <View style={{ ...row, paddingLeft: 4 }}>
        <T bold flex size={sizes.control} lines={2}>
          {workspaceCount(project)} 个工作区
          {fields.includes("会话数") ? " · " + project.total + " 个会话" : ""}
        </T>
        {!sizes.finger && (
          <Tool icon="close" label="关闭工作区列表" on={close} />
        )}
      </View>
      {groups.map(({ key, hostId, directory, items }, place) => {
        const machine = hostLabel(hosts, hostId);
        const names = new Map<string, number>();
        for (const item of items)
          names.set(item.label, (names.get(item.label) ?? 0) + 1);
        return (
          <View key={key} style={{ gap: 2 }}>
            <View
              style={{
                padding: 7,
                borderRadius: 6,
                gap: 3,
                backgroundColor: colors.surface2,
              }}
            >
              <View style={row}>
                <Icon name="host" color={colors.foregroundMuted} />
                <T flex bold size={sizes.secondary}>
                  {machine}
                </T>
                {settings &&
                  owners[place].map((owner) => (
                    <Tool
                      key={owner.ref.key}
                      icon="settings"
                      label={["项目设置", machine, owner.name || owner.root]
                        .filter(Boolean)
                        .join(" · ")}
                      on={() => settings(owner.ref)}
                    />
                  ))}
              </View>
              <View
                style={{ ...row, alignItems: "flex-start" }}
                ref={tooltip(directory)}
              >
                <View style={{ paddingTop: 2 }}>
                  <Icon name="folder" color={colors.foregroundMuted} />
                </View>
                <T flex selectable size={sizes.secondary} lines={4}>
                  {directory || "目录待同步"}
                </T>
              </View>
            </View>
            {items.map((item, index) => (
              <View
                key={item.workspace.ref.key}
                style={{
                  borderTopWidth: index ? 1 : 0,
                  borderTopColor: colors.border,
                }}
              >
                <WorkspaceLink
                  item={item}
                  machine={machine}
                  fields={fields}
                  duplicate={(names.get(item.label) ?? 0) > 1}
                  current={item.workspace.ref.key === currentKey}
                  hasSessions={project.total > 0}
                  open={open}
                />
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
}
