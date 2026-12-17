import React, { useEffect, useMemo, useState, type ReactNode } from "react";
import { Animated, Easing, Platform, Text, View } from "react-native";
import { Icon as Graphic } from "@getpaseo/plugin/client/ui";
import {
  bands,
  cellSpan,
  fuelFace,
  litCells,
  spot,
  type Band,
} from "./fuel-art";
import { fuelLeft, remaining, type Tone } from "./usage";
import { useInk, useMotion } from "./ui";

const layer = { position: "absolute", top: 0, left: 0 } as const;

// Lit cells are plain views over the drawn track. A reading can then move
// without a new drawing, and the cells light one after another when the gauge
// first appears.
function Cells({
  band,
  amount,
  tone,
  size,
  progress,
}: {
  band: Band;
  amount?: number;
  tone: Tone;
  size: number;
  progress?: Animated.Value;
}) {
  const ink = useInk();
  const { full, part } = litCells(amount, band.cells);
  const count = full + (part ? 1 : 0);
  const unit = size / 200;
  const depth = (band.outer - band.inner) * unit;
  const radius = (band.outer + band.inner) / 2;
  const cells: ReactNode[] = [];
  for (let index = 0; index < count; index++) {
    const { from, to, middle } = cellSpan(band, index);
    const width = 2 * band.outer * Math.sin((to - from) / 2) * unit;
    const { x, y } = spot(middle, radius);
    const lead = index === Math.max(0, full - 1);
    const color = ink.fuel[tone];
    // The fill brightens toward its leading edge, like a burn along a fuse.
    const strength =
      index < full ? 0.58 + (0.42 * (index + 1)) / full : Math.max(0.4, part);
    cells.push(
      <Animated.View
        key={index}
        style={{
          position: "absolute",
          left: x * unit - width / 2,
          top: y * unit - depth / 2,
          width,
          height: depth,
          borderRadius: Math.min(1.6, width / 3),
          backgroundColor: color,
          opacity: progress
            ? progress.interpolate({
                inputRange: [index / band.cells, (index + 1) / band.cells],
                outputRange: [0, strength],
                extrapolate: "clamp",
              })
            : strength,
          transform: [{ rotate: middle + "rad" }],
          ...(lead && size >= 60
            ? { boxShadow: "0 0 " + Math.round(size / 16) + "px " + color }
            : null),
        }}
      />,
    );
  }
  return <View style={{ ...layer, width: size, height: size }}>{cells}</View>;
}

// Share the motion subscription with the map. Re-reading the media query
// as each gauge mounts can swallow a pending change event on the web.
function useIgnition() {
  const motion = useMotion();
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!motion) return;
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 1150,
      delay: 90,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== "web",
      isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [motion, progress]);
  return motion ? progress : undefined;
}

export function FuelGauge({
  size,
  used,
  caption,
  tone = "ok",
}: {
  size: number;
  used?: number;
  caption: string;
  tone?: Tone;
}) {
  const ink = useInk();
  const face = useMemo(() => ({ svg: fuelFace(ink, "single") }), [ink]);
  const progress = useIgnition();
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={caption + "剩余燃料"}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={used === undefined ? undefined : fuelLeft(used)}
      aria-valuetext={remaining(used)}
      pointerEvents="none"
      style={{
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View style={layer}>
        <Graphic icon={face} size={size} color={ink.tick} />
      </View>
      <Cells
        band={bands.outer}
        size={size}
        amount={used === undefined ? undefined : fuelLeft(used)}
        tone={tone}
        progress={progress}
      />
      <Text
        allowFontScaling={false}
        style={{ color: ink.soft, fontSize: 11, fontWeight: "600" }}
      >
        剩余燃料
      </Text>
      <Text
        numberOfLines={1}
        allowFontScaling={false}
        style={{
          color: tone === "ok" ? ink.paper : ink.fuel[tone],
          fontSize: Math.round(size * 0.19),
          fontWeight: "800",
          fontVariant: ["tabular-nums"],
        }}
      >
        {remaining(used)}
      </Text>
      <Text
        numberOfLines={1}
        allowFontScaling={false}
        style={{
          color: ink.soft,
          fontSize: 11,
          maxWidth: size * 0.68,
          position: "absolute",
          bottom: 0,
        }}
      >
        {caption}
      </Text>
    </View>
  );
}

// The same gauge at the size of a line of text, for rows and the sidebar.
export function MiniGauge({
  size,
  amount,
  tone,
}: {
  size: number;
  amount: number | undefined;
  tone: Tone;
}) {
  const ink = useInk();
  const kind = size < 24 ? "tiny" : "mini";
  const face = useMemo(() => ({ svg: fuelFace(ink, kind) }), [ink, kind]);
  return (
    <View
      accessible={false}
      pointerEvents="none"
      style={{ width: size, height: size }}
    >
      <View style={layer}>
        <Graphic icon={face} size={size} color={ink.tick} />
      </View>
      <Cells band={bands[kind]} amount={amount} tone={tone} size={size} />
    </View>
  );
}
