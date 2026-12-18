import React, { useEffect, useRef, useState } from "react";
import { AppState, Pressable, View, useWindowDimensions } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import {
  outcomes,
  periods,
  type ActivityCount,
  type Report,
  type Outcomes,
  type Period,
} from "../shared/outcomes";
import { Icon, Tool } from "./icons";
import { CardBoundary } from "./tower";
import { keyboardFocus, row, T, useInk, useSizes, wrap } from "./ui";
import { metrics, routes, type Metric } from "./voyage-art";
import { VoyageChart } from "./voyage-chart";
import { GitHubLink } from "./voyage-link";
import { amount, periodLink } from "./voyage-model";
import { TimingCard, WaitingCard } from "./voyage-stats";

function Counter({
  metric,
  count,
  select,
  selected,
}: {
  metric: Metric;
  count: number | undefined;
  select: () => void;
  selected: boolean;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const [focused, focus] = useState(false);
  const [hover, hovered] = useState(false);
  const route = routes[metric];
  const color = {
    commits: ink.trace,
    opened: ink.tones.待回答,
    merged: ink.tokens.output,
    issues: ink.tones.本轮结束,
  }[metric];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={route.name + " " + (count ?? "—") + " " + route.short}
      aria-expanded={selected}
      accessibilityState={{ expanded: selected, disabled: count === undefined }}
      onPress={select}
      disabled={count === undefined}
      onHoverIn={() => hovered(true)}
      onHoverOut={() => hovered(false)}
      onFocus={() => focus(keyboardFocus())}
      onBlur={() => focus(false)}
      style={({ pressed }) => ({
        flex: 1,
        minWidth: 0,
        minHeight: Math.max(65, sizes.hit),
        paddingVertical: 7,
        paddingHorizontal: 8,
        gap: 3,
        borderWidth: 1,
        borderColor: focused ? ink.paper : selected ? color : ink.edge,
        borderRadius: 11,
        backgroundColor:
          pressed || hover ? ink.hover : selected ? color + "16" : ink.panel,
        cursor: count === undefined ? "auto" : "pointer",
      })}
    >
      <View style={{ ...row, gap: 5 }}>
        <Icon name={route.icon} color={color} role="symbol" />
        <T
          flex
          bold
          lines={2}
          size={sizes.control}
          color={selected ? ink.paper : ink.soft}
        >
          {route.name}
        </T>
        {count !== undefined && (
          <Icon name={selected ? "down" : "right"} color={ink.soft} />
        )}
      </View>
      <View style={{ ...row, gap: 4, alignItems: "baseline" }}>
        <T
          tabular
          bold
          size={count !== undefined && count >= 100000 ? 19 : 24}
          color={selected ? color : ink.paper}
        >
          {count?.toLocaleString("en-US") ?? "—"}
        </T>
        {count !== undefined && (
          <T size={sizes.secondary} color={ink.soft}>
            {route.short}
          </T>
        )}
      </View>
    </Pressable>
  );
}

function Split({
  parts,
  unit,
  label,
}: {
  parts: { name: string; count: number; color: string }[];
  unit: string;
  label: string;
}) {
  const ink = useInk(),
    sizes = useSizes();
  const total = parts.reduce((n, p) => n + p.count, 0);
  return (
    <View role="group" aria-label={label} style={{ gap: 6 }}>
      <View style={{ ...wrap, columnGap: 16, rowGap: 4 }}>
        {parts.map(({ name, count, color }) => (
          <View key={name} style={{ ...row, gap: 5 }}>
            <View
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: color,
              }}
            />
            <T tabular bold color={ink.paper} size={sizes.control}>
              {name} {amount(count)} {unit}
            </T>
          </View>
        ))}
      </View>
      {total > 0 && (
        <View
          style={{
            flexDirection: "row",
            height: 6,
            borderRadius: 4,
            overflow: "hidden",
          }}
        >
          {parts.map(
            ({ name, count, color }) =>
              count > 0 && (
                <View
                  key={name}
                  style={{
                    flexGrow: count / total,
                    flexBasis: 0,
                    backgroundColor: color,
                  }}
                />
              ),
          )}
        </View>
      )}
    </View>
  );
}

