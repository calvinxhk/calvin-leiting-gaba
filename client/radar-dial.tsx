import React, { useEffect, useMemo, useRef } from "react";
import { Animated, Easing, Platform, Text, View } from "react-native";
import { Icon as Graphic } from "@getpaseo/plugin/client/ui";
import {
  dialArt,
  polar,
  projectMarks,
  scanArt,
  signalArt,
  turn,
} from "./radar-art";
import { timeLabels } from "./radar-labels";
import type { RadarProject } from "./radar-data";
import { useInk, useMotion } from "./ui";
const layer = { position: "absolute", top: 0, left: 0 } as const;

// Rotate only the translucent sweep. Even a large fleet needs no JS render
// per animation frame, and marks never move as the sweep passes over them.
function Sweep({ size }: { size: number }) {
  const motion = useMotion();
  const ink = useInk();
  const sweep = useMemo(() => ({ svg: scanArt(ink) }), [ink]);
  const progress = useRef(new Animated.Value(0.145)).current;
  useEffect(() => {
    if (!motion) return;
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1.145,
        duration: 14000,
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== "web",
        isInteraction: false,
      }),
    );
    loop.start();
    return () => {
      loop.stop();
      progress.setValue(0.145);
    };
  }, [motion, progress]);
  return (
    <Animated.View
      style={{
        ...layer,
        width: size,
        height: size,
        transform: [
          {
            rotate: progress.interpolate({
              inputRange: [0, 1],
              outputRange: ["0deg", "360deg"],
            }),
          },
        ],
      }}
    >
      <Graphic icon={sweep} size={size} color={ink.trace} />
    </Animated.View>
  );
}

export function ordinal(index: number) {
  return String(index + 1).padStart(2, "0");
}

export function Dial({
  projects,
  size,
  highlight = "",
  caption = "会话",
  now,
  mini = false,
}: {
  projects: RadarProject[];
  size: number;
  highlight?: string;
  caption?: string;
  now: number;
  mini?: boolean;
}) {
  const ink = useInk();
  const grid = useMemo(
    () => ({ svg: dialArt(projects, highlight, ink) }),
    [projects, highlight, ink],
  );
  const marks = useMemo(() => projectMarks(projects), [projects]);
  const target = projects.findIndex(({ node }) => node.key === highlight);
  const dots = useMemo(
    () => ({ svg: signalArt(marks, target, ink) }),
    [marks, target, ink],
  );
  const labels = useMemo(
    () => (mini ? [] : timeLabels(marks, size, now)),
    [marks, size, now, mini],
  );
  const chosen = projects.find(({ node }) => node.key === highlight);
  const amount =
    chosen?.node.total ??
    projects.reduce((sum, project) => sum + project.node.total, 0);
  const hub = Math.floor(size * 0.205);
  const tag = size < 315 ? 21 : 24;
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
        <Graphic icon={grid} size={size} color={ink.accent} />
      </View>
      {!mini && <Sweep size={size} />}
      <View style={layer}>
        <Graphic icon={dots} size={size} color={ink.trace} />
      </View>
      {labels.map(({ index, kind, label, rect }, id) => (
        <View
          key={id}
          style={{
            ...rect,
            position: "absolute",
            justifyContent: "center",
            alignItems: "center",
            borderRadius: 5,
            backgroundColor: ink.background,
            opacity: target < 0 || target === index ? 0.95 : 0.2,
          }}
        >
          <Text
            numberOfLines={1}
            allowFontScaling={false}
            style={{
              fontVariant: ["tabular-nums"],
              color: ink.tones[kind],
              fontWeight: "600",
              fontSize: size >= 450 ? 12 : size >= 310 ? 11 : 10,
            }}
          >
            {label}
          </Text>
        </View>
      ))}
      {!mini &&
        projects.map(({ node }, index) => {
          const { x, y } = polar((turn * (index + 0.5)) / projects.length, 180);
          const active = node.key === highlight;
          return (
            <View
              key={node.key}
              style={{
                position: "absolute",
                left: (x * size) / 400 - tag / 2,
                top: (y * size) / 400 - tag / 2,
                width: tag,
                height: tag,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: active ? ink.trace : ink.chip,
                borderColor: active ? ink.trace : ink.chipEdge,
                borderRadius: tag,
                borderWidth: 1,
              }}
            >
              <Text
                allowFontScaling={false}
                style={{
                  color: active ? ink.background : ink.paper,
                  fontWeight: "700",
                  fontSize: 11,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {ordinal(index)}
              </Text>
            </View>
          );
        })}
      <View
        style={{
          width: hub,
          height: hub,
          borderRadius: hub,
          justifyContent: "center",
          alignItems: "center",
          backgroundColor: ink.hub,
          borderWidth: 1,
          borderColor: highlight ? ink.trace : ink.hubEdge,
        }}
      >
        {mini ? (
          <View
            style={{
              height: 6,
              width: 6,
              borderRadius: 6,
              backgroundColor: ink.trace,
            }}
          />
        ) : (
          <>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              allowFontScaling={false}
              style={{
                color: ink.paper,
                fontSize: Math.min(
                  size >= 450 ? 32 : 26,
                  hub * (String(amount).length > 3 ? 0.25 : 0.39),
                ),
                fontWeight: "800",
                fontVariant: ["tabular-nums"],
              }}
            >
              {amount}
            </Text>
            <Text
              allowFontScaling={false}
              style={{ color: ink.soft, fontSize: hub < 60 ? 10 : 11 }}
            >
              {chosen ? "个会话" : caption}
            </Text>
          </>
        )}
      </View>
    </View>
  );
}
