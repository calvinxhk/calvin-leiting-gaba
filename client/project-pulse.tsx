import React, { useMemo, useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { busiestProject, projectSessions, type Pulse } from "./foresight";
import { Icon } from "./icons";
import { folderTitle, type A, type NodeRow } from "./model";
import { signal, signals } from "./signals";
import { stageLabels, type Focus } from "./stages";
import { Card, Heading, Mix, TowerLine } from "./tower";
import { Button, Segmented, T, row, wrap, useInk, useSizes } from "./ui";
import { span } from "./usage";

type SessionNav = {
  names: ReadonlyMap<string, string>;
  open: (agent: A) => void;
};

const pageSize = 6;
const stages = (["all", "need", "running", "finished"] as const).map(
  (value) => ({ value, label: value === "all" ? "全部" : stageLabels[value] }),
);

// The project row and the planet both open this list. Only look up and sort
// sessions while it is open, and always navigate with the original host ref.
export function ProjectSessions({
  project,
  names,
  open,
}: SessionNav & { project: NodeRow }) {
  const ink = useInk();
  const sizes = useSizes();
  const [focus, filter] = useState<Focus>("all");
  const [limit, extend] = useState(pageSize);
  const sessions = useMemo(
    () => projectSessions(project, focus),
    [project, focus],
  );
  return (
    <View
      role="region"
      aria-label={project.name + " 的会话"}
      style={{ gap: 5 }}
    >
      <Segmented
        mode="buttons"
        label={project.name + " 的会话状态"}
        options={stages}
        value={focus}
        change={(next) => {
          filter(next);
          extend(pageSize);
        }}
      />
      {!sessions.length && (
        <T size={sizes.control} color={ink.soft}>
          暂无{stageLabels[focus]}会话
        </T>
      )}
      {sessions.slice(0, limit).map((item) => {
        const agent = item.a!;
        const state = signal(item);
        const location = [
          names.get(agent.ref.hostId) ?? agent.ref.hostId,
          item.w && folderTitle(item.w),
          agent.provider,
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <TowerLine
            key={item.key}
            label={["打开会话 " + item.name, state, location].join(" · ")}
            on={() => open(agent)}
          >
            <View style={row}>
              <T flex bold lines={2} color={ink.paper}>
                {item.name}
              </T>
              <T size={sizes.secondary} color={ink.tones[state]}>
                {state}
              </T>
              <Icon name="open" color={ink.trace} />
            </View>
            <T lines={2} size={sizes.secondary} color={ink.soft}>
              {location}
            </T>
          </TowerLine>
        );
      })}
      {sessions.length > limit && (
        <Button
          small
          quiet
          label={"更多会话 · 还有 " + (sessions.length - limit) + " 个"}
          on={() => extend(limit + pageSize)}
        />
      )}
    </View>
  );
}

function since(age: number | undefined) {
  if (age === undefined) return "时间未知";
  return age < 60_000 ? "刚刚" : span(age) + "前";
}

function ProjectRow({
  item,
  busiest,
  width,
  names,
  open,
}: SessionNav & { item: Pulse; busiest: boolean; width: number }) {
  const ink = useInk();
  const sizes = useSizes();
  const [expanded, toggle] = useState(false);
  // Keep the project name readable when the four counts gain digits.
  const extra = Math.max(0, String(item.total).length - 2) * 4 * sizes.control;
  const single = width >= 660 + extra;
  const compact = width < (sizes.finger ? 560 : 470) + extra;
  const figures = [
    item.need ? "待应答 " + item.need : "",
    item.running ? "航行中 " + item.running : "",
    "近 1 小时 " + item.hour,
    "共 " + item.total,
  ].filter(Boolean);
  const label = [
    item.name,
    figures.join("，"),
    item.hosts + " 台主机",
    "最后活动 " + since(item.latest),
    expanded ? "收起会话" : "查看会话",
  ].join(" · ");
  const last = (
    <T tabular size={sizes.secondary} color={ink.soft}>
      {since(item.latest)}
    </T>
  );
  const facts = (
    <View style={{ ...wrap, columnGap: compact ? 6 : 10, rowGap: 2 }}>
      {!!item.need && (
        <T tabular bold size={sizes.control} color={ink.tones.待回答}>
          待应答 {item.need}
        </T>
      )}
      {!!item.running && (
        <T tabular size={sizes.control} color={ink.tones.执行中}>
          航行中 {item.running}
        </T>
      )}
      <T tabular size={sizes.control} color={ink.soft}>
        近 1 小时 {item.hour} · 共 {item.total}
      </T>
      {!compact && last}
    </View>
  );
  const mix = <Mix parts={item.parts} total={item.total} />;
  return (
    <View style={{ gap: 6 }}>
      <TowerLine label={label} on={() => toggle(!expanded)} expanded={expanded}>
        <View
          style={{ ...row, gap: 8, paddingVertical: compact || single ? 0 : 4 }}
        >
          <View style={{ ...row, flex: 1, minWidth: 0 }}>
            <View style={{ flexShrink: 1, minWidth: 0 }}>
              <T bold lines={single ? 1 : 2} color={ink.paper}>
                {item.name}
              </T>
            </View>
            {busiest && (
              <T size={sizes.secondary} color={ink.trace}>
                最活跃
              </T>
            )}
            {item.quiet && (
              <T size={sizes.secondary} color={ink.soft}>
                沉寂
              </T>
            )}
          </View>
          {single && <View style={{ width: 128 }}>{mix}</View>}
          {compact ? last : facts}
          <Icon name={expanded ? "down" : "right"} color={ink.trace} />
        </View>
        {compact && facts}
        {!single && mix}
      </TowerLine>
      {expanded && (
        <ProjectSessions project={item.project} names={names} open={open} />
      )}
    </View>
  );
}

export function PulseCard({
  rows,
  empty,
  names,
  open,
}: SessionNav & { rows: Pulse[]; empty: string }) {
  const ink = useInk();
  const sizes = useSizes();
  const [all, expand] = useState(false);
  const [width, measure] = useState(0);
  const { fontScale } = useWindowDimensions();
  const visible = all ? rows : rows.slice(0, pageSize);
  const busiest = busiestProject(rows);
  return (
    <Card label="项目动向">
      <Heading name="项目动向">
        <T tabular size={sizes.control} color={ink.trace}>
          {rows.length} 个项目
        </T>
      </Heading>
      {!rows.length && (
        <T lines={3} size={sizes.control} color={ink.soft}>
          {empty}
        </T>
      )}
      <View
        onLayout={(event) => measure(event.nativeEvent.layout.width)}
        style={{ gap: sizes.finger ? 6 : 8 }}
      >
        {visible.map((item) => (
          <ProjectRow
            key={item.key}
            item={item}
            busiest={item === busiest}
            width={width / Math.max(1, fontScale)}
            names={names}
            open={open}
          />
        ))}
      </View>
      {rows.length > pageSize && (
        <View style={row}>
          <Button
            small
            quiet
            label={all ? "收起项目" : "显示全部 " + rows.length + " 个项目"}
            on={() => expand(!all)}
          />
        </View>
      )}
      {!!rows.length && (
        <View style={{ ...wrap, columnGap: 12, rowGap: 4 }}>
          {signals.map((name) => (
            <View key={name} style={{ ...row, gap: 5 }}>
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: ink.tones[name],
                }}
              />
              <T size={sizes.secondary} color={ink.soft}>
                {name}
              </T>
            </View>
          ))}
        </View>
      )}
    </Card>
  );
}
