import React, { useMemo, useState } from "react";
import { View } from "react-native";
import { TouchSheet } from "./touch-sheet";
import { ActionRow } from "./action-row";
import { ArchiveWorkspace } from "./archive-workspace";
import type { CreationTarget } from "./create-panel";
import { projectless, projectLocations } from "./creation";
import { Entry, ProjectMark, Totals } from "./entry";
import { FieldOptions } from "./field-options";
import { Icon, Tool } from "./icons";
import type { Nav } from "./list";
import {
  hostLabel,
  move,
  sessionLocation,
  type Config,
  type Host,
} from "./model";
import { ProjectGrip, SessionGrip, type RowDrag } from "./row-drag";
import { RenameWorkspace } from "./rename-workspace";
import { SessionActions, actionSlot } from "./session";
import { projectWorkspaces, type SidebarLine } from "./sidebar";
import {
  Button,
  Panel,
  row,
  T,
  useColors,
  useSheetColors,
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
  moveRow,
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
  drag: RowDrag;
  collapse: (key: string) => void;
  // Set while a status tab narrows the list. Folding is then kept
  // for the moment only and never written to the saved layout.
  toggle?: (key: string) => void;
  // Moves a project or session to before the sibling at `slot`.
  moveRow: (key: string, slot: number) => void;
}) {
  const { n, parent, index, folded, current, showHost, nested } = line;
  const group = line.group ?? parent.key;
  const siblings = parent.children.length;
  const colors = useColors();
  const sheet = useSheetColors();
  const sizes = useSizes();
  const [hover, over] = useState(false);
  const [inside, enter] = useState(false);
  // The form open under a workspace row: its new name, or the archive check.
  const [panel, setPanel] = useState<"" | "actions" | "rename" | "archive">("");
  // Open while the user picks which host's project to edit in Paseo.
  const [choosing, setChoosing] = useState(false);
  const shown = c.rowFields[n.key] ?? c.fields[n.level];
  const agent = n.a;
  const project = n.level === "product";
  const plain = !manual && !edit;
  // Under host sections a project repeats per host, so it keeps its place.
  const grip =
    (project ? !line.section : !!agent) && siblings > 1 && plain && !toggle;
  const workspace = n.level === "folder" ? n.w : undefined;
  const expandable =
    !agent &&
    (n.total > 0 ||
      (project && c.workspaceView === "auto" && workspaceCount(n) > 1));
  const showFolders = () => pick(picker === n.key ? "" : n.key);
  // A project row can merge same-named projects from several hosts. Paseo
  // edits each one separately, on the host that owns it.
  const openSettings = nav.projectSettings;
  // Sessions with no project have no project page either.
  const scratch = project && projectless(projectWorkspaces(n));
  const locations = useMemo(
    () =>
      project && openSettings ? projectLocations(projectWorkspaces(n)) : [],
    [project, !!openSettings, n],
  );
  // The chooser closes by itself when a host leaves or the list is edited.
  const picking = choosing && plain && locations.length > 1;
  const editProject = () => {
    const single = locations.length === 1;
    setChoosing(!single && !picking);
    if (single) openSettings?.(locations[0].ref);
  };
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
  const touch = sizes.finger;
  const closePanel = () => setPanel("");
  const openActions = () => setPanel("actions");
  const createHere = () =>
    create(workspace ? { workspace, name: n.name } : { project: n });
  function hostCaption() {
    if (agent && (showHost || shown.includes("始终显示主机")))
      return hostLabel(hosts, agent.ref.hostId);
    if (workspace && showHost) return hostLabel(hosts, workspace.ref.hostId);
    // A host section already names the machine above its projects.
    if (
      !project ||
      line.section ||
      c.hostScopes.length === 1 ||
      hosts.length < 2
    )
      return;
    if (n.children.length === 1) return n.children[0].h?.label;
    if (toggle) return;
    if (touch && folded && !shown.includes("主机数"))
      return n.children.length + " 台主机";
  }
  function holdAction(details?: () => void) {
    if (!touch || !plain) return;
    if (agent) return details;
    if (toggle) return;
    if (project) return showFolders;
    if (workspace && !workspace.pending) return openActions;
  }
  const entry = (covered = false, details?: () => void) => (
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
      trailing={
        touch && !agent && plain ? (
          <Totals node={n} shown={shown} plain={!!toggle} />
        ) : undefined
      }
      onLongPress={holdAction(details)}
      bare={!agent}
      host={hostCaption()}
    />
  );
  // A mouse reveals the row's buttons on approach. A finger keeps the one it
  // needs most, so nothing depends on hovering.
  const revealed =
    sizes.finger || hover || inside || !!panel || picker === n.key || picking;
  const lifted = drag.hint?.source === n.key || drag.lifted === n.key;
  return (
    <View>
      {touch && project && index > 0 && !current && !drag.hint && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 0,
            left: sizes.hit + 2,
            right: 4,
            height: 1,
            backgroundColor: colors.border,
            opacity: 0.6,
          }}
        />
      )}
      {drag.hint?.group.id === group &&
        (drag.hint.slot === index ||
          (!project &&
            drag.hint.slot === siblings &&
            index === siblings - 1)) && (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              zIndex: 1,
              left: project ? 2 : sizes.finger ? 10 : 4,
              right: 2,
              ...(drag.hint.slot === index ? { top: 1 } : { bottom: -1 }),
              height: 2,
              borderRadius: 1,
              backgroundColor: colors.accent,
            }}
          />
        )}
      <View
        ref={grip ? (node) => drag.register(n.key, index, node) : undefined}
        collapsable={false}
        onPointerEnter={(event) =>
          over(event.nativeEvent.pointerType === "mouse")
        }
        onPointerLeave={() => over(false)}
        onFocus={() => enter(keyboardFocus())}
        onBlur={() => enter(false)}
        style={{
          opacity: lifted && drag.hint ? 0.55 : 1,
          marginLeft: project
            ? 0
            : touch
              ? nested
                ? 32
                : 12
              : nested
                ? 4 + sizes.indent
                : 4,
          borderRadius: sizes.radius,
          marginTop: project && index ? (touch ? 2 : 6) : 0,
          borderLeftWidth: touch ? 0 : 3,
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
            {(covered, details) => (
              <>
                {entry(covered, details)}
                {grip && <SessionGrip session={n} drag={drag} press={action} />}
              </>
            )}
          </SessionActions>
        ) : (
          <View style={{ ...row, gap: 0 }}>
            {grip ? (
              <ProjectGrip project={n} drag={drag} press={action} />
            ) : (
              project && (
                <View
                  style={{
                    width: touch ? sizes.hit : sizes.avatar + 8,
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
                      project || agent
                        ? moveRow(n.key, index + (i > 0 ? 2 : -1))
                        : save(move(c, parent, n, i))
                    }
                  />
                ))}
              </View>
            ) : null}
            {!agent && plain && (
              <>
                {revealed && (
                  <View style={{ ...row, gap: 0 }}>
                    {/* A status tab lists sessions for triage. It keeps the
                        one button that starts work and leaves out the ones
                        that rearrange the list. */}
                    {!toggle && (
                      <>
                        {project && (!touch || (expandable && !folded)) && (
                          <Tool
                            icon="folder"
                            label={"查看工作区 " + n.name}
                            selected={picker === n.key}
                            on={showFolders}
                          />
                        )}
                        {project && !touch && openSettings && !scratch && (
                          <Tool
                            icon="settings"
                            label={"项目设置 · " + n.name}
                            selected={picking}
                            expanded={
                              locations.length > 1 ? picking : undefined
                            }
                            disabled={!locations.length}
                            on={editProject}
                          />
                        )}
                        {touch && workspace && !workspace.pending && (
                          <Tool
                            icon="more"
                            label={"工作区操作 " + n.name}
                            selected={!!panel}
                            on={openActions}
                          />
                        )}
                        {!touch && workspace && !workspace.pending && (
                          <Tool
                            icon="edit"
                            label={"重命名工作区 " + n.name}
                            selected={panel === "rename"}
                            on={() =>
                              setPanel(panel === "rename" ? "" : "rename")
                            }
                          />
                        )}
                        {!touch && workspace && !workspace.pending && (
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
                      </>
                    )}
                    {(!touch || !workspace) && (
                      <Tool
                        icon="add"
                        label={(project ? "新建 · " : "新建会话 · ") + n.name}
                        disabled={workspace?.pending}
                        on={createHere}
                      />
                    )}
                  </View>
                )}
                {!touch && <Totals node={n} shown={shown} plain={!!toggle} />}
              </>
            )}
          </View>
        )}
      </View>
      {panel && workspace && plain && (
        <TouchSheet title="工作区" close={closePanel}>
          {panel === "actions" ? (
            <View style={{ gap: 4 }}>
              <T bold lines={3}>
                {n.name}
              </T>
              <T muted size={sizes.secondary} lines={3}>
                {hostLabel(hosts, workspace.ref.hostId)} · {workspace.directory}
              </T>
              <ActionRow
                label={"新建会话 · " + n.name}
                on={() => {
                  closePanel();
                  createHere();
                }}
              >
                <Icon name="add" color={sheet.accentText} />
                <T color={sheet.accentText}>新建会话</T>
              </ActionRow>
              <ActionRow
                label={"打开工作区 " + n.name}
                on={() => {
                  closePanel();
                  nav.folder(workspace);
                }}
              >
                <Icon name="open" color={sheet.foreground} />
                <T>打开工作区</T>
              </ActionRow>
              <ActionRow
                label={"重命名工作区 " + n.name}
                on={() => setPanel("rename")}
              >
                <Icon name="edit" color={sheet.foreground} />
                <T>重命名</T>
              </ActionRow>
              <View style={{ height: 1, backgroundColor: sheet.border }} />
              <ActionRow
                label={"归档工作区 " + n.name}
                on={() => setPanel("archive")}
              >
                <Icon name="archive" color={sheet.statusDanger} />
                <T color={sheet.statusDanger}>归档工作区</T>
              </ActionRow>
            </View>
          ) : panel === "rename" ? (
            <RenameWorkspace
              workspace={workspace}
              shown={n.name}
              close={closePanel}
            />
          ) : (
            <ArchiveWorkspace
              machine={hostLabel(hosts, workspace.ref.hostId)}
              workspace={workspace}
              shown={n.name}
              sessions={n.total}
              close={closePanel}
            />
          )}
        </TouchSheet>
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
      {picking && (
        <Panel>
          <View style={row}>
            <T flex bold size={sizes.control} lines={2}>
              项目设置 · {n.name}
            </T>
            <Tool
              icon="close"
              label="关闭项目设置"
              on={() => setChoosing(false)}
            />
          </View>
          {locations.map((location) => {
            const machine = hostLabel(hosts, location.ref.hostId);
            return (
              <ActionRow
                key={location.ref.key}
                label={"项目设置 " + machine + " · " + location.root}
                on={() => {
                  setChoosing(false);
                  openSettings?.(location.ref);
                }}
              >
                <Icon name="host" role="symbol" color={colors.accentText} />
                <View style={{ flex: 1 }}>
                  <T bold lines={2}>
                    {machine}
                  </T>
                  {location.name !== n.name && (
                    <T size={sizes.control}>{location.name}</T>
                  )}
                  <T size={sizes.secondary} muted lines={3}>
                    {location.root || location.name}
                  </T>
                </View>
                <Icon name="open" color={colors.foregroundMuted} />
              </ActionRow>
            );
          })}
        </Panel>
      )}
      {picker === n.key && project && (
        <TouchSheet title={"工作区 · " + n.name} close={() => pick("")}>
          <Workspaces
            project={n}
            hosts={hosts}
            fields={c.fields.folder}
            currentKey={nav.workspaceKey}
            close={() => pick("")}
            settings={
              openSettings &&
              ((ref) => {
                pick("");
                openSettings(ref);
              })
            }
            open={(workspace) => {
              pick("");
              nav.folder(workspace);
            }}
          />
        </TouchSheet>
      )}
    </View>
  );
}
