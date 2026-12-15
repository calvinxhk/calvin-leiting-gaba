import React, { memo } from "react";
import { Image, Platform, Text, View, type ViewStyle } from "react-native";
import {
  mark,
  panorama,
  panoramaDay,
  station,
  stationDay,
} from "./orbit-media";
import { row, useColors } from "./ui";

const decorative = {
  pointerEvents: "none",
  accessible: false,
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const;

export function OrbitMark({ size }: { size: number }) {
  return (
    <Image
      accessible={false}
      source={mark}
      resizeMode="contain"
      fadeDuration={0}
      style={{ width: size, height: size }}
    />
  );
}

export function Wordmark({
  small = false,
  abbreviated = false,
}: {
  small?: boolean;
  abbreviated?: boolean;
}) {
  const colors = useColors();
  return (
    <View style={{ ...row, gap: small ? 6 : 10 }}>
      <Text
        numberOfLines={1}
        style={{
          fontSize: small ? 19 : 26,
          lineHeight: small ? 27 : 34,
          fontWeight: "700",
          letterSpacing: 1,
          color: colors.foreground,
        }}
      >
        星港
      </Text>
      {!abbreviated && (
        <Text
          numberOfLines={1}
          style={{
            color: colors.foregroundMuted,
            fontSize: small ? 9 : 11,
            letterSpacing: small ? 1.7 : 2.5,
            paddingTop: 3,
            fontWeight: "600",
          }}
        >
          ORBIT
        </Text>
      )}
    </View>
  );
}

// The banner's sky behind the panorama, matching the art's empty left side.
export const bannerSky = { dark: "#010610", light: "#ECF3FC" };

// The panorama leaves a large area of empty sky on the left. Anchor its
// right edge so the station stays in frame, even in a wide split view.
export function Panorama() {
  const colors = useColors();
  return (
    <View
      {...decorative}
      style={{
        position: "absolute",
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
        overflow: "hidden",
      }}
    >
      <Image
        source={colors.dark ? panorama : panoramaDay}
        accessible={false}
        fadeDuration={0}
        resizeMode="contain"
        style={{
          position: "absolute",
          height: "100%",
          aspectRatio: 3,
          right: 0,
        }}
      />
    </View>
  );
}

function coverFade(paper: string): ViewStyle {
  const gradient =
    "linear-gradient(180deg, rgba(" +
    paper +
    ",0.92) 0%, rgba(" +
    paper +
    ",0) 100%)";
  return Platform.OS === "web"
    ? ({ backgroundImage: gradient } as ViewStyle)
    : { experimental_backgroundImage: gradient };
}

// The veil continues the panel's own paper over the photograph.
const fades = { dark: coverFade("8,15,24"), light: coverFade("241,245,253") };

// Only the unused space below the last row is exposed at full contrast.
// Keep the photograph at its natural aspect and independent of scroll position.
export const StationBackdrop = memo(function StationBackdrop({
  width,
  viewport,
  content,
}: {
  width: number;
  viewport: number;
  content: number;
}) {
  const colors = useColors();
  if (width <= 0 || viewport <= 0) return null;
  const height = width * 1.5;
  const space = content ? Math.max(0, viewport - content) : 0;
  const covered = Math.max(0, height - space);
  return (
    <View
      {...decorative}
      style={{
        position: "absolute",
        bottom: 0,
        left: 0,
        right: 0,
        height: Math.min(height, viewport),
        overflow: "hidden",
      }}
    >
      <View style={{ position: "absolute", left: 0, bottom: 0, width, height }}>
        <Image
          accessible={false}
          source={colors.dark ? station : stationDay}
          fadeDuration={0}
          resizeMode="cover"
          style={{ width, height }}
        />
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 0,
            height: covered,
            backgroundColor: colors.surface0,
            opacity: 0.92,
          }}
        />
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: Math.max(0, covered - 0.5),
            height: Math.min(116, height * 0.21),
            ...(colors.dark ? fades.dark : fades.light),
          }}
        />
      </View>
    </View>
  );
});
