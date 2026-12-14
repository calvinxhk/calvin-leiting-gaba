import React from "react";
import { View } from "react-native";
import { ink } from "./radar-art";
import { T, row } from "./ui";

// A suffix often distinguishes sibling repos or machines. Native supports
// middle ellipsis but the web renderer clips only at the end. Reserve space
// for the suffix and let the text engine measure the remaining prefix.
export function RadarName({
  name,
  size,
  end = false,
}: {
  name: string;
  size: number;
  end?: boolean;
}) {
  const chars = Array.from(name);
  const ending = name.match(/[-_. ·/][a-zA-Z0-9]{1,7}$/u)?.[0];
  const keep =
    chars.length <= 5
      ? 0
      : ending && ending.length < chars.length - 2
        ? ending.length
        : /[a-zA-Z0-9]$/.test(name)
          ? 3
          : 2;
  return (
    <View
      style={{
        ...row,
        gap: 0,
        width: "100%",
        justifyContent: end ? "flex-end" : "flex-start",
      }}
    >
      <T bold color={ink.paper} size={size}>
        {keep ? chars.slice(0, -keep).join("") : name}
      </T>
      {!!keep && (
        <View style={{ maxWidth: "64%" }}>
          <T bold color={ink.paper} size={size}>
            {chars.slice(-keep).join("")}
          </T>
        </View>
      )}
    </View>
  );
}