function Detail({
  report,
  activity,
  days,
  metric,
  close,
  wide,
}: {
  report: Report;
  activity: ActivityCount;
  days: Period;
  metric: Metric;
  close: () => void;
  wide: boolean;
}) {
  const ink = useInk(),
    sizes = useSizes();
  const { breakdown } = activity;
  const { cohort } = report.flow;
  const route = routes[metric];
  return (
    <View
      role="group"
      aria-label={route.name + "详情"}
      style={{
        gap: 8,
        backgroundColor: ink.panel,
        padding: 10,
        borderRadius: 11,
      }}
    >
      <View style={row}>
        <T flex lines={5} color={ink.soft} size={sizes.control}>
          {route.detail}
        </T>
        <Tool icon="close" label="收起活动详情" on={close} />
      </View>
      <View style={{ flexDirection: wide ? "row" : "column", gap: 12 }}>
        <View
          style={{
            minWidth: 0,
            flex: wide ? 1 : undefined,
            justifyContent: "center",
          }}
        >
          {breakdown ? (
            <Split
              label="仓库分布"
              unit={route.unit}
              parts={[
                { name: "公开仓库", count: breakdown.public, color: ink.trace },
                {
                  name: "私有仓库",
                  count: breakdown.private,
                  color: ink.tones.本轮结束,
                },
              ]}
            />
          ) : (
            <T lines={2} size={sizes.control} color={ink.soft}>
              仓库分布暂不可用，请刷新重试
            </T>
          )}
        </View>
        {metric === "opened" && !!activity.total && (
          <View style={{ gap: 6, minWidth: 0, flex: wide ? 1 : undefined }}>
            <T size={sizes.control} color={ink.soft}>
              这 {amount(activity.total)} 项改动现在怎样了？
            </T>
            {cohort ? (
              <Split
                label="本期提出的改动去向"
                unit="项"
                parts={[
                  {
                    name: "已采纳",
                    count: cohort.merged,
                    color: ink.tones.本轮结束,
                  },
                  {
                    name: "尚未关闭",
                    count: cohort.open,
                    color: ink.tones.待回答,
                  },
                  {
                    name: "已关闭未采纳",
                    count: cohort.closed,
                    color: ink.tokens.output,
                  },
                ]}
              />
            ) : (
              <T size={sizes.control} color={ink.soft}>
                状态暂未对齐，请刷新重试
              </T>
            )}
          </View>
        )}
        <View style={{ alignSelf: wide ? "center" : "flex-start" }}>
          <GitHubLink
            label={"在 GitHub 查看" + route.name + "记录"}
            url={periodLink(report, days, metric)}
          >
            <T bold size={sizes.control} color={ink.trace}>
              在 GitHub 查看
            </T>
          </GitHubLink>
        </View>
      </View>
    </View>
  );
}

const errors = {
  missing: "GitHub CLI 未安装",
  login: "GitHub 未登录",
  failed: "GitHub 读取失败",
};

