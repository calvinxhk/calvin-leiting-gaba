import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { tooltip } from "./icons";
import { ink } from "./radar-art";
import { ages, intervals, type RadarProject } from "./radar-data";
import { keyboardFocus, row, T } from "./ui";

// Use one scale across the visible projects. The age breakdown stays
// available while a period is selected so adjacent periods can be compared.
export function heatScale(projects: RadarProject[], ledger: number) {
  const columns = projects.some(({ periods }) => periods[4] > 0) ? 5 : 4;
  const peak = Math.max(1, ...projects.flatMap(({ periods }) => periods));
  const required = Math.max(39, 10 + String(peak).length * 9);
  const width = Math.min(64, Math.floor((ledger - 191) / columns) - 4);
  return width >= required ? { columns, peak, width } : null;
}

type Scale = NonNullable<ReturnType<typeof heatScale>>;

export function HeatHeader({ scale, age }: { scale: Scale; age: string }) {
  return (
    <View style={{ ...row, gap: 4 }}>
      <T flex size={12} color={ink.soft}>
        {age || "项目"} · 会话数
      </T>
      {intervals.slice(0, scale.columns).map((value, index) => (
        <View key={value} style={{ width: scale.width, alignItems: "center" }}>
          <T
            size={11}
            tabular
            color={ages[index] === age ? ink.trace : ink.soft}
          >
            {value}
          </T>
        </View>
      ))}
    </View>
  );
}

const shades = [
  "#18213A",
  "#233B57",
  "#2D526C",
  "#316479",
  "#6DBBC5",
  "#92E1D6",
];
function Cell({
  name,
  count,
  index,
  scale,
  active,
  choose,
  hover,
}: {
  name: string;
  count: number;
  index: number;
  scale: Scale;
  active: boolean;
  choose: (age: string) => void;
  hover: (on: boolean) => void;
}) {
  const [hot, heat] = useState(false);
  const [focused, focus] = useState(false);
  const shade = Math.ceil((5 * count) / scale.peak);
  const label = name + " · " + ages[index] + " · " + count + " 会话";
  return (
    <Pressable
      ref={tooltip(label)}
      accessibilityLabel={label}
      accessibilityRole={count ? "button" : "text"}
      disabled={!count}
      accessibilityState={{ selected: active, disabled: !count }}
      onPress={() => choose(ages[index])}
      onHoverIn={() => {
        heat(true);
        hover(true);
      }}
      onHoverOut={() => {
        heat(false);
        hover(false);
      }}
      onFocus={() => {
        focus(keyboardFocus());
        hover(keyboardFocus());
      }}
      onBlur={() => {
        focus(false);
        hover(false);
      }}
      style={({ pressed }) => ({
        width: scale.width,
        minHeight: 40,
        alignItems: "center",
        justifyContent: "center",
        cursor: count ? "pointer" : "auto",
        backgroundColor: shades[shade],
        borderRadius: 7,
        borderWidth: 2,
        borderColor:
          focused || hot ? ink.paper : active ? ink.trace : "transparent",
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <T
        size={13}
        tabular
        bold
        color={shade >= 4 ? ink.background : count ? ink.paper : ink.soft}
      >
        {count || "–"}
      </T>
    </Pressable>
  );
}

export function HeatRow({
  project,
  scale,
  age,
  hover,
  choose,
}: {
  project: RadarProject;
  scale: Scale;
  age: string;
  hover: (key: string) => void;
  choose: (key: string, age: string) => void;
}) {
  const { node } = project;
  return project.periods
    .slice(0, scale.columns)
    .map((count, index) => (
      <Cell
        key={ages[index]}
        name={node.name}
        count={count}
        index={index}
        scale={scale}
        active={age === ages[index]}
        choose={(period) => choose(node.key, period)}
        hover={(over) => hover(over ? node.key : "")}
      />
    ));
}
