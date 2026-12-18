import React, { memo, useEffect, useMemo, useState } from "react";
import {
  Animated,
  AppState,
  Easing,
  Platform,
  Pressable,
  View,
  useWindowDimensions,
} from "react-native";
import { Icon as Graphic } from "@getpaseo/plugin/client/ui";
import { flightWindow, stepDays } from "../shared/flight";
import type { Period, Report } from "../shared/outcomes";
import { Icon, Tool } from "./icons";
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
  plot,
  sceneArt,
  shuttle,
  trajectory,
  type Dot,
  type Metric,
} from "./voyage-art";
import { GitHubLink } from "./voyage-link";
import {
  amount,
  comparison,
  dateLabel,
  dayLabel,
  periodLink,
} from "./voyage-model";

const Ship = memo(function Ship({
  dots,
  target,
  size,
  rewind,
}: {
  dots: Dot[];
  target: number;
  size: number;
  rewind: boolean;
}) {
  const motion = useMotion();
  const [travel] = useState(() => new Animated.Value(target));
  const course = useMemo(() => trajectory(dots), [dots]);
  useEffect(() => {
    if (!motion || rewind) {
      travel.setValue(target);
      return;
    }
    const flight = Animated.timing(travel, {
      toValue: target,
      duration: 520,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: Platform.OS !== "web",
      isInteraction: false,
    });
    flight.start();
    return () => flight.stop();
  }, [motion, target, travel, rewind]);
  const tween = (outputRange: number[] | string[]) =>
    travel.interpolate({
      inputRange: course.inputs,
      outputRange,
      extrapolate: "clamp",
    });
  return (
    <Animated.View
      testID="shuttle"
      style={{
        position: "absolute",
        left: -size / 2,
        top: -size / 2,
        width: size,
        height: size,
        transform: [
          { translateX: motion ? tween(course.x) : dots[target].x },
          { translateY: motion ? tween(course.y) : dots[target].y },
          { rotate: motion ? tween(course.headings) : "0deg" },
        ],
      }}
    >
      <Graphic icon={shuttle} size={size} color="#fff" />
    </Animated.View>
  );
});

// Column controls span the plot and its labels. On very narrow screens
// keep the labels and use the two full-size step buttons instead.
function Station({
  height,
  date,
  count,
  active,
  on,
  showDate,
  showCount,
}: {
  height: number;
  date: number;
  count: number;
  active: boolean;
  on?: () => void;
  showDate: boolean;
  showCount: boolean;
}) {
  const sizes = useSizes();
  const [hover, highlight] = useState(false);
  const [focus, outline] = useState(false);
  const text = (
    <View
      style={{
        alignItems: "center",
        justifyContent: "center",
        gap: 0,
        backgroundColor: active ? "#215074" : "#0c1e36",
        paddingVertical: 4,
        borderTopWidth: 2,
        borderColor: active ? "#80f0fc" : "#36465f",
      }}
    >
      {showCount && (
        <T
          tabular
          bold
          size={sizes.control}
          color={active ? "#9bffff" : "#ffffff"}
        >
          {amount(count)}
        </T>
      )}
      {showDate && (
        <T
          tabular
          size={sizes.secondary}
          color={active ? "#efffff" : "#bdd0e7"}
        >
          {dayLabel(date)}
        </T>
      )}
    </View>
  );
  if (!on)
    return (
      <View
        style={{
          flex: 1,
          minWidth: 0,
          paddingTop: height,
          justifyContent: "flex-end",
        }}
      >
        {text}
      </View>
    );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={dayLabel(date) + " 截止，采纳 " + count + " 项"}
      accessibilityState={{ selected: active }}
      aria-pressed={active}
      onFocus={() => outline(keyboardFocus())}
      onBlur={() => outline(false)}
      onHoverIn={() => highlight(true)}
      onHoverOut={() => highlight(false)}
      onPress={on}
      style={({ pressed }) => ({
        flex: 1,
        minWidth: 0,
        paddingTop: height,
        justifyContent: "flex-end",
        cursor: "pointer",
        backgroundColor:
          hover || pressed ? "#aff6ff26" : active ? "#8beaff10" : "transparent",
      })}
    >
      {text}
      {focus && (
        <View
          style={{
            position: "absolute",
            top: 1,
            left: 1,
            bottom: 1,
            right: 1,
            borderRadius: 7,
            borderWidth: 2,
            borderColor: "#fff7a8",
          }}
        />
      )}
    </Pressable>
  );
}

