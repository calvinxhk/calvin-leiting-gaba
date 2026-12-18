import React, { memo, useEffect, useRef, useState } from "react";
import {
  Animated,
  AppState,
  Easing,
  Platform,
  Pressable,
  View,
  useWindowDimensions,
} from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import { Icon as Graphic } from "@getpaseo/plugin/client/ui";
import {
  outcomes,
  periods,
  type ActivityCount,
  type Outcomes,
  type Period,
} from "../shared/outcomes";
import { Icon, Tool } from "./icons";
import { CardBoundary } from "./tower";
import {
  keyboardFocus,
  row,
  T,
  useColors,
  useInk,
  useMotion,
  useSizes,
  wrap,
} from "./ui";
import {
  beacon,
  flightPoint,
  metrics,
  milestone,
  routes,
  sceneArt,
  sceneHeight,
  sceneWidth,
  shuttle,
  type Metric,
} from "./voyage-art";

const native = Platform.OS !== "web";
const stops = Array.from({ length: 21 }, (_, i) => i / 20);
const path = stops.map(flightPoint);
const checkpoints = [0.25, 0.5, 0.75];

// Keep the moving layers independent of the tower's session and usage feeds.
const Flight = memo(function Flight({
  metric,
  progress,
}: {
  metric: Metric;
  progress: number;
}) {
  const [width, resize] = useState(0);
  const { dark } = useColors();
  const motion = useMotion();
  const [travel] = useState(() => new Animated.Value(0));
  const [phase] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!motion) return;
    const drift = Animated.loop(
      Animated.timing(phase, {
        toValue: 1,
        duration: 6400,
        easing: Easing.linear,
        useNativeDriver: native,
        isInteraction: false,
      }),
    );
    drift.start();
    return () => drift.stop();
  }, [motion, phase]);
  useEffect(() => {
    if (!motion) return;
    travel.setValue(0);
    const launch = Animated.timing(travel, {
      toValue: progress,
      duration: 950 + progress * 950,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: native,
      isInteraction: false,
    });
    launch.start();
    return () => launch.stop();
  }, [metric, progress, motion, travel]);
  const unit = width / sceneWidth;
  const size = Math.max(45, unit * 74);
  const point = flightPoint(progress);
  const destination = routes[metric].planet;
  const x = motion
    ? travel.interpolate({
        inputRange: stops,
        outputRange: path.map((p) => p.x * unit),
      })
    : point.x * unit;
  const y = motion
    ? travel.interpolate({
        inputRange: stops,
        outputRange: path.map((p) => p.y * unit),
      })
    : point.y * unit;
  const angle = motion
    ? travel.interpolate({
        inputRange: stops,
        outputRange: path.map((p) => p.angle + "deg"),
      })
    : point.angle + "deg";
  return (
    <View
      role="img"
      aria-label={destination + "航线"}
      testID="flight"
      onLayout={(event) => resize(event.nativeEvent.layout.width)}
      style={{
        width: "100%",
        aspectRatio: sceneWidth / sceneHeight,
        overflow: "hidden",
        borderRadius: 12,
        backgroundColor: dark ? "#122443" : "#93BBEB",
      }}
    >
      {!!width && (
        <>
          <View
            style={{
              position: "absolute",
              top: -(width - sceneHeight * unit) / 2,
              left: 0,
            }}
          >
            <Graphic icon={sceneArt(dark, metric)} size={width} color="#fff" />
          </View>
          {motion && (
            <>
              <Animated.View
                style={{
                  position: "absolute",
                  left: width * 0.63,
                  top: 0,
                  width: width * 0.12,
                  height: 1.6,
                  borderRadius: 2,
                  backgroundColor: "#ffefd9",
                  opacity: phase.interpolate({
                    inputRange: [0, 0.11, 0.17, 0.29, 1],
                    outputRange: [0, 0, 1, 0, 0],
                  }),
                  transform: [
                    {
                      translateX: phase.interpolate({
                        inputRange: [0, 0.11, 0.29, 1],
                        outputRange: [0, 0, -width * 0.31, -width * 0.31],
                      }),
                    },
                    {
                      translateY: phase.interpolate({
                        inputRange: [0, 0.11, 0.29, 1],
                        outputRange: [0, 0, unit * 88, unit * 88],
                      }),
                    },
                    { rotate: "-25deg" },
                  ],
                }}
              />
              {[0.17, 0.32, 0.57, 0.73].map((left, index) => (
                <Animated.View
                  key={left}
                  style={{
                    position: "absolute",
                    left: width * left,
                    top: unit * [78, 22, 112, 39][index],
                    width: 4,
                    height: 4,
                    borderRadius: 2,
                    backgroundColor: "#fff9dd",
                    opacity: phase.interpolate({
                      inputRange: [0, 0.17, 0.39, 0.61, 0.85, 1],
                      outputRange: Array.from({ length: 6 }, (_, i) =>
                        (i + index) % 5 === 2 ? 1 : 0.08,
                      ),
                    }),
                  }}
                />
              ))}
            </>
          )}
          {checkpoints.map((waypoint) => {
            if (progress < waypoint) return null;
            const spot = flightPoint(waypoint);
            const badge = Math.max(12, unit * 22);
            return (
              <Animated.View
                key={waypoint}
                testID="waypoint"
                style={{
                  position: "absolute",
                  left: spot.x * unit - badge / 2,
                  top: spot.y * unit - badge / 2,
                  opacity: motion
                    ? travel.interpolate({
                        inputRange: [waypoint - 0.02, waypoint],
                        outputRange: [0, 1],
                        extrapolate: "clamp",
                      })
                    : 1,
                  transform: motion
                    ? [
                        {
                          scale: travel.interpolate({
                            inputRange: [
                              waypoint - 0.02,
                              waypoint,
                              waypoint + 0.07,
                            ],
                            outputRange: [0.2, 1.25, 1],
                            extrapolate: "clamp",
                          }),
                        },
                      ]
                    : [],
                }}
              >
                <Graphic icon={beacon} size={badge} color="#fff" />
              </Animated.View>
            );
          })}
          <Animated.View
            testID="shuttle"
            style={{
              position: "absolute",
              left: -size / 2,
              top: -size / 2,
              width: size,
              height: size,
              transform: [
                { translateX: x },
                { translateY: y },
                { rotate: angle },
              ],
            }}
          >
            <Animated.View
              style={{
                transform: motion
                  ? [
                      {
                        translateY: phase.interpolate({
                          inputRange: [0, 0.25, 0.5, 0.75, 1],
                          outputRange: [0, -2, 0, 2, 0],
                        }),
                      },
                    ]
                  : [],
              }}
            >
              <Graphic icon={shuttle} size={size} color="#fff" />
            </Animated.View>
          </Animated.View>
        </>
      )}
    </View>
  );
});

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
      accessibilityLabel={
        route.name + " " + (count ?? "—") + " · " + route.planet
      }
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
      <T
        tabular
        bold
        size={count !== undefined && count >= 100000 ? 19 : 24}
        color={selected ? color : ink.paper}
      >
        {count?.toLocaleString("en-US") ?? "—"}
      </T>
    </Pressable>
  );
}

