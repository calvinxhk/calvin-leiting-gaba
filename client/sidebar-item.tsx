import React, { useState } from "react";
import { View } from "react-native";
import { ArchiveWorkspace } from "./archive-workspace";
import type { CreationTarget } from "./create-panel";
import { Entry, ProjectMark, Totals } from "./entry";
import { FieldOptions } from "./field-options";
import { Tool } from "./icons";
import type { Nav } from "./list";
import {
  hostLabel,
  move,
  sessionLocation,
  type Config,
  type Host,
} from "./model";
import { ProjectGrip, type useProjectDrag } from "./project-drag";
import { RenameWorkspace } from "./rename-workspace";
import { SessionActions, actionSlot } from "./session";
import type { SidebarLine } from "./sidebar";
import {
  Button,
  Panel,
  row,
  T,
  useColors,
  useSizes,
  keyboardFocus,
} from "./ui";
import { workspaceCount } from "./workspace-info";
import { Workspaces } from "./workspaces";

export function SidebarItem({
  line,
  config: c,
  nav,
  hosts,
  saving,
  save,
  edit,
  manual,
  picker,
  pick,
  target,
  choose,
  create,
  drag,
  collapse,
  toggle,
  moveProject,
}: {
  line: SidebarLine;
  config: Config;
  nav: Nav;
  hosts: readonly Host[];
  saving: boolean;
  save: (config: Config) => Promise<boolean>;
  edit: boolean;
  manual: boolean;
  picker: string;
  pick: (value: string) => void;
  target: string;
  choose: (value: string) => void;
  create: (intent: CreationTarget) => void;
  drag: ReturnType<typeof useProjectDrag>;
  collapse: (key: string) => void;
  // Set while a status tab narrows the list. Folding is then kept
  // for the moment only and never written to the saved layout.
  toggle?: (key: string) => void;
  moveProject: (key: string, slot: number) => void;
}) {
  const { n, parent, index, folded, current, showHost, nested } = line;
  const colors = useColors();
  const sizes = useSizes();
  const [hover, over] = useState(false);
  const [inside, enter] = useState(false);
  // The form open under a workspace row: its new name, or the archive check.
  const [panel, setPanel] = useState<"" | "rename" | "archive">("");
  const shown = c.rowFields[n.key] ?? c.fields[n.level];
  const agent = n.a;
  const project = n.level === "product";
  const plain = !manual && !edit;
  const grip = project && parent.children.length > 1 && plain && !toggle;
  const workspace = n.level === "folder" ? n.w : undefined;
  const expandable =
    !agent &&
    (n.total > 0 ||
      (project && c.workspaceView === "auto" && workspaceCount(n) > 1));
  const showFolders = () => pick(picker === n.key ? "" : n.key);
  const action = () => {
    if (agent) return nav.agent(agent);
    if (!expandable) return workspace ? nav.folder(workspace) : showFolders();
    if (toggle) return toggle(n.key);
    if (saving) return;
    if (!folded && picker === n.key) pick("");
    void save({ ...c, fold: { ...c.fold, [n.key]: !folded } }).then((saved) => {
      if (!saved || folded) return;
      collapse(n.key);
    });
  };
  const entry = (covered = false) => (
    <Entry
      n={n}
      folded={folded}
      expandable={expandable}
      isActive={current}
      slot={agent && plain ? actionSlot(sizes) : 0}
      covered={covered}
      creator={project ? c.projectCreators[n.key] : undefined}
      shown={shown}
      action={action}
      bare={!agent}
      host={
        (showHost || shown.includes("始终显示主机")) && agent
          ? hostLabel(hosts, agent.ref.hostId)
          : showHost && workspace
            ? hostLabel(hosts, workspace.ref.hostId)
            : project &&
                !toggle &&
                !c.hostScope &&
                hosts.length > 1 &&
                n.children.length === 1
              ? n.children[0].h?.label
              : undefined
      }
    />
  );
  // A mouse reveals the row's buttons on approach. A finger keeps the one it
  // needs most, so nothing depends on hovering.
  const revealed =
    sizes.finger || hover || inside || !!panel || picker === n.key;
  const lifted = drag.hint?.source === n.key || drag.lifted === n.key;
  return (
    <View>
      {project && drag.hint?.slot === index && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 2,
            right: 2,
            top: 1,
            height: 2,
            borderRadius: 1,
            backgroundColor: colors.accent,
          }}
        />
      )}
      <View
        ref={project ? (node) => drag.register(n.key, node) : undefined}
        collapsable={false}
        onPointerEnter={() => over(true)}
        onPointerLeave={() => over(false)}
        onFocus={() => enter(keyboardFocus())}
        onBlur={() => enter(false)}
        style={{
          opacity: lifted && drag.hint ? 0.55 : 1,
          marginLeft: project ? 0 : nested ? 4 + sizes.indent : 4,
          borderRadius: sizes.radius,
          marginTop: project && index ? 6 : 0,
          borderLeftWidth: 3,
          borderLeftColor: current ? colors.accent : "transparent",
          backgroundColor: current
            ? colors.selection
            : lifted || (!agent && (hover || inside))
              ? colors.surface2
              : undefined,
        }}
      >
        {agent && plain ? (
          <SessionActions
            agent={agent}
            name={n.name}
            current={current}
            location={sessionLocation(n, c)}
            host={hostLabel(hosts, agent.ref.hostId)}
            openWorkspace={() => nav.folder({ ref: agent.workspace })}
          >
            {entry}
          </SessionActions>
        ) : (
          <View style={{ ...row, gap: 0 }}>
            {grip ? (
              <ProjectGrip project={n} drag={drag} press={action} />
            ) : (
              project && (
                <View
                  style={{
                    width: sizes.avatar + 8,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <ProjectMark project={n} />
                </View>
              )
            )}
            {entry()}
            {edit ? (
              <Button
                small
                label="字段"
                help={"设置字段 " + n.name}
                selected={target === n.key}
                on={() => choose(target === n.key ? "" : n.key)}
              />
            ) : manual ? (
              <View style={{ ...row, gap: 0 }}>
                {[-1, 1].map((i) => (
                  <Tool
                    key={i}
                    icon={i === 1 ? "lower" : "up"}
                    label={(i === 1 ? "下移" : "上移") + n.name}
                    disabled={!parent.children[index + i] || saving}
                    on={() =>
                      project
                        ? moveProject(n.key, index + (i > 0 ? 2 : -1))
                        : save(move(c, parent, n, i))
                    }
                  />
                ))}
              </View>
            ) : null}
            {!agent && plain && (
              <>
                {revealed && !toggle && (
                  <View style={{ ...row, gap: 0 }}>
                    {project &&
                      (!sizes.finger ||
                        !folded ||
                        !n.total ||
                        picker === n.key) && (
                        <Tool
                          icon="folder"
                          label={"查看工作区 " + n.name}
                          selected={picker === n.key}
                          on={showFolders}
                        />
                      )}
                    {workspace && !workspace.pending && (
                      <Tool
                        icon="edit"
                        label={"重命名工作区 " + n.name}
                        selected={panel === "rename"}
                        on={() => setPanel(panel === "rename" ? "" : "rename")}
                      />
                    )}
                    {workspace && !workspace.pending && (
                      <Tool
                        icon="archive"
                        label={"归档工作区 " + n.name}
                        selected={panel === "archive"}
                        on={() =>
                          setPanel(panel === "archive" ? "" : "archive")
                        }
                      />
                    )}
                    {workspace && !!n.total && !sizes.finger && (
                      <Tool
                        icon="open"
                        label={"打开工作区 " + n.name}
                        on={() => nav.folder(workspace)}
                      />
                    )}
                    <Tool
                      icon="add"
                      label={(project ? "新建 · " : "新建会话 · ") + n.name}
                      disabled={workspace?.pending}
                      on={() =>
                        create(
                          workspace
                            ? { workspace, name: n.name }
                            : { project: n },
                        )
                      }
                    />
                  </View>
                )}
                <Totals node={n} shown={shown} plain={!!toggle} />
              </>
            )}
          </View>
        )}
      </View>
      {panel === "rename" && workspace && plain && (
        <View style={{ marginLeft: 4 }}>
          <RenameWorkspace
            workspace={workspace}
            shown={n.name}
            close={() => setPanel("")}
          />
        </View>
      )}
      {panel === "archive" && workspace && plain && (
        <View style={{ marginLeft: 4 }}>
          <ArchiveWorkspace
            machine={hostLabel(hosts, workspace.ref.hostId)}
            workspace={workspace}
            shown={n.name}
            sessions={n.total}
            close={() => setPanel("")}
          />
        </View>
      )}
      {edit && target === n.key && (
        <Panel>
          <T size={sizes.control} bold>
            只调整「{n.name}」
          </T>
          <FieldOptions
            level={n.level}
            selected={shown}
            disabled={saving}
            change={(next) =>
              save({
                ...c,
                rowFields: { ...c.rowFields, [n.key]: next },
              })
            }
          />
          <Button
            small
            label="恢复层级默认"
            on={() => {
              const next = { ...c.rowFields };
              delete next[n.key];
              save({ ...c, rowFields: next });
            }}
          />
        </Panel>
      )}
      {picker === n.key && project && (
        <Workspaces
          project={n}
          hosts={hosts}
          fields={c.fields.folder}
          currentKey={nav.workspaceKey}
          close={() => pick("")}
          open={(workspace) => {
            pick("");
            nav.folder(workspace);
          }}
        />
      )}
    </View>
  );
}