export function VoyageChart({
  days,
  report,
  planet,
}: {
  days: Period;
  report: Report;
  planet: Metric;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const { dark } = useColors();
  const { fontScale } = useWindowDimensions();
  const [width, resize] = useState(0);
  const { trend, previous } = report.flow;
  const legs = flightWindow(days, report.asOf).legs;
  const [index, pick] = useState(legs.length - 1);
  const [playing, play] = useState(false);
  const last = legs.length - 1;
  const select = (next: number) => {
    play(false);
    pick(next);
  };
  useEffect(() => {
    if (!playing) return;
    if (!trend || index === last) {
      play(false);
      return;
    }
    const listener = AppState.addEventListener("change", (state) => {
      if (state !== "active") play(false);
    });
    const timer = setTimeout(() => pick(index + 1), 1450);
    return () => {
      clearTimeout(timer);
      listener.remove();
    };
  }, [playing, trend, index, last]);
  const selected = legs[index];
  const step = stepDays[days];
  const panoramic = width > 830;
  const ratio = panoramic ? 0.259 : 0.37;
  const height = Math.min(
    panoramic ? 305 : 242,
    Math.max(panoramic ? 232 : 127, Math.round(width * ratio)),
  );
  const background = Math.max(width, Math.ceil(height / ratio));
  const line = useMemo(
    () => (trend && width > 0 ? plot(trend, width, height) : null),
    [trend, width, height],
  );
  const lane = width / legs.length;
  const showDate = lane >= sizes.secondary * 2.9 * fontScale;
  const showCount =
    !!trend &&
    lane >=
      (amount(Math.max(...trend)).length * sizes.control * 0.67 + 3) *
        fontScale;
  const description =
    dateLabel(selected.start) + " – " + dateLabel(selected.end);
  const compact = width < 418 * fontScale;
  const narrow = width < 345 * fontScale;
  const short = dayLabel(selected.start) + " – " + dayLabel(selected.end);
  const color = ink.trace;
  return (
    <View style={{ gap: 8, minWidth: 0 }}>
      <View style={{ ...wrap, justifyContent: "space-between" }}>
        <View style={row}>
          <Icon name="rocket" color={color} role="symbol" />
          <T bold size={sizes.title + 1} color={ink.paper}>
            采纳航线
          </T>
          <T size={sizes.control} color={ink.soft}>
            每{step === 1 ? "天" : " " + step + " 天"}采纳的改动
          </T>
        </View>
        <T size={sizes.control} bold color={color} tabular>
          {comparison(report.merged.total, previous, days)}
        </T>
      </View>
      {!trend ? (
        <T lines={2} color={ink.soft}>
          各时段记录暂未对齐，请刷新重试
        </T>
      ) : (
        <>
          <View
            testID="flight"
            style={{
              borderRadius: 12,
              overflow: "hidden",
              backgroundColor: "#0c1e36",
            }}
            onLayout={(e) => resize(Math.round(e.nativeEvent.layout.width))}
          >
            <View
              role="img"
              aria-label={"各时段采纳数，从早到晚 " + trend.join("、") + " 项"}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                height,
                overflow: "hidden",
              }}
            >
              {line && (
                <>
                  <View
                    style={{
                      position: "absolute",
                      top: (height - background) / 2,
                      left: (width - background) / 2,
                    }}
                  >
                    <Graphic
                      icon={sceneArt(dark, planet, panoramic)}
                      size={background}
                      color="#fff"
                    />
                  </View>
                  <View
                    style={{
                      position: "absolute",
                      top: (height - width) / 2,
                      left: 0,
                    }}
                  >
                    <Graphic
                      icon={{ svg: line.svg }}
                      size={width}
                      color="#fff"
                    />
                  </View>
                  {report.merged.total > 0 && (
                    <Ship
                      dots={line.dots}
                      target={index}
                      rewind={playing && index === 0}
                      size={Math.min(54, lane * 1.08, Math.max(32, width / 9))}
                    />
                  )}
                </>
              )}
            </View>
            <View
              style={{
                flexDirection: "row",
                minHeight: height,
              }}
            >
              {trend.map((count, i) => (
                <Station
                  key={i}
                  height={height}
                  date={legs[i].end}
                  count={count}
                  on={lane >= sizes.hit ? () => select(i) : undefined}
                  active={index === i}
                  showDate={showDate}
                  showCount={showCount}
                />
              ))}
            </View>
            {!showDate && (
              <View
                style={{
                  ...row,
                  justifyContent: "space-between",
                  paddingHorizontal: 7,
                  paddingVertical: 3,
                }}
              >
                {[0, Math.floor(last / 2), last].map((i) => (
                  <T key={i} size={sizes.secondary} color="#cfdeed" tabular>
                    {dayLabel(legs[i].end)}
                  </T>
                ))}
              </View>
            )}
          </View>
          <View style={{ ...row, gap: 2, justifyContent: "space-between" }}>
            <View
              style={{
                ...row,
                gap: 0,
                backgroundColor: ink.panel,
                borderRadius: 9,
              }}
            >
              <Tool
                icon="left"
                label="上一时段"
                on={() => select(index - 1)}
                disabled={!index}
              />
              <Tool
                icon={playing ? "pause" : "play"}
                label={playing ? "暂停回放" : "回放采纳航线"}
                caption={compact ? undefined : playing ? "暂停" : "回放"}
                selected={playing}
                on={() => {
                  if (!playing && index === last) pick(0);
                  play(!playing);
                }}
              />
              <Tool
                icon="right"
                label="下一时段"
                on={() => select(index + 1)}
                disabled={index === last}
              />
            </View>
            <GitHubLink
              label={
                "在 GitHub 查看 " +
                description +
                " 采纳的 " +
                trend[index] +
                " 项改动"
              }
              url={periodLink(report, days, "merged", selected)}
              onOpen={() => play(false)}
              fill
            >
              <View
                style={{
                  flexShrink: 1,
                  minWidth: 0,
                  alignItems: "center",
                  flexDirection: compact ? "column" : "row",
                  gap: compact ? 0 : 10,
                }}
              >
                <T lines={2} size={sizes.control} tabular color={ink.soft}>
                  {compact ? short : description}
                </T>
                <T lines={2} size={sizes.control} tabular bold color={color}>
                  采纳 {amount(trend[index])} 项{narrow ? "" : " · 查看记录"}
                </T>
              </View>
            </GitHubLink>
          </View>
        </>
      )}
    </View>
  );
}
