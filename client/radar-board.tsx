import React, { useMemo, useState } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { ScrollView as SheetBody } from "@getpaseo/plugin/client/ui";
import { City } from "./city";
import { Icon } from "./icons";
import { AgeKeys, RadarControls } from "./radar-controls";
import {
  allFilters,
  type RadarData,
  type RadarFilter,
  type Source,
} from "./radar-data";
import { Flow } from "./radar-flow";
import { Dial } from "./radar-dial";
import { ProjectRadar } from "./radar-plot";
import { TouchSheet } from "./touch-sheet";
import {
  Button,
  keyboardFocus,
  row,
  Segmented,
  T,
  useColors,
  useSheetColors,
  useSizes,
  useInk,
} from "./ui";

export type Chart = "radar" | "links" | "city" | "fuel";
const sessionCharts = [
  { value: "radar", label: "会话雷达" },
  { value: "links", label: "项目连线" },
  { value: "city", label: "立体图" },
] as const;
const fuelChart = { value: "fuel", label: "燃料舱" } as const;
const charts = [...sessionCharts, fuelChart] as const;

const combinedCharts = [
  { value: "radar", label: "会话雷达" },
  { value: "city", label: "立体图" },
  fuelChart,
] as const;

type Props = {
  data: RadarData;
  filter: RadarFilter;
  change: (next: RadarFilter) => void;
  names: ReadonlyMap<string, string>;
  host: string;
  watch: (id: string) => void;
  phone: boolean;
  showResults: () => void;
  // The chosen instrument lives with the page, whose fuel strip also opens
  // the deck. A phone shows the deck in a sheet of its own.
  mode: Chart;
  show: (chart: Chart) => void;
  fuel: React.ReactNode;
};

function Preview({ data, open }: { data: RadarData; open: () => void }) {
  const ink = useInk();
  const sizes = useSizes();
  const [focused, focus] = useState(false);
  const [hot, hover] = useState(false);
  const projects = useMemo(
    () =>
      data.selected
        ? data.projects.filter(({ node }) => node.key === data.selected?.key)
        : data.projects.slice(0, 6),
    [data.projects, data.selected],
  );
  const title = data.selected?.name ?? data.projects.length + " 个项目";
  const description = "会话雷达 · " + title;
  const detail =
    "近 1h 活跃 " + data.recent + " · " + data.workspaceCount + " 工作区";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        "展开会话统计 · " +
        data.sessions.length +
        " 会话，" +
        title +
        "，" +
        detail
      }
      onPress={open}
      onFocus={() => focus(keyboardFocus())}
      onBlur={() => focus(false)}
      onHoverIn={() => hover(true)}
      onHoverOut={() => hover(false)}
      style={({ pressed }) => ({
        ...row,
        gap: 10,
        paddingLeft: 7,
        paddingRight: 11,
        paddingVertical: 5,
        borderRadius: 14,
        borderColor: focused ? ink.trace : ink.edge,
        borderWidth: 1,
        backgroundColor: hot ? ink.panel : ink.background,
        cursor: "pointer",
        opacity: pressed ? 0.84 : 1,
      })}
    >
      <Dial projects={projects} size={66} now={data.now} mini />
      <View style={{ flex: 1, gap: 3 }}>
        <T bold size={sizes.control} color={ink.paper} lines={2}>
          {description}
        </T>
        <T size={sizes.secondary} color={ink.soft} lines={2}>
          {detail}
        </T>
      </View>
      <Icon name="right" color={ink.trace} role="symbol" />
    </Pressable>
  );
}

