import React, { useMemo, useState } from "react";
import { View } from "react-native";
import { getPaseoClient } from "@getpaseo/plugin/client";
import { TouchSheet } from "./touch-sheet";
import { ActionRow } from "./action-row";
import type { CreationTarget } from "./create-panel";
import { projectless, projectLocations } from "./creation";
import { Entry, SessionToggle, Totals, workspaceDetails } from "./entry";
import { ProjectMark } from "./project-icon";
import { FieldOptions } from "./field-options";
import { Icon, Tool } from "./icons";
import { InlineTitle, useInlineRename } from "./inline-title";
import type { Nav } from "./list";
import {
  folderTitle,
  hostLabel,
  move,
  title,
  sessionLocation,
  type Config,
  type Host,
  type W,
} from "./model";
import {
  carryProject,
  projectRename,
  renameProject,
  renameSession,
  renameWorkspace,
  sessionTitleLimit,
  titleLimit,
} from "./rename";
import { ProjectGrip, SessionGrip, type RowDrag } from "./row-drag";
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
import { WorkspaceMenu } from "./workspace-menu";
import { ProjectMenu } from "./workspaces";

export function SidebarItem({
  line,
  afterGroup,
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
  triage,
  moveRow,
}: {
  line: SidebarLine;
  // The row above is a session, so this one starts a new group.
  afterGroup: boolean;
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
  // A status tab narrows the list to sessions of one kind.
  triage: boolean;
  // Moves a project or session to before the sibling at `slot`.
  moveRow: (key: string, slot: number) => void;
}) {
  const { n, parent, index, folded, current, showHost, nested, home, opens } =
    line;
  const store = line.store ?? n.key;
  const group = line.group ?? parent.key;
  const siblings = parent.children.length;
  const colors = useColors();
  const sheet = useSheetColors();
  const sizes = useSizes();
  const [hover, over] = useState(false);
  const [inside, enter] = useState(false);
  const shown = c.rowFields[n.key] ?? c.fields[n.level];
  const agent = n.a;
  const project = n.level === "product";
  const plain = !manual && !edit;
  // Under host sections a project repeats per host, so it keeps its place.
  const grip =
    (project ? !line.section && n.total > 0 : !!agent && !line.signal) &&
    siblings > 1 &&
    plain &&
    !triage;
  const workspace = n.level === "folder" ? n.w : undefined;
  const expandable =
    !agent &&
    !opens &&
    (n.total > 0 ||
      (project && c.workspaceView === "auto" && workspaceCount(n) > 1));
  // One menu is open at a time. A project repeats under each host section.
  const menuKey = (line.section ? line.section + "|" : "") + n.key;
  const menuOpen = picker === menuKey;
  const closeMenu = () => pick("");
  const toggleMenu = () => pick(menuOpen ? "" : menuKey);
  // A project row can merge same-named projects from several hosts. Paseo
  // edits each one separately, on the host that owns it.
  const openSettings = nav.projectSettings;
  // Sessions with no project have no project page either.
  const scratch = project && projectless(projectWorkspaces(n));
  const locations = useMemo(
    () =>
      project && openSettings && !scratch
        ? projectLocations(projectWorkspaces(n))
        : [],
    [project, !!openSettings, scratch, n],
  );
  const places = project ? workspaceCount(n) : 0;
  // Several workspaces get rows of their own unless the list is kept flat.
  const listed = c.workspaceView === "auto" && places > 1;
  const hasMenu = project
    ? locations.length > 0 || (places > 0 && !listed)
    : !!workspace && !workspace.pending;
  const toggle = () => {
    if (saving) return;
    if (!folded && menuOpen) closeMenu();
    void save({ ...c, fold: { ...c.fold, [store]: !folded } }).then((saved) => {
      if (!saved || folded) return;
      collapse(n.key);
    });
  };
  const { editing, remember, start, stop } = useInlineRename(
    folded,
    saving,
    toggle,
  );
  const action = () => {
    if (agent) return nav.agent(agent);
    if (opens) return nav.folder((home ?? workspace)!);
    if (!expandable) return workspace ? nav.folder(workspace) : toggleMenu();
    remember();
    toggle();
  };
  const touch = sizes.finger;
  const [renamingHome, renameHome] = useState(false);
  const renamable =
    !touch && plain && !workspace?.pending && !(project && scratch);
  const original = agent
    ? title(agent)
    : workspace
      ? folderTitle(workspace)
      : n.name;
  async function rename(next: string) {
    if (agent)
      return renameSession(agent.ref, agent.workspace.id, next, getPaseoClient);
    if (workspace) return renameWorkspace(workspace.ref, next, getPaseoClient);
    const { grouped, projects } = projectRename(projectWorkspaces(n), c);
    const unfolded = { ...c, fold: { ...c.fold, [store]: folded } };
    // The new name is a new row, so its settings have to be there first.
    if (!(await save(carryProject(unfolded, n.name, next, grouped))))
      throw Error("设置没有保存");
    await Promise.all(
      projects.map((item) => renameProject(item, next, getPaseoClient)),
    );
  }
  const createHere = () =>
    create(workspace ? { place: { workspace } } : { project: n });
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
    if (triage) return;
    if (touch && folded && !shown.includes("主机数"))
      return n.children.length + " 台主机";
  }
  function holdAction(details?: () => void) {
    if (!touch || !plain) return;
    if (agent) return details;
    if (triage) return;
    if (hasMenu) return toggleMenu;
  }
  // The toggle at the end of the row carries the count itself.
  // An open project leaves its counts to the workspaces under it.
  const heading = project && c.workspaceView === "auto" && !opens;
  const badges = opens
    ? shown.filter((field) => field !== "会话数")
    : heading && !folded
      ? []
      : shown;
  function homeExtra(w: W) {
    return workspaceDetails(
      w,
      folderTitle(w),
      c.rowFields["w:" + w.ref.key] ?? c.fields.folder,
      c.collections[w.ref.key],
    );
  }
  const entry = (covered = false, details?: () => void) => (
    <Entry
      n={n}
      folded={folded}
      expandable={expandable}
      home={
        home && {
          name: folderTitle(home),
          extra: homeExtra(home),
          rename:
            !touch && plain && !home.pending
              ? () => {
                  closeMenu();
                  renameHome(true);
                }
              : undefined,
          editor:
            (renamingHome && !touch && plain && (
              <InlineTitle
                label={"工作区名称 " + folderTitle(home)}
                value={folderTitle(home)}
                size={sizes.control}
                limit={titleLimit}
                save={(next) => renameWorkspace(home.ref, next, getPaseoClient)}
                close={() => renameHome(false)}
              />
            )) ||
            undefined,
        }
      }
      isActive={current}
      slot={agent && plain ? actionSlot(sizes) : 0}
      covered={covered}
      creator={project ? c.projectCreators[n.key] : undefined}
      shown={shown}
      action={action}
      trailing={
        touch && !agent && plain ? (
          <Totals node={n} shown={badges} plain={triage} />
        ) : undefined
      }
      onLongPress={holdAction(details)}
      bare={!agent}
      host={hostCaption()}
      rename={
        renamable
          ? () => {
              closeMenu();
              start();
            }
          : undefined
      }
      editor={
        editing && renamable ? (
          <InlineTitle
            label={
              (agent ? "会话名称 " : workspace ? "工作区名称 " : "项目名称 ") +
              n.name
            }
            value={original}
            size={project ? sizes.project : sizes.title}
            limit={agent ? sessionTitleLimit : titleLimit}
            save={rename}
            close={stop}
          />
        ) : undefined
      }
    />
  );
  // A mouse reveals the row's buttons on approach. A finger keeps the one it
  // needs most, so nothing depends on hovering.
  const revealed = sizes.finger || hover || inside || menuOpen;
  const lifted = drag.hint?.source === n.key || drag.lifted === n.key;
  return (
    <View>
      {touch &&
        project &&
        !line.section &&
        index > 0 &&
        !current &&
        !drag.hint && (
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
          // More room after an open group than between the rows inside one.
          // In a zone each project has a card of its own to set it apart.
          marginTop:
            agent || !index || (project && line.section)
              ? 0
              : afterGroup
                ? 6
                : project
                  ? 4
                  : 2,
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
                    {(!touch || !workspace) && (
                      <Tool
                        icon="add"
                        label={(project ? "新建 · " : "新建会话 · ") + n.name}
                        disabled={workspace?.pending}
                        on={createHere}
                      />
                    )}
                    {/* A status tab lists sessions for triage, so it keeps
                        only the button that starts work. */}
                    {!triage &&
                      hasMenu &&
                      (!touch || !project || (expandable && !folded)) && (
                        <Tool
                          icon="more"
                          label={
                            (project ? "项目操作 " : "工作区操作 ") + n.name
                          }
                          selected={menuOpen}
                          expanded={menuOpen}
                          on={toggleMenu}
                        />
                      )}
                  </View>
                )}
                {!touch && <Totals node={n} shown={badges} plain={triage} />}
                {opens && n.total > 0 && (
                  <SessionToggle
                    name={n.name}
                    count={n.total}
                    counted={shown.includes("会话数")}
                    folded={folded}
                    on={toggle}
                  />
                )}
              </>
            )}
          </View>
        )}
      </View>
      {menuOpen && workspace && hasMenu && plain && !triage && (
        <TouchSheet title="工作区" close={closeMenu}>
          <WorkspaceMenu
            workspace={workspace}
            name={n.name}
            machine={hostLabel(hosts, workspace.ref.hostId)}
            sessions={n.total}
            create={
              touch
                ? () => {
                    closeMenu();
                    createHere();
                  }
                : undefined
            }
            open={() => {
              closeMenu();
              nav.folder(workspace);
            }}
            close={closeMenu}
          />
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
      {menuOpen && project && hasMenu && plain && !triage && (
        <TouchSheet title={"项目 · " + n.name} close={closeMenu}>
          <ProjectMenu
            project={n}
            listed={listed}
            hosts={hosts}
            fields={c.fields.folder}
            currentKey={nav.workspaceKey}
            locations={locations}
            settings={(location) => {
              closeMenu();
              openSettings?.(location.ref);
            }}
            open={(workspace) => {
              closeMenu();
              nav.folder(workspace);
            }}
            create={(location) => {
              closeMenu();
              create({ location });
            }}
            close={closeMenu}
          />
        </TouchSheet>
      )}
    </View>
  );
}
