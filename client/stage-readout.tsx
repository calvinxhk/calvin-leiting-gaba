import React, { memo, useEffect, useState } from "react";
import { Animated, Easing, Platform, Text, View } from "react-native";
import { row, T, useColors, useMotion, useSizes } from "./ui";
import { stageLabels, type Focus } from "./stages";

const Signal = memo(function Signal({
  waiting,
  color,
}: {
  waiting: boolean;
  color: string;
}) {
  const motion = useMotion();
  const [phase] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!motion) return;
    const loop = Animated.loop(
      Animated.timing(phase, {
        toValue: 1,
        duration: waiting ? 1880 : 1020,
        easing: Easing.linear,
        isInteraction: false,
        useNativeDriver: Platform.OS !== "web",
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [motion, phase, waiting]);
  function cycle(outputRange: number[]) {
    return phase.interpolate({
      inputRange: outputRange.map(
        (_, index) => index / (outputRange.length - 1),
      ),
      outputRange,
    });
  }
  // Only the signal moves. The label, metric and hit target stay fixed.
  return (
    <View
      accessible={false}
      pointerEvents="none"
      style={{
        ...row,
        justifyContent: "center",
        width: 14,
        height: 16,
        gap: 2,
      }}
    >
      {waiting ? (
        <>
          <Animated.View
            style={{
              position: "absolute",
              borderRadius: 8,
              width: 12,
              height: 12,
              backgroundColor: color,
              opacity: motion
                ? cycle([0.22, 0.05, 0.32, 0.09, 0.1, 0.15, 0.22])
                : 0.25,
              transform: motion
                ? [{ scale: cycle([0.85, 1.28, 0.88, 1.24, 1.1, 1, 0.85]) }]
                : [],
            }}
          />
          <View
            style={{
              width: 6,
              height: 6,
              borderRadius: 3,
              backgroundColor: color,
            }}
          />
        </>
      ) : (
        [
          [0.44, 0.92, 0.4, 0.7, 0.44],
          [1, 0.47, 0.85, 0.54, 1],
          [0.63, 0.32, 0.72, 0.95, 0.63],
        ].map((levels, index) => (
          <Animated.View
            key={index}
            style={{
              width: 2,
              height: motion ? 13 : 13 * levels[0],
              borderRadius: 1,
              backgroundColor: color,
              transform: motion ? [{ scaleY: cycle(levels) }] : [],
            }}
          />
        ))
      )}
    </View>
  );
});

export function StageReadout({
  stage,
  count,
  total,
  selected,
  compact,
  tight,
  unread,
}: {
  stage: Focus;
  count: number;
  total: number;
  selected: boolean;
  compact: boolean;
  tight: boolean;
  unread?: boolean;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const live = count > 0 && (stage === "running" || stage === "need");
  const tint = live
    ? stage === "running"
      ? colors.statusSuccess
      : colors.statusWarning
    : undefined;
  const baseSize = compact ? 18 : tight ? 23 : sizes.finger ? 29 : 26;
  const size = Math.min(
    baseSize,
    total >= 10000 ? 15 : total >= 1000 ? 18 : baseSize,
  );
  return (
    <>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
        style={{
          fontSize: size,
          lineHeight: Math.ceil(size * 1.25),
          fontWeight: "500",
          fontVariant: ["tabular-nums"],
          textAlign: "center",
          color:
            tint ||
            (count || selected ? colors.foreground : colors.foregroundMuted),
          maxWidth: "100%",
        }}
      >
        {count}
      </Text>
      <View
        style={{
          ...row,
          gap: tight ? 2 : 4,
          justifyContent: "center",
          maxWidth: "100%",
        }}
      >
        {live && tint && <Signal waiting={stage === "need"} color={tint} />}
        {unread && (
          <View
            accessible={false}
            style={{
              width: 7,
              height: 7,
              borderRadius: 4,
              backgroundColor: colors.lampSuccess,
            }}
          />
        )}
        <T
          bold={selected || live || unread}
          size={tight ? sizes.secondary : sizes.control}
          color={
            tint ||
            (selected || unread ? colors.accentText : colors.foregroundMuted)
          }
        >
          {stageLabels[stage]}
        </T>
      </View>
    </>
  );
}
