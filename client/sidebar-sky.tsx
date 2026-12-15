import React, { memo } from "react";
import { View } from "react-native";
import { Icon as Graphic } from "@getpaseo/plugin/client/ui";
import { skyPlate } from "./sky-paint";
import { useColors } from "./ui";
import { valleyHeight, valleyPlate, valleyWidth } from "./valley-art";

const art = {
  accessible: false,
  pointerEvents: "none",
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const;

export const SidebarSky = memo(function SidebarSky({
  width,
  height,
  plane,
}: {
  width: number;
  height: number;
  plane: boolean;
}) {
  const { dark, stationPaper } = useColors();
  if (!stationPaper || width < 1 || height < 1) return null;
  const skyHeight = Math.min(height, width, 200);
  return (
    <View
      {...art}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width,
        height: skyHeight,
        overflow: "hidden",
      }}
    >
      <Graphic
        icon={skyPlate(dark, stationPaper, skyHeight / width, plane)}
        size={width}
        color={stationPaper}
      />
    </View>
  );
});

export const SidebarValley = memo(function SidebarValley({
  width,
  viewport,
  content,
}: {
  width: number;
  viewport: number;
  content: number;
}) {
  const { dark, stationPaper } = useColors();
  if (!stationPaper || width < 1 || viewport < 1) return null;
  const height = (width * valleyHeight) / valleyWidth;
  const space = content ? Math.max(0, viewport - content) : 0;
  return (
    <View
      {...art}
      style={{
        position: "absolute",
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
        overflow: "hidden",
      }}
    >
      <View style={{ position: "absolute", bottom: 0, left: 0, width, height }}>
        <Graphic
          icon={valleyPlate(
            dark,
            stationPaper,
            space / height,
            viewport / height,
          )}
          size={width}
          color={stationPaper}
        />
      </View>
    </View>
  );
});