function Visibility({
  activity,
  metric,
}: {
  activity: ActivityCount;
  metric: Metric;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const { breakdown, total } = activity;
  if (!breakdown)
    return (
      <T lines={2} size={sizes.control} color={ink.soft}>
        仓库分布暂不可用，请刷新重试
      </T>
    );
  const parts = [
    { name: "公开仓库", count: breakdown.public, color: ink.trace },
    { name: "私有仓库", count: breakdown.private, color: ink.tones.本轮结束 },
  ];
  return (
    <View role="group" aria-label="仓库分布" style={{ gap: 6 }}>
      <View style={{ ...wrap, columnGap: 18, rowGap: 4 }}>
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
              {name} {count.toLocaleString("en-US")} {routes[metric].unit}
            </T>
          </View>
        ))}
      </View>
      {total > 0 && (
        <View
          style={{
            flexDirection: "row",
            height: 5,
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

const errors = {
  missing: "GitHub CLI 未安装",
  login: "GitHub 未登录",
  failed: "GitHub 读取失败",
};

export function Voyage({ reveal }: { reveal: () => void }) {
  const ink = useInk();
  const sizes = useSizes();
  const { fontScale, height } = useWindowDimensions();
  const [width, resize] = useState(0);
  const [days, period] = useState<Period>("7");
  const [metric, select] = useState<Metric>();
  // Opening a route at the foot of a short screen would leave it below
  // the fold. Only reveal it on request, never on a background refresh.
  const revealOnLayout = useRef(false);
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
  const flight = activity ? milestone(activity.total) : undefined;
  const wide = !!flight && width >= 1080 * Math.max(1, fontScale);
  // A full-width scene can push the breakdown above a landscape phone.
  const landscape =
    !wide && height < 500 && width >= 450 * Math.max(1, fontScale);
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
    <View style={{ gap: 7 }}>
      {groups.map((group, i) => (
        <View key={i} style={{ ...row, alignItems: "stretch", gap: 7 }}>
          {group.map((key) => (
            <Counter
              key={key}
              metric={key}
              count={record?.[key]?.total}
              select={() => {
                revealOnLayout.current = !flight;
                select(key === metric ? undefined : key);
              }}
              selected={!!record?.[key] && key === metric}
            />
          ))}
        </View>
      ))}
    </View>
  );
  const picture = flight && metric && (
    <View
      onLayout={() => {
        if (!revealOnLayout.current) return;
        revealOnLayout.current = false;
        reveal();
      }}
      style={wide || landscape ? { width: "43%", maxWidth: 600 } : undefined}
    >
      <CardBoundary name="星际航线">
        <Flight metric={metric} progress={flight.progress} />
      </CardBoundary>
    </View>
  );
  return (
    <View
      role="region"
      aria-label="GitHub 成果"
      onLayout={(event) => resize(event.nativeEvent.layout.width)}
      style={{
        padding: sizes.finger ? 12 : 15,
        backgroundColor: ink.background,
        borderRadius: 16,
        borderColor: ink.edge,
        borderWidth: 1,
        flexDirection: wide ? "row" : "column",
        gap: wide ? 18 : 10,
        alignItems: wide ? "center" : "stretch",
      }}
    >
      <View style={{ flex: wide ? 1 : undefined, minWidth: 0, gap: 10 }}>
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
        {flight && metric && activity && (
          <View style={landscape ? { ...row, gap: 14 } : { gap: 10 }}>
            <View
              style={{ flex: landscape ? 1 : undefined, gap: 5, minWidth: 0 }}
            >
              <Visibility activity={activity} metric={metric} />
              <View style={row}>
                <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                  <T lines={3} size={sizes.control} color={ink.soft}>
                    {routes[metric].detail}
                  </T>
                  <View style={{ ...row, gap: 5 }}>
                    <Icon name="rocket" color={ink.trace} />
                    <T
                      flex
                      lines={2}
                      tabular
                      size={sizes.secondary}
                      color={ink.trace}
                    >
                      {routes[metric].planet}航线 · 下一刻度{" "}
                      {flight.target.toLocaleString("en-US")}
                    </T>
                  </View>
                </View>
                <Tool
                  icon="close"
                  label="收起航线"
                  on={() => select(undefined)}
                />
              </View>
            </View>
            {!wide && picture}
          </View>
        )}
      </View>
      {wide && picture}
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
