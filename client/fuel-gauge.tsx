import React, { useEffect, useMemo, useRef, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  Text,
  View,
} from "react-native";
import { Icon as Graphic } from "@getpaseo/plugin/client/ui";
import {
  angleAt,
  bands,
  cellSpan,
  fuelFace,
  hubs,
  litCells,
  spot,
  zone,
  type Band,
} from "./fuel-art";
import type { Tone } from "./usage";
import { useInk } from "./ui";

const layer = { position: "absolute", top: 0, left: 0 } as const;

// What one band shows: how much of the window's quota is spent, and how much
// of the window's time has passed.
export type Reading = { used?: number; elapsed?: number };

// Lit cells are plain views over the drawn track. A reading can then move
// without a new drawing, and the cells light one after another when the gauge
// first appears.
function Cells({
  band,
  reading,
  size,
  progress,
  dim,
}: {
  band: Band;
  reading: Reading;
  size: number;
  progress?: Animated.Value;
  dim: boolean;
}) {
  const ink = useInk();
  const { full, part } = litCells(reading.used, band.cells);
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
    const color = ink.fuel[zone(index / band.cells)];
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
  const { elapsed } = reading;
  const hand = elapsed === undefined ? undefined : angleAt(elapsed);
  // The clock bug rides the band's free edge: outside the outer band, on the
  // scale, and inside the inner one. Cells lit past it are quota spent ahead
  // of time.
  const reach = 6.5;
  const bug =
    hand === undefined
      ? undefined
      : spot(
          hand,
          band === bands.inner
            ? band.inner - 1.5 - reach / 2
            : band.outer + 1.5 + reach / 2,
        );
  return (
    <View
      style={{ ...layer, width: size, height: size, opacity: dim ? 0.3 : 1 }}
    >
      {cells}
      {bug && (
        <View
          style={{
            position: "absolute",
            left: bug.x * unit - Math.max(1.25, 1.5 * unit),
            top: bug.y * unit - (reach * unit) / 2,
            width: Math.max(2.5, 3 * unit),
            height: reach * unit,
            borderRadius: 2,
            backgroundColor: ink.paper,
            transform: [{ rotate: hand + "rad" }],
          }}
        />
      )}
    </View>
  );
}

// Light the cells once, from empty up to the reading.
function useIgnition() {
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let live = true;
    const run = (reduced: boolean) => {
      if (!live) return;
      if (reduced) return progress.setValue(1);
      Animated.timing(progress, {
        toValue: 1,
        duration: 1150,
        delay: 90,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: Platform.OS !== "web",
        isInteraction: false,
      }).start();
    };
    AccessibilityInfo.isReduceMotionEnabled().then(run, () => run(true));
    return () => {
      live = false;
      progress.stopAnimation();
    };
  }, [progress]);
  return progress;
}

export function FuelGauge({
  size,
  readings,
  focus,
  value,
  caption,
  tone = "ok",
  mark,
}: {
  size: number;
  // The shorter window first. It takes the inner band.
  readings: Reading[];
  // The band the readout was asked for, if any. The other one steps back.
  focus: number;
  value: number | undefined;
  caption: string;
  tone?: Tone;
  mark?: ReactNode;
}) {
  const ink = useInk();
  const pair = readings.length > 1;
  const face = useMemo(
    () => ({ svg: fuelFace(ink, pair ? "pair" : "single") }),
    [ink, pair],
  );
  const progress = useIgnition();
  const hub = ((pair ? hubs.pair : hubs.single) * size) / 100;
  const figure = Math.round(size * (pair ? 0.21 : 0.25));
  return (
    <View
      accessible={false}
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
      {pair ? (
        <>
          <Cells
            band={bands.inner}
            reading={readings[0]}
            size={size}
            progress={progress}
            dim={focus === 1}
          />
          <Cells
            band={bands.outer}
            reading={readings[1]}
            size={size}
            progress={progress}
            dim={focus === 0}
          />
        </>
      ) : (
        <Cells
          band={bands.outer}
          reading={readings[0] ?? {}}
          size={size}
          progress={progress}
          dim={false}
        />
      )}
      <View
        style={{
          width: hub,
          height: hub,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text
          numberOfLines={1}
          allowFontScaling={false}
          style={{
            color: tone === "ok" ? ink.paper : ink.fuel[tone],
            fontSize: figure,
            lineHeight: Math.round(figure * 1.12),
            fontWeight: "800",
            fontVariant: ["tabular-nums"],
          }}
        >
          {value === undefined ? "—" : Math.round(value)}
          {value !== undefined && (
            <Text style={{ fontSize: Math.round(figure * 0.5) }}>%</Text>
          )}
        </Text>
        <Text
          numberOfLines={1}
          allowFontScaling={false}
          style={{
            color: ink.soft,
            fontSize: size < 130 ? 10 : 11,
            maxWidth: hub - 8,
          }}
        >
          {caption}
        </Text>
      </View>
      {mark && (
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: size * 0.045,
            alignItems: "center",
          }}
        >
          {mark}
        </View>
      )}
    </View>
  );
}

// The same gauge at the size of a line of text, for rows and the sidebar.
export function MiniGauge({
  size,
  used,
}: {
  size: number;
  used: number | undefined;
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
      <Cells band={bands[kind]} reading={{ used }} size={size} dim={false} />
    </View>
  );
}
