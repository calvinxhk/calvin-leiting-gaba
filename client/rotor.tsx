import React, { memo, useEffect, useState } from "react";
import {
  Animated,
  Easing,
  Image,
  Platform,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import {
  dayAft,
  dayFore,
  dayHull,
  daySky,
  nightAft,
  nightFore,
  nightHull,
  nightSky,
} from "./rotor-media";

// In artwork coordinates (936 × 1404), the inner edge of the housing
// projects to an ellipse with semi-axes 376 and 287.5. The two decks sit
// on opposite sides of its mid-plane, 14 pixels apart along the shaft.
// Oversample the browser compositor layer to retain thin bracing on Retina.
const turn = 78_000;
const resolution = Platform.OS === "web" ? 2 : 1;
const side = 812 * resolution;
const percent = (n: number, span: number) =>
  ((100 * n) / span + "%") as `${number}%`;
const projection = [
  { rotate: "-40.32deg" },
  { scaleY: 287.5 / 376 },
  { scale: 1 / resolution },
];
const fill = {
  position: "absolute",
  width: "100%",
  height: "100%",
  left: 0,
  top: 0,
} as const;
const still = {
  accessible: false,
  resizeMode: "stretch",
  fadeDuration: 0,
} as const;
const web =
  Platform.OS === "web"
    ? StyleSheet.create({
        spin: {
          animationKeyframes: [
            {
              from: { transform: "rotate(0deg)" },
              to: { transform: "rotate(360deg)" },
            },
          ],
          animationTimingFunction: "linear",
          animationDuration: turn + "ms",
          animationIterationCount: "infinite",
        } as ViewStyle,
      })
    : undefined;

// Each image is a complete, independent plane. Only its angle changes.
// The projection and the offsets along the axle stay in the parent frame.
export const Rotor = memo(function Rotor({ dark }: { dark: boolean }) {
  const [ready, loaded] = useState(0);
  const [phase] = useState(() => new Animated.Value(0));
  // Keep the original photograph until every layer has decoded. Duplicate
  // load events count once. A missing texture leaves the photograph intact.
  const running = ready === (1 | 2 | 4 | 8);
  useEffect(() => {
    if (web || !running) return;
    const loop = Animated.loop(
      Animated.timing(phase, {
        toValue: 1,
        duration: turn,
        easing: Easing.linear,
        isInteraction: false,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [running, phase]);
  const rotation = web
    ? web.spin
    : {
        transform: [
          {
            rotate: phase.interpolate({
              inputRange: [0, 1],
              outputRange: ["0deg", "360deg"],
            }),
          },
        ],
      };
  const load = (id: number) => () => loaded((bits) => bits | id);
  function deck(front: boolean) {
    const x = 438 + (front ? 5 : -7);
    const y = 948 + (dark ? 0 : 33) + (front ? 3 : -4);
    const texture = dark
      ? front
        ? nightFore
        : nightAft
      : front
        ? dayFore
        : dayAft;
    return (
      <View
        style={{
          position: "absolute",
          width: percent(side, 936),
          height: percent(side, 1404),
          left: percent(x - side / 2, 936),
          top: percent(y - side / 2, 1404),
          transform: projection,
        }}
      >
        <Animated.View
          testID={front ? "station-fore" : "station-aft"}
          style={[fill, running && rotation]}
        >
          <Image
            {...still}
            style={fill}
            source={texture}
            onLoad={load(front ? 4 : 2)}
          />
        </Animated.View>
      </View>
    );
  }
  return (
    <View testID="station-rotor" style={{ ...fill, opacity: running ? 1 : 0 }}>
      <Image
        {...still}
        style={fill}
        source={dark ? nightSky : daySky}
        onLoad={load(1)}
      />
      {deck(false)}
      {deck(true)}
      <Image
        {...still}
        style={fill}
        source={dark ? nightHull : dayHull}
        onLoad={load(8)}
      />
    </View>
  );
});
