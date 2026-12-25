import React, { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { ActionRow } from "./action-row";
import type { ProjectLocation } from "./creation";
import { ProjectMark } from "./project-icon";
import type { Machine } from "./hosts";
import { Icon, Tool, tooltip } from "./icons";
import {
  filterZones,
  placeLabel,
  samePlace,
  scratchName,
  zoneSize,
  type Place,
  type PlaceItem,
  type PlaceName,
  type PlaceProject,
  type PlaceZone,
} from "./places";
import {
  Button,
  Input,
  T,
  keyboardFocus,
  row,
  useColors,
  useSizes,
} from "./ui";
import { MachineTile } from "./machine-tile";
import { zonePaint } from "./zones";

// The nameplate of the place a draft is bound for, as its host wears it. With
// `change` it is also the way to pick another one.
export function PlacePlate({
  name,
  branch,
  machine,
  change,
  disabled = false,
}: {
  name: PlaceName;
  branch?: string;
  machine: Machine;
  change?: () => void;
  disabled?: boolean;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [hover, setHover] = useState(false);
  const [focused, focus] = useState(false);
  const paint = zonePaint(machine.tone, colors.dark);
  const content = (
    <>
      <MachineTile machine={machine} size={sizes.finger ? 36 : 30} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={sizes.secondary} color={paint.ink}>
          {machine.label}
        </T>
        <T bold lines={2}>
          {name.title}
        </T>
        {!!(name.detail || branch) && (
          <View style={{ ...row, gap: 5 }}>
            <Icon
              name={name.detail ? "workspace" : "branch"}
              role="secondary"
              color={colors.accentText}
            />
            <T medium size={sizes.control}>
              {name.detail || branch}
            </T>
            {!!name.detail && !!branch && (
              <T muted size={sizes.secondary}>
                {branch}
              </T>
            )}
          </View>
        )}
      </View>
      {change && <Icon name="down" color={colors.foregroundMuted} />}
    </>
  );
  const plate = {
    ...row,
    gap: 9,
    minHeight: sizes.finger ? 60 : 50,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: paint.strong,
    backgroundColor: paint.plate,
  };
  if (!change) return <View style={plate}>{content}</View>;
  const label = "更换位置 · " + placeLabel(name) + " · " + machine.label;
  return (
    <Pressable
      ref={tooltip(label)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={change}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      onFocus={() => focus(keyboardFocus())}
      onBlur={() => focus(false)}
      style={({ pressed }) => ({
        ...plate,
        cursor: disabled ? "auto" : "pointer",
        opacity: disabled ? 0.6 : pressed ? 0.75 : hover ? 0.9 : 1,
        boxShadow: focused ? "inset 0 0 0 2px " + paint.ink : undefined,
      })}
    >
      {content}
    </Pressable>
  );
}

function PlaceRow({
  item,
  project,
  machine,
  merged,
  chosen,
  on,
}: {
  item: PlaceItem;
  project: PlaceProject;
  machine: Machine;
  // The project has this one workspace, so they share a row.
  merged: boolean;
  chosen: boolean;
  on: () => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const { label, id, branch } = item;
  const note = [id, branch].filter(Boolean).join(" · ");
  return (
    <ActionRow
      fill
      label={
        "放到 " +
        [machine.label, project.name, label, id].filter(Boolean).join(" · ")
      }
      selected={chosen}
      on={on}
    >
      {merged && <ProjectMark project={project.project} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        {merged && (
          <T bold size={sizes.title}>
            {project.name}
          </T>
        )}
        <View style={{ ...row, gap: 5 }}>
          <Icon name="workspace" role="secondary" color={colors.accentText} />
          <T medium size={merged ? sizes.control : sizes.title}>
            {label}
          </T>
          {!!note && (
            <T muted size={sizes.secondary}>
              {note}
            </T>
          )}
        </View>
      </View>
      {chosen && <Icon name="check" color={colors.accentText} />}
    </ActionRow>
  );
}

// Every place on one page, arranged as the sidebar is, so a workspace is
// found where the eye already knows it to be.
export function PlacePicker({
  title,
  zones: all,
  single,
  place,
  choose,
  build,
  back,
  close,
}: {
  title: string;
  zones: PlaceZone[];
  // With one host there is nothing to tell apart.
  single: boolean;
  place?: Place;
  choose: (place: Place) => void;
  // Starts a new workspace in a project.
  build: (location: ProjectLocation) => void;
  // Returns to the draft that asked. Without one, the picker closes.
  back?: () => void;
  close: () => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [text, type] = useState("");
  // Set while choosing the project a new workspace goes to. That happens far
  // less often than choosing a workspace, so it waits behind one button.
  const [making, make] = useState(false);
  const homes = all.flatMap(({ projects }) =>
    projects.flatMap(({ location }) => location ?? []),
  );
  const zones = filterZones(all, text)
    .map((zone) =>
      making
        ? {
            ...zone,
            scratch: false,
            projects: zone.projects.filter(({ location }) => location),
          }
        : zone,
    )
    .filter(({ projects, scratch }) => projects.length || scratch);
  const leave = making ? () => make(false) : (back ?? close);
  // Enter takes the first match, once there is something to match.
  const first = text.trim() ? zones[0]?.projects[0] : undefined;
  const indent = sizes.avatar + 6 + sizes.gap;
  return (
    <View style={{ flex: 1, gap: 8 }}>
      <View style={{ ...row, paddingLeft: back ? 0 : 6 }}>
        {(making || back) && (
          <Tool
            icon="left"
            label={making ? "返回选择位置" : "返回新建会话"}
            on={leave}
          />
        )}
        <T bold flex>
          {making ? "新建工作区" : title}
        </T>
        {!making && homes.length > 0 && (
          <Button
            small
            quiet
            label="＋ 新工作区"
            on={() => (homes.length === 1 ? build(homes[0]) : make(true))}
          />
        )}
        {!making && !back && (
          <Tool icon="close" label="关闭选择位置" on={close} />
        )}
      </View>
      {zoneSize(all) > 8 && (
        <View style={{ flexShrink: 0 }}>
          <Input
            focus={!sizes.finger}
            label="查找位置"
            placeholder={making ? "查找项目" : "查找项目或工作区"}
            value={text}
            set={type}
            escape={leave}
            submit={() => {
              if (!first) return;
              if (!making) choose({ workspace: first.items[0].workspace });
              else if (first.location) build(first.location);
            }}
          />
        </View>
      )}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 12, paddingBottom: 12 }}
      >
        {!zones.length && (
          <View style={{ paddingHorizontal: 6, paddingVertical: 10 }}>
            <T muted size={sizes.control} lines={2}>
              {text.trim() ? "没有找到" : "暂无可用工作区"}
            </T>
          </View>
        )}
        {zones.map(({ machine, projects, scratch }) => {
          const paint = zonePaint(machine.tone, colors.dark);
          const loose: Place = { scratch: machine.serverId };
          const body = (
            <>
              {projects.map((project) => {
                const { key, name, location, items } = project;
                const merged = items.length === 1;
                if (making)
                  return (
                    <ActionRow
                      key={key}
                      label={"新建工作区 " + machine.label + " · " + name}
                      on={() => location && build(location)}
                    >
                      <ProjectMark project={project.project} />
                      <T bold flex>
                        {name}
                      </T>
                      <Icon name="right" color={colors.foregroundMuted} />
                    </ActionRow>
                  );
                const rows = items.map((item) => (
                  <PlaceRow
                    key={item.workspace.ref.key}
                    item={item}
                    project={project}
                    machine={machine}
                    merged={merged}
                    chosen={samePlace(place, { workspace: item.workspace })}
                    on={() => choose({ workspace: item.workspace })}
                  />
                ));
                if (merged)
                  return (
                    <View key={key} style={row}>
                      {rows}
                    </View>
                  );
                return (
                  <View key={key}>
                    <View
                      style={{ ...row, paddingLeft: 6, minHeight: sizes.hit }}
                    >
                      <ProjectMark project={project.project} />
                      <T bold flex size={sizes.title}>
                        {name}
                      </T>
                    </View>
                    <View style={{ paddingLeft: indent }}>
                      {rows.map((item) => (
                        <View key={item.key} style={{ flexDirection: "row" }}>
                          {item}
                        </View>
                      ))}
                    </View>
                  </View>
                );
              })}
              {scratch && (
                <View
                  style={{
                    marginTop: projects.length ? 4 : 0,
                    paddingTop: projects.length ? 4 : 0,
                    borderTopWidth: projects.length ? 1 : 0,
                    borderColor: colors.border,
                  }}
                >
                  <ActionRow
                    label={scratchName + " · " + machine.label}
                    selected={samePlace(place, loose)}
                    on={() => choose(loose)}
                  >
                    <View
                      style={{ width: sizes.avatar + 6, alignItems: "center" }}
                    >
                      <Icon
                        name="edit"
                        role="symbol"
                        color={colors.foregroundMuted}
                      />
                    </View>
                    <T flex>{scratchName}</T>
                    {samePlace(place, loose) && (
                      <Icon name="check" color={colors.accentText} />
                    )}
                  </ActionRow>
                </View>
              )}
            </>
          );
          if (single) return <View key={machine.serverId}>{body}</View>;
          return (
            <View
              key={machine.serverId}
              style={{
                borderWidth: 1,
                borderColor: paint.edge,
                borderRadius: 13,
                backgroundColor: colors.surface1,
                overflow: "hidden",
              }}
            >
              <View
                style={{
                  ...row,
                  gap: 8,
                  minHeight: sizes.finger ? 42 : 34,
                  paddingHorizontal: 12,
                  backgroundColor: paint.plate,
                }}
              >
                <MachineTile machine={machine} size={22} />
                <T bold flex color={paint.ink}>
                  {machine.label}
                </T>
              </View>
              <View style={{ padding: 5 }}>{body}</View>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}
