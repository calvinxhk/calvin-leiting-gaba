import React, { useState } from "react";
import { View } from "react-native";
import { ActionRow } from "./action-row";
import { ArchiveWorkspace } from "./archive-workspace";
import type { ProjectLocation } from "./creation";
import type { IconName } from "./design";
import { Icon } from "./icons";
import type { W } from "./model";
import { RenameWorkspace } from "./rename-workspace";
import { T, useColors, useSizes } from "./ui";

// The frame around a row's menu. A phone sheet already draws its own.
export function MenuFrame({ children }: { children: React.ReactNode }) {
  const colors = useColors();
  const sizes = useSizes();
  return (
    <View
      style={
        sizes.finger
          ? { gap: 4 }
          : {
              marginLeft: sizes.symbol + sizes.gap + 4,
              marginRight: 4,
              marginTop: 2,
              marginBottom: 6,
              padding: 5,
              gap: 1,
              borderRadius: sizes.radius + 2,
              backgroundColor: colors.surface1,
              borderWidth: 1,
              borderColor: colors.border,
            }
      }
    >
      {children}
    </View>
  );
}

export function MenuItem({
  icon,
  label,
  text,
  detail,
  danger = false,
  on,
}: {
  icon: IconName;
  label: string;
  text: string;
  detail?: string;
  danger?: boolean;
  on: () => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const color = danger ? colors.statusDanger : colors.foreground;
  return (
    <ActionRow label={label} on={on}>
      <Icon name={icon} color={danger ? color : colors.foregroundMuted} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T color={color}>{text}</T>
        {!!detail && (
          <T muted size={sizes.secondary} lines={2}>
            {detail}
          </T>
        )}
      </View>
    </ActionRow>
  );
}

export function MenuDivider() {
  return (
    <View
      style={{
        height: 1,
        marginVertical: 3,
        backgroundColor: useColors().border,
      }}
    />
  );
}

type LocationItems = {
  name: string;
  locations: ProjectLocation[];
  machine: (hostId: string) => string;
  open: (location: ProjectLocation) => void;
};

// A new workspace belongs to one host, so each host gets its own line.
export function NewWorkspaceItems({
  name,
  locations,
  machine,
  open,
}: LocationItems) {
  return locations.map((location) => {
    const host = machine(location.ref.hostId);
    const several = locations.length > 1;
    return (
      <MenuItem
        key={location.ref.key}
        icon="workspace"
        label={
          several
            ? "新建工作区 " + host + " · " + location.root
            : "新建工作区 · " + name
        }
        text={several ? "新建工作区 · " + host : "新建工作区"}
        on={() => open(location)}
      />
    );
  });
}

// Paseo edits a project once per host, so each host gets its own line.
export function ProjectSettingsItems({
  name,
  locations,
  machine,
  open,
}: LocationItems) {
  return locations.map((location) => {
    const host = machine(location.ref.hostId);
    const several = locations.length > 1;
    return (
      <MenuItem
        key={location.ref.key}
        icon="settings"
        label={
          several
            ? "项目设置 " + host + " · " + location.root
            : "项目设置 · " + name
        }
        text={several ? "项目设置 · " + host : "项目设置"}
        detail={several ? location.root || location.name : undefined}
        on={() => open(location)}
      />
    );
  });
}

// Everything one workspace offers. Rename and archive take the menu's place,
// so a row never has two panels open.
export function WorkspaceMenu({
  workspace,
  name,
  machine,
  sessions,
  create,
  open,
  close,
  children,
}: {
  workspace: W;
  name: string;
  machine: string;
  sessions: number;
  // Left out where the row beside the menu already does it.
  create?: () => void;
  open?: () => void;
  close: () => void;
  children?: React.ReactNode;
}) {
  const sizes = useSizes();
  const [form, setForm] = useState<"rename" | "archive">();
  if (form === "rename")
    return <RenameWorkspace workspace={workspace} shown={name} close={close} />;
  if (form === "archive")
    return (
      <ArchiveWorkspace
        machine={machine}
        workspace={workspace}
        shown={name}
        sessions={sessions}
        close={close}
      />
    );
  return (
    <MenuFrame>
      <View style={{ paddingHorizontal: 5, paddingVertical: 4, gap: 2 }}>
        {sizes.finger && (
          <T bold lines={3}>
            {name}
          </T>
        )}
        <T muted selectable size={sizes.secondary} lines={3}>
          {[machine, workspace.directory].filter(Boolean).join(" · ")}
        </T>
      </View>
      {create && (
        <MenuItem
          icon="add"
          label={"新建会话 · " + name}
          text="新建会话"
          on={create}
        />
      )}
      {open && (
        <MenuItem
          icon="open"
          label={"打开工作区 " + name}
          text="打开工作区"
          on={open}
        />
      )}
      {!workspace.pending && (
        <MenuItem
          icon="edit"
          label={"重命名工作区 " + name}
          text="重命名工作区"
          on={() => setForm("rename")}
        />
      )}
      {children}
      {!workspace.pending && (
        <>
          <MenuDivider />
          <MenuItem
            danger
            icon="archive"
            label={"归档工作区 " + name}
            text="归档工作区"
            on={() => setForm("archive")}
          />
        </>
      )}
    </MenuFrame>
  );
}
