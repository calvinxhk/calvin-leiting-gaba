import React, { useState, type ReactNode } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import {
  ages,
  intervals,
  matchesSignal,
  needsAction,
  signals,
  type RadarData,
  type Signal,
} from "./radar-data";
import { stageLabels } from "./stages";
import { keyboardFocus, row, T, useSizes, wrap, useInk } from "./ui";

const labels: Record<Signal, string> = {
  待回答: "待回答",
  待确认: "待确认",
  异常: "异常",
  执行中: stageLabels.running,
  本轮结束: "已结束",
  "空闲 / 休眠": "待命",
};

function Key({
  label,
  active,
  on,
  children,
  basis,
  fraction,
  disabled = false,
}: {
  label: string;
  active: boolean;
  on: () => void;
  children: ReactNode;
  basis?: number;
  fraction?: number;
  disabled?: boolean;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const [hot, heat] = useState(false);
  const [focused, focus] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled}
      accessibilityLabel={label}
      onHoverIn={() => heat(true)}
      onHoverOut={() => heat(false)}
      onFocus={() => focus(keyboardFocus())}
      onBlur={() => focus(false)}
      onPress={on}
      style={({ pressed }) => ({
        ...row,
        justifyContent: "center",
        gap: 4,
        paddingHorizontal: basis === undefined ? 5 : 2,
        paddingVertical: sizes.finger ? 2 : 4,
        flexBasis: basis,
        flexGrow: basis === undefined ? 0 : 1,
        minHeight: sizes.hit,
        minWidth: sizes.hit,
        borderRadius: 9,
        borderWidth: 1,
        overflow: "hidden",
        cursor: disabled ? "auto" : "pointer",
        backgroundColor: active
          ? ink.keyOn
          : pressed || hot
            ? ink.edge
            : fraction !== undefined
              ? ink.panel
              : undefined,
        borderColor: active || focused ? ink.trace : "transparent",
        opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
      })}
    >
      {fraction !== undefined && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 0,
            bottom: 0,
            width: `${fraction * 100}%`,
            height: 3,
            backgroundColor: active ? ink.trace : ink.keyDot,
          }}
        />
      )}
      {children}
    </Pressable>
  );
}

function Symbol({ kind }: { kind: Signal }) {
  const ink = useInk();
  return (
    <View
      style={{
        width: 9,
        height: 9,
        borderRadius: needsAction(kind) ? 1.5 : 5,
        borderColor: ink.tones[kind],
        backgroundColor:
          kind === "空闲 / 休眠" || kind === "待回答"
            ? undefined
            : ink.tones[kind],
        borderWidth: 1.5,
        transform: [
          { rotate: kind === "待确认" || kind === "待回答" ? "45deg" : "0deg" },
        ],
      }}
    />
  );
}

export { Key as RadarKey, Symbol as SignalSymbol, labels as signalLabels };

type AgeProps = {
  data: RadarData;
  age: string;
  pickAge: (age: string) => void;
  width: number;
  rail: boolean;
};