export function RadarBoard({
  data,
  filter,
  change,
  host,
  names,
  watch,
  phone,
  showResults,
  mode: asked,
  show: setMode,
  fuel,
}: Props) {
  const ink = useInk();
  const sizes = useSizes();
  const colors = useColors();
  const sheetColors = useSheetColors();
  const { height, fontScale } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const mode = phone && asked === "fuel" ? "radar" : asked;
  const [source, by] = useState<Source>("主机");
  const [pageIndex, turnTo] = useState(0);
  const [width, measure] = useState(0);
  const [hover, peek] = useState("");
  // On wide monitors the project list, heat map and ribbons can share
  // one hover target. Both panes always refer to the same six projects.
  const roomy = !phone && width >= 1250 * Math.max(1, fontScale);
  const chart = roomy && mode === "links" ? "radar" : mode;
  // The deck spreads over the whole board.
  const beside = roomy && chart !== "fuel";
  const rightWidth = beside ? Math.floor((width - 12) * 0.34) : width;
  const leftWidth = beside ? width - rightWidth - 12 : width;
  const limit = chart === "city" && !beside ? (leftWidth >= 540 ? 9 : 4) : 6;
  const pages = Math.ceil(data.projects.length / limit);
  const index = data.projects.findIndex(
    ({ node }) => node.key === filter.project,
  );
  const page =
    index >= 0
      ? Math.floor(index / limit)
      : Math.max(0, Math.min(pageIndex, pages - 1));
  const projects = useMemo(
    () => data.projects.slice(page * limit, (page + 1) * limit),
    [data.projects, page, limit],
  );
  const project = data.selected?.key ?? "";
  const active = [
    host && names.get(host),
    data.selected?.name,
    filter.provider,
    filter.status,
    filter.age,
  ]
    .filter(Boolean)
    .join(" · ");
  function pick(key: string) {
    peek("");
    turnTo(page);
    change({ ...filter, project: key === project ? "" : key });
  }
  function go(next: number) {
    peek("");
    if (project) change({ ...filter, project: "" });
    turnTo(next);
  }
  const padding = width < 500 ? 10 : width < 680 ? 12 : 16;
  const inner = Math.max(0, Math.floor(leftWidth - 2 * padding - 2));
  const panel = {
    padding,
    gap: 8,
    backgroundColor: ink.background,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: ink.edge,
  };
  const condensed = width < 600 * fontScale;
  const rail =
    sizes.finger &&
    inner >= 248 * fontScale &&
    inner < 470 &&
    !!projects.length;
  const periods = {
    data,
    width: inner,
    rail,
    age: filter.age,
    pickAge: (age: string) => {
      turnTo(0);
      change({ ...filter, age: filter.age === age ? "" : age });
    },
  };
  const totals =
    "涉及 " +
    data.machineCount +
    " 台主机 · " +
    data.workspaceCount +
    " 个工作区 · " +
    data.providerCount +
    " 个提供方";
  const reset = () => {
    peek("");
    if (host) watch("");
    change(allFilters);
    turnTo(0);
  };
  const tabs = (
    <Segmented<Chart>
      label="统计图表"
      value={chart}
      options={phone ? sessionCharts : roomy ? combinedCharts : charts}
      change={(next) => {
        peek("");
        setMode(next);
        turnTo(0);
      }}
    />
  );
  const graph = (
    <View
      onLayout={(event) => measure(event.nativeEvent.layout.width)}
      style={{ gap: 10 }}
    >
      {!phone && (
        <View style={condensed ? { gap: 8 } : row}>
          <View
            style={{ ...row, flex: condensed ? undefined : 1, minWidth: 0 }}
          >
            <Icon name="overview" role="symbol" color={colors.accentText} />
            <T
              flex
              bold={!!active}
              muted={!active}
              size={sizes.control}
              lines={1}
            >
              {active
                ? active + " · " + data.sessions.length + " 个会话"
                : totals}
            </T>
            {!!active && <Button small label="清除筛选" on={reset} />}
          </View>
          <View
            style={
              condensed
                ? undefined
                : { width: roomy ? 300 : width < 645 ? 330 : 384 }
            }
          >
            {tabs}
          </View>
        </View>
      )}
      {!!inner && (
        <View style={beside ? { flexDirection: "row", gap: 12 } : undefined}>
          {chart === "radar" && (
            <View style={{ ...panel, width: leftWidth }}>
              {projects.length ? (
                <ProjectRadar
                  projects={projects}
                  now={data.now}
                  hover={hover}
                  peek={peek}
                  selected={project}
                  pick={pick}
                  age={filter.age}
                  pickCell={(key, age) => {
                    turnTo(page);
                    const clear = project === key && filter.age === age;
                    change({
                      ...filter,
                      project: clear ? "" : key,
                      age: clear ? "" : age,
                    });
                  }}
                  width={inner}
                  paged={pages > 1}
                  ageRail={rail && <AgeKeys {...periods} />}
                />
              ) : (
                <View
                  style={{ alignItems: "center", paddingVertical: 32, gap: 8 }}
                >
                  <Icon name="overview" color={ink.trace} role="symbol" />
                  <T color={ink.soft} lines={2}>
                    当前条件下没有会话，试试其他状态或时间。
                  </T>
                </View>
              )}
              {pages > 1 && !project && (
                <T size={sizes.secondary} color={ink.soft} lines={2}>
                  盘上为本组项目，状态和时间统计涵盖全部 {data.projects.length}{" "}
                  个项目。
                </T>
              )}
              <RadarControls
                {...periods}
                status={filter.status}
                pickStatus={(status) => {
                  turnTo(0);
                  change({
                    ...filter,
                    status: filter.status === status ? "" : status,
                  });
                }}
              />
            </View>
          )}
          {chart === "fuel" && (
            <View style={{ ...panel, width: leftWidth }}>{fuel}</View>
          )}
          {chart === "city" && (
            <View style={{ ...panel, width: leftWidth }}>
              <City
                projects={projects}
                width={inner}
                focus={project}
                paged={pages > 1}
                select={pick}
                hover={hover}
                peek={peek}
              />
            </View>
          )}
          {(chart === "links" || beside) && (
            <View style={{ ...panel, width: rightWidth }}>
              <Flow
                projects={projects}
                width={Math.max(1, Math.floor(rightWidth - 2 * padding - 2))}
                beside={beside}
                overProject={hover}
                highlight={peek}
                source={source}
                change={by}
                selected={project}
                choose={pick}
                names={names}
                host={host}
                provider={filter.provider}
                pickSource={(kind, id) => {
                  turnTo(0);
                  if (kind === "主机") watch(host === id ? "" : id);
                  else
                    change({
                      ...filter,
                      provider: filter.provider === id ? "" : id,
                    });
                }}
              />
            </View>
          )}
        </View>
      )}
      {pages > 1 && chart !== "fuel" && (
        <View style={{ ...row, justifyContent: "space-between" }}>
          <Button
            small
            label="上一组"
            disabled={!page}
            on={() => go(page - 1)}
          />
          <T muted size={sizes.secondary}>
            项目 {page + 1} / {pages}
          </T>
          <Button
            small
            label="下一组"
            disabled={page + 1 >= pages}
            on={() => go(page + 1)}
          />
        </View>
      )}
    </View>
  );
  if (!phone) return graph;
  // Short landscape sheets have too little room between two fixed bars.
  const short = height < Math.max(540, 440 * fontScale);
  const footer = (
    <View
      style={{
        borderTopColor: sheetColors.border,
        borderTopWidth: 1,
        paddingTop: 8,
        gap: 6,
      }}
    >
      <T muted size={sizes.secondary} lines={2}>
        {active || totals}
      </T>
      <View style={row}>
        <Button small label="清除筛选" disabled={!active} on={reset} />
        <Button
          fill
          selected
          label={"查看 " + data.sessions.length + " 个会话"}
          on={() => {
            setOpen(false);
            showResults();
          }}
        />
      </View>
    </View>
  );
  return (
    <>
      <Preview data={data} open={() => setOpen(true)} />
      {open && (
        <TouchSheet
          title="会话统计"
          scrollable={false}
          close={() => setOpen(false)}
        >
          {!short && tabs}
          <SheetBody
            key={mode}
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingBottom: 8, gap: 8 }}
          >
            {short && tabs}
            {graph}
            {short && footer}
          </SheetBody>
          {!short && footer}
        </TouchSheet>
      )}
    </>
  );
}
