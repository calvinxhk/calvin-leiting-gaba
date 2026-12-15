import React, { memo, useEffect, useState } from "react";
import { Animated, Easing, Platform, View } from "react-native";
import { Icon as Graphic } from "@getpaseo/plugin/client/ui";
import { useMotion } from "./ui";
import type { Focus } from "./sidebar";
import {
  alarmEcho,
  fireball,
  flameTail,
  heels,
  leftFist,
  quietClock,
  restingSpark,
  rightFist,
  sleepCloud,
  stormCloud,
  streaks,
  sweat,
  waitingClock,
} from "./sky-glyphs";

const layer = { position: "absolute", left: 0, top: 0 } as const;

function useCycle(duration: number) {
  const [phase] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const cycle = Animated.loop(
      Animated.timing(phase, {
        toValue: 1,
        duration,
        easing: Easing.linear,
        isInteraction: false,
        useNativeDriver: Platform.OS !== "web",
      }),
    );
    cycle.start();
    return () => cycle.stop();
  }, [phase, duration]);
  return phase;
}

type Picture = typeof fireball;
function drawing(icon: Picture, size: number) {
  return <Graphic icon={icon} size={size} color="#192D50" />;
}

// Two strides per loop. Arms alternate on each landing and the plume follows
// the head a beat later. The number and the tap target never move.
function Sprint({ size }: { size: number }) {
  const phase = useCycle(864);
  const unit = size / 100;
  const move = (...points: number[]) =>
    phase.interpolate({
      inputRange: points.map((_, index) => index / (points.length - 1)),
      outputRange: points.map((point) => point * unit),
    });
  const lift = move(0, -6, -8, -6, 0, -5, -7, -5, 0);
  const lean = phase.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: ["-3deg", "4deg", "-2deg", "4deg", "-3deg"],
  });
  return (
    <>
      <Animated.View
        style={{
          ...layer,
          opacity: phase.interpolate({
            inputRange: [0, 0.13, 0.38, 0.5, 0.63, 0.88, 1],
            outputRange: [0, 1, 0.95, 0, 1, 0.95, 0],
          }),
          transform: [{ translateX: move(8, 1, -7, -13, 8, 1, -7, -13, 8) }],
        }}
      >
        {drawing(streaks, size)}
      </Animated.View>
      <Animated.View
        style={{
          ...layer,
          width: size,
          height: size,
          transform: [
            { translateX: move(0, 2, 0, -2, 0) },
            { translateY: lift },
            { rotate: lean },
          ],
        }}
      >
        <Animated.View
          style={{
            ...layer,
            transform: [
              { translateX: move(0, -4, 0, -4, 0) },
              { translateY: move(-3, 2, 3, -1, -3, 2, 3, -1, -3) },
            ],
          }}
        >
          {drawing(flameTail, size)}
        </Animated.View>
        <Animated.View
          style={{
            ...layer,
            transform: [
              { translateX: move(3, 0, -5, 0, 3) },
              { translateY: move(0, 3, 0, 3, 0) },
            ],
          }}
        >
          {drawing(heels, size)}
        </Animated.View>
        {/* Give the head the same stacking context as the moving tail and fists. */}
        <View style={layer}>{drawing(fireball, size)}</View>
        <Animated.View
          style={{
            ...layer,
            transform: [
              { translateX: move(-3, 0, 7, 0, -3) },
              { translateY: move(3, -2, -8, -2, 3) },
            ],
          }}
        >
          {drawing(leftFist, size)}
        </Animated.View>
        <Animated.View
          style={{
            ...layer,
            transform: [
              { translateX: move(2, 0, -7, 0, 2) },
              { translateY: move(-5, 0, 7, 0, -5) },
            ],
          }}
        >
          {drawing(rightFist, size)}
        </Animated.View>
      </Animated.View>
    </>
  );
}

// A quick double ring, an anxious tilt, then a rest. Keep the sweat drop
// moving downwards even as the dial rocks underneath it.
function Alarm({ size }: { size: number }) {
  const phase = useCycle(2592);
  const hop = phase.interpolate({
    inputRange: [0, 0.04, 0.1, 0.17, 0.21, 0.27, 0.34, 0.44, 0.55, 0.68, 1],
    outputRange: [0, -6, -4, 0, -6, -4, 0, 0, -2, 0, 0].map(
      (offset) => (offset * size) / 100,
    ),
  });
  const wobble = phase.interpolate({
    inputRange: [
      0, 0.035, 0.07, 0.105, 0.14, 0.17, 0.205, 0.24, 0.275, 0.31, 0.35, 0.43,
      0.58, 0.68, 1,
    ],
    outputRange: [0, -11, 11, -10, 8, 0, -10, 11, -9, 9, -6, -3, -7, 0, 0].map(
      (angle) => angle + "deg",
    ),
  });
  return (
    <>
      <Animated.View
        style={{
          ...layer,
          transform: [{ translateY: hop }, { rotate: wobble }],
        }}
      >
        {drawing(waitingClock, size)}
      </Animated.View>
      <Animated.View
        style={{
          ...layer,
          opacity: phase.interpolate({
            inputRange: [0, 0.045, 0.13, 0.17, 0.225, 0.33, 0.41, 1],
            outputRange: [0.15, 1, 1, 0.2, 1, 1, 0.15, 0.15],
          }),
          transform: [{ translateY: hop }],
        }}
      >
        {drawing(alarmEcho, size)}
      </Animated.View>
      <Animated.View
        style={{
          ...layer,
          opacity: phase.interpolate({
            inputRange: [0, 0.27, 0.36, 0.72, 0.8, 1],
            outputRange: [0, 0, 1, 1, 0, 0],
          }),
          transform: [
            {
              translateY: phase.interpolate({
                inputRange: [0, 0.3, 0.56, 0.8, 1],
                outputRange: [0, -0.09, 0, 0.17, 0].map(
                  (offset) => offset * size,
                ),
              }),
            },
          ],
        }}
      >
        {drawing(sweat, size)}
      </Animated.View>
    </>
  );
}

const resting: Record<Focus, Picture> = {
  all: stormCloud,
  running: restingSpark,
  need: quietClock,
  finished: sleepCloud,
};
const sprintFrame = [streaks, flameTail, heels, fireball, leftFist, rightFist];
const alarmFrame = [waitingClock, alarmEcho, sweat];

export const WeatherActor = memo(function WeatherActor({
  kind,
  active,
  size,
}: {
  kind: Focus;
  active: boolean;
  size: number;
}) {
  const animate = useMotion();
  const sprint = kind === "running" && active;
  const alarm = kind === "need" && active;
  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{
        width: size,
        height: size,
        opacity: active || kind === "all" ? 1 : 0.75,
      }}
    >
      <View
        style={{
          ...layer,
          left: size * 0.2,
          top: size * 0.87,
          width: size * 0.6,
          height: size * 0.085,
          borderRadius: size * 0.1,
          backgroundColor: "#38578E",
          opacity: 0.16,
        }}
      />
      {animate && sprint ? (
        <Sprint size={size} />
      ) : animate && alarm ? (
        <Alarm size={size} />
      ) : (
        (sprint ? sprintFrame : alarm ? alarmFrame : [resting[kind]]).map(
          (icon, index) => (
            <View style={layer} key={index}>
              {drawing(icon, size)}
            </View>
          ),
        )
      )}
    </View>
  );
});