export function RadarControls({
  data,
  status,
  age,
  pickStatus,
  pickAge,
  width,
  rail,
}: AgeProps & {
  status: string;
  pickStatus: (kind: string) => void;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const { fontScale } = useWindowDimensions();
  const compact = width < 560 * fontScale;
  const scale = sizes.finger ? 13 : 12;
  const showUnknown = !!data.ageCounts.get(ages[4]) || age === ages[4];
  const population = Array.from(data.ageCounts.values()).reduce(
    (sum, n) => sum + n,
    0,
  );
  const digits = String(
    Math.max(population, ...data.signalCounts.values()),
  ).length;
  const minKey =
    Math.ceil(Math.max(3 * scale, 14 + digits * scale * 0.65) * fontScale) + 6;
  // Split all six keys evenly rather than orphaning the last key on small phones.
  const wrapKeys =
    width < signals.length * (Math.max(minKey, sizes.hit) + 3) - 3;
  const keyWidth = wrapKeys
    ? Math.max(minKey, Math.floor((width - 8) / 3))
    : minKey;
  return (
    <View style={{ gap: 8 }}>
      <View
        style={{
          ...wrap,
          justifyContent: "center",
          columnGap: compact ? 3 : 8,
          rowGap: 2,
        }}
      >
        {signals.map((kind) => {
          const count = data.signalCounts.get(kind) ?? 0;
          const active = !!status && matchesSignal(status, kind);
          const number = (
            <T color={ink.paper} bold tabular size={scale}>
              {count}
            </T>
          );
          return (
            <Key
              key={kind}
              label={"筛选状态 " + kind + " · " + count}
              active={active}
              basis={compact ? keyWidth : undefined}
              on={() => pickStatus(kind)}
            >
              {compact ? (
                <View style={{ alignItems: "center", gap: 1 }}>
                  <View style={row}>
                    <Symbol kind={kind} />
                    {number}
                  </View>
                  <T color={ink.soft} size={scale}>
                    {labels[kind]}
                  </T>
                </View>
              ) : (
                <>
                  <Symbol kind={kind} />
                  <T color={ink.soft} size={scale}>
                    {labels[kind]}
                  </T>
                  {number}
                </>
              )}
            </Key>
          );
        })}
      </View>
      {!rail && (
        <>
          <View style={{ height: 1, backgroundColor: ink.edge }} />
          <View style={{ ...wrap, columnGap: 10, rowGap: 2 }}>
            <T bold color={ink.paper} size={scale}>
              最后活跃
            </T>
            <T color={ink.soft} size={scale} lines={2}>
              越靠近圆心越新 · 双圈表示多条会话
            </T>
          </View>
          <AgeKeys {...{ data, age, width, pickAge, rail }} />
        </>
      )}
      {showUnknown && (
        <T color={ink.soft} size={scale} lines={2}>
          时间未知的会话计入总数，盘上不标点。
        </T>
      )}
    </View>
  );
}

export function AgeKeys({ data, age, pickAge, width, rail }: AgeProps) {
  const ink = useInk();
  const sizes = useSizes();
  const { fontScale } = useWindowDimensions();
  const compact = rail || width < 503 * fontScale;
  const scale = sizes.finger ? 13 : 12;
  const showUnknown = !!data.ageCounts.get(ages[4]) || age === ages[4];
  const population = Array.from(data.ageCounts.values()).reduce(
    (sum, n) => sum + n,
    0,
  );
  return (
    <View style={rail ? { gap: 4, alignItems: "stretch" } : undefined}>
      {rail && (
        <View style={{ alignItems: "center" }}>
          <T bold size={scale} color={ink.soft}>
            最后活跃
          </T>
          <T size={scale - 1} color={ink.soft}>
            内圈较新
          </T>
        </View>
      )}
      <View style={rail ? { gap: 4 } : { ...wrap, gap: 5 }}>
        {ages.map((period, index) => {
          if (index === 4 && !showUnknown) return null;
          const count = data.ageCounts.get(period) ?? 0;
          return (
            <Key
              basis={
                rail ? undefined : compact ? Math.ceil(46 * fontScale) + 6 : 80
              }
              fraction={count / Math.max(1, population)}
              key={period}
              label={"最后活跃 " + period + " · " + count}
              active={age === period}
              on={() => pickAge(period)}
            >
              <View
                style={
                  compact
                    ? { alignItems: "center", gap: 1 }
                    : { ...row, gap: 10 }
                }
              >
                <T color={ink.soft} tabular size={scale}>
                  {intervals[index]}
                </T>
                <T
                  color={age === period ? ink.trace : ink.paper}
                  size={scale + 2}
                  bold
                  tabular
                >
                  {count}
                </T>
              </View>
            </Key>
          );
        })}
      </View>
    </View>
  );
}