export function Voyage({ reveal }: { reveal: (height: number) => void }) {
  const ink = useInk();
  const sizes = useSizes();
  const { fontScale, height: viewport } = useWindowDimensions();
  const [width, resize] = useState(0);
  const [days, period] = useState<Period>("7");
  const [metric, select] = useState<Metric>();
  const height = useRef(0);
  const countersEnd = useRef(0);
  const [refresh, reload] = useState(0);
  const fetch = useRpc(outcomes);
  const [result, set] = useState<{ days: Period; row: Outcomes }>();
  const [busy, loading] = useState(true);
  useEffect(() => {
    let generation = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function read(force: boolean) {
      const run = ++generation;
      clearTimeout(timer);
      loading(true);
      const data = await fetch({ days, refresh: force }).catch(
        () => ({ status: "failed" }) as const,
      );
      if (generation !== run) return;
      set({ days, row: data });
      loading(false);
      if (data.status === "ready")
        timer = setTimeout(() => {
          if (AppState.currentState === "active") void read(false);
        }, 300_000);
    }
    void read(refresh > 0);
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void read(false);
    });
    return () => {
      generation++;
      clearTimeout(timer);
      listener.remove();
    };
  }, [days, refresh, fetch]);
  const report = result?.days === days ? result.row : undefined;
  const record = report?.status === "ready" ? report : undefined;
  const activity = metric && record?.[metric];
  const wide = width >= 930 * Math.max(1, fontScale);
  const medium = width >= 650 * Math.max(1, fontScale);
  const pair = width < (sizes.finger ? 580 : 520) * Math.max(1, fontScale);
  const groups = pair ? [metrics.slice(0, 2), metrics.slice(2)] : [metrics];
  const controls = (
    <View style={{ ...row, gap: 2 }}>
      {periods.map((value) => (
        <PeriodChoice
          key={value}
          days={value}
          selected={value === days}
          on={() => {
            if (days !== value) {
              reload(0);
              period(value);
            }
          }}
        />
      ))}
      <Tool
        icon="rotateRight"
        label="刷新 GitHub 成果"
        disabled={busy}
        on={() => reload((v) => v + 1)}
      />
    </View>
  );
  const title = (
    <View style={{ ...wrap, justifyContent: "space-between", rowGap: 3 }}>
      <View style={{ minWidth: Math.min(108, width / 3), flexShrink: 1 }}>
        <T bold size={18} color={ink.paper}>
          星辰大海
        </T>
        <T size={sizes.secondary} color={ink.soft}>
          {record ? "GitHub  @" + record.login : "GitHub"}
        </T>
      </View>
      {controls}
    </View>
  );
  const counters = (
    <View
      style={{ gap: 7 }}
      onLayout={(event) => {
        const box = event.nativeEvent.layout;
        countersEnd.current = box.y + box.height;
      }}
    >
      {groups.map((group, i) => (
        <View key={i} style={{ ...row, alignItems: "stretch", gap: 7 }}>
          {group.map((key) => (
            <Counter
              key={key}
              metric={key}
              count={record?.[key]?.total}
              select={() => {
                // In landscape the controls alone can fill the viewport.
                if (viewport < 500 && key !== metric)
                  reveal(height.current - countersEnd.current);
                else if (!activity) reveal(height.current);
                select(key === metric ? undefined : key);
              }}
              selected={!!record?.[key] && key === metric}
            />
          ))}
        </View>
      ))}
    </View>
  );
  return (
    <View
      role="region"
      aria-label="GitHub 成果"
      onLayout={(event) => {
        resize(event.nativeEvent.layout.width);
        height.current = event.nativeEvent.layout.height;
      }}
      style={{
        padding: sizes.finger ? 12 : 15,
        backgroundColor: ink.background,
        borderRadius: 16,
        borderColor: ink.edge,
        borderWidth: 1,
        gap: 12,
      }}
    >
      {title}
      {counters}
      {!record && (
        <View style={row}>
          <Icon name={report ? "warn" : "clock"} color={ink.soft} />
          <T flex lines={2} size={sizes.control} color={ink.soft}>
            {!report || report.status === "ready"
              ? "正在读取成果…"
              : errors[report.status]}
          </T>
        </View>
      )}
      {record && !record.commits && (
        <View style={row}>
          <Icon name="warn" color={ink.fuel.warning} />
          <T flex lines={2} size={sizes.control} color={ink.soft}>
            提交统计暂不可用，请刷新重试
          </T>
        </View>
      )}
      {record && activity && metric && (
        <Detail
          wide={wide}
          report={record}
          activity={activity}
          days={days}
          metric={metric}
          close={() => {
            if (viewport < 500) reveal(height.current);
            select(undefined);
          }}
        />
      )}
      {record && (
        <View
          style={{
            gap: 14,
            flexDirection: wide ? "row" : "column",
            alignItems: "stretch",
          }}
        >
          <View
            style={{
              flex: wide ? 1.55 : undefined,
              minWidth: 0,
              justifyContent: "center",
            }}
          >
            <CardBoundary name="采纳航线">
              <VoyageChart
                key={days + record.login}
                days={days}
                report={record}
                planet={activity && metric ? metric : "commits"}
              />
            </CardBoundary>
          </View>
          <View
            style={{
              flex: wide ? 1 : undefined,
              minWidth: 0,
              gap: 10,
              flexDirection: !wide && medium ? "row" : "column",
              justifyContent: "center",
            }}
          >
            <View
              style={{ minWidth: 0, flex: !wide && medium ? 1 : undefined }}
            >
              <TimingCard
                key={days + record.login + record.asOf}
                days={days}
                report={record}
              />
            </View>
            <View
              style={{ minWidth: 0, flex: !wide && medium ? 1 : undefined }}
            >
              <WaitingCard report={record} />
            </View>
          </View>
        </View>
      )}
    </View>
  );
}
function PeriodChoice({
  days,
  selected,
  on,
}: {
  days: Period;
  selected: boolean;
  on: () => void;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const [focused, focus] = useState(false);
  const [hover, highlight] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={"近 " + days + " 天"}
      accessibilityState={{ selected }}
      aria-pressed={selected}
      onPress={on}
      onHoverIn={() => highlight(true)}
      onHoverOut={() => highlight(false)}
      onFocus={() => focus(keyboardFocus())}
      onBlur={() => focus(false)}
      style={({ pressed }) => ({
        ...row,
        justifyContent: "center",
        paddingHorizontal: 6,
        minWidth: sizes.hit,
        minHeight: sizes.hit,
        cursor: "pointer",
        backgroundColor: selected
          ? ink.chip
          : pressed || hover
            ? ink.hover
            : undefined,
        borderRadius: 9,
        borderWidth: 1,
        borderColor: focused
          ? ink.paper
          : selected
            ? ink.chipEdge
            : "transparent",
      })}
    >
      <T
        bold={selected}
        tabular
        size={sizes.control}
        color={selected ? ink.trace : ink.soft}
      >
        {days} 天
      </T>
    </Pressable>
  );
}
