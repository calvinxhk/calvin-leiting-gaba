import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Animated,
  useWindowDimensions,
  Easing,
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";
import { Icon as PaseoIcon } from "@getpaseo/plugin/client/ui";
import { overviewName, storm } from "./design";
import { Icon, tooltip } from "./icons";
import type { State } from "./model";
import type { Focus } from "./sidebar";
import { Colors, keyboardFocus, row, useMotion, useSizes } from "./ui";

const bolt =
  "M23.6 5.2 9.3 22.1c-.6.7-.1 1.8.8 1.8h7.6l-2.3 9.9c-.3 1.1 1.1 1.8 1.8.9l13.9-17c.6-.7.1-1.8-.8-1.8h-7.4l2.5-9.8c.3-1.1-1.1-1.8-1.8-.9Z";

// 雷霆: an electric bolt on a storm tile. 嘎巴: the short cracks beside it.
export function logoMark() {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">' +
    '<defs><linearGradient id="calvin-storm" x1="0" y1="0" x2="1" y2="1">' +
    `<stop offset="0" stop-color="${storm.glow}"/>` +
    `<stop offset="1" stop-color="${storm.mid}"/>` +
    "</linearGradient></defs>" +
    '<rect width="40" height="40" rx="11" fill="url(#calvin-storm)"/>' +
    `<path d="${bolt}" fill="${storm.bolt}"/>` +
    `<path d="M30.4 8.6 33 6M32.2 12.6h3.4M8.2 31.4l-2.6 2.6M7.4 27.4H4" fill="none" stroke="${storm.bolt}" stroke-width="1.7" stroke-linecap="round" opacity=".7"/>` +
    "</svg>"
  );
}
function glyph(color: string) {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">' +
    `<path d="${bolt}" fill="${color}"/></svg>`
  );
}
// A long fork of lightning, drawn across the banner behind the wordmark.
function fork(color: string) {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">' +
    `<path d="M92 2 58 44l16 4-34 32 12 5-36 33" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>` +
    `<path d="m66 46 28 14-14 20M48 82l-22-6" fill="none" stroke="${color}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>` +
    "</svg>"
  );
}

export type Fleet = {
  // Hosts in view that are connected: all of them, or the one being watched.
  online: number;
  scoped?: boolean;
  total: number;
  need: number;
  running: number;
  finished: number;
};
// What the fleet is doing, for the bolt that Paseo's own row draws.
export const FleetContext = createContext<Fleet | null>(null);

// One line in the plugin's own voice: what the fleet is doing and where to
// look next. 轰隆隆 is work in progress, 嘎巴 is the snap of a finished turn.
export function fleetLine(fleet: Fleet): {
  state: State;
  text: string;
  focus?: Focus;
} {
  if (!fleet.online)
    return {
      state: "closed",
      text: fleet.scoped ? "断电了，这台主机不在线" : "断电了，主机都不在线",
    };
  if (fleet.need)
    return {
      state: "permission",
      text: fleet.need + " 个会话等你拍板",
      focus: "need",
    };
  if (fleet.running)
    return {
      state: "running",
      text: "轰隆隆，" + fleet.running + " 个会话在干活",
      focus: "running",
    };
  if (fleet.finished)
    return {
      state: "finished",
      text: "嘎巴！" + fleet.finished + " 个会话收工",
      focus: "finished",
    };
  return fleet.total
    ? { state: "idle", text: "风平浪静，全员待命" }
    : { state: "idle", text: "万里无云，还没有会话" };
}

// What the bolt shouts when it is struck again and again.
const shouts = ["嘎巴！", "雷霆嘎巴！", "无情哈拉少！"];
export function shout(combo: number) {
  const word = shouts[(Math.max(1, combo) - 1) % shouts.length];
  return combo > shouts.length ? word + " ×" + combo : word;
}

const native = Platform.OS !== "web";
const strikeTip = tooltip("劈一下");

// A strike snaps to full in a blink and eases back.
function useStrike(motion: boolean) {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!motion) value.setValue(0);
    return () => value.stopAnimation();
  }, [motion, value]);
  const hit = useCallback(() => {
    if (!motion) return;
    value.stopAnimation();
    value.setValue(0);
    Animated.sequence([
      Animated.timing(value, {
        toValue: 1,
        duration: 80,
        easing: Easing.out(Easing.quad),
        useNativeDriver: native,
      }),
      Animated.timing(value, {
        toValue: 0,
        duration: 460,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: native,
      }),
    ]).start();
  }, [motion, value]);
  return [value, hit] as const;
}

// The bolt hums while sessions run, faster when more of them do.
function useCharge(motion: boolean, running: number) {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!motion || !running) {
      value.setValue(0);
      return;
    }
    const half = Math.max(420, 1150 - running * 90);
    const step = (toValue: number) =>
      Animated.timing(value, {
        toValue,
        duration: half,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: native,
      });
    const loop = Animated.loop(Animated.sequence([step(1), step(0)]));
    loop.start();
    return () => loop.stop();
  }, [motion, running, value]);
  return value;
}

function boltTint(dark: boolean | undefined, fallback: string, lit: boolean) {
  return lit ? (dark ? storm.bolt : storm.boltInk) : fallback;
}

// The living bolt: it hums while sessions run, turns electric while one waits
// for the user, and strikes the moment another one starts waiting.
export function LiveBolt({ size, color }: { size: number; color: string }) {
  const fleet = useContext(FleetContext);
  const colors = useContext(Colors);
  const touch = useSizes().finger;
  const motion = useMotion();
  const [strike, hit] = useStrike(motion);
  const charge = useCharge(motion, fleet?.running ?? 0);
  const need = fleet?.need ?? 0;
  const before = useRef(need);
  useEffect(() => {
    if (need > before.current) hit();
    before.current = need;
  }, [need, hit]);
  const tint = boltTint(colors?.dark, color, need > 0);
  return (
    <Animated.View
      style={{
        opacity: charge.interpolate({
          inputRange: [0, 1],
          outputRange: [1, touch ? 0.84 : 0.5],
        }),
        transform: [
          {
            scale: strike.interpolate({
              inputRange: [0, 1],
              outputRange: [1, touch ? 1.12 : 1.5],
            }),
          },
          {
            rotate: strike.interpolate({
              inputRange: [0, 1],
              outputRange: ["0deg", "-16deg"],
            }),
          },
        ],
      }}
    >
      <PaseoIcon
        icon={{ svg: touch ? logoMark() : glyph(tint) }}
        size={touch ? Math.max(21, size) : size}
        color={tint}
      />
    </Animated.View>
  );
}

// The way into the radar from the sidebar's own toolbar. It is only drawn
// while the brand row in Paseo's header is switched off.
export function RadarButton({ fleet, on }: { fleet: Fleet; on: () => void }) {
  const colors = useContext(Colors);
  const sizes = useSizes();
  const [hovered, hover] = useState(false);
  const [focused, focus] = useState(false);
  const label = "打开" + overviewName + " · " + fleetLine(fleet).text;
  const tip = useMemo(() => tooltip(label), [label]);
  return (
    <FleetContext.Provider value={fleet}>
      <Pressable
        ref={tip}
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={on}
        onHoverIn={() => hover(true)}
        onHoverOut={() => hover(false)}
        onFocus={() => focus(keyboardFocus())}
        onBlur={() => focus(false)}
        style={({ pressed }) => ({
          width: sizes.hit,
          height: sizes.hit,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: sizes.radius,
          borderWidth: 1,
          borderColor: focused ? colors.accentText : "transparent",
          backgroundColor: hovered ? colors.surface2 : undefined,
          cursor: "pointer",
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <LiveBolt size={sizes.symbol + 4} color={colors.foreground} />
      </Pressable>
    </FleetContext.Provider>
  );
}

export type Gauge = {
  name: string;
  label: string;
  count: number;
  // Counts worth a second look are drawn in the bolt's colour.
  loud?: boolean;
};

// The brand's creative area, at the top of the radar. The bolt is a toy: every
// press strikes, and quick presses build a combo. The gauges filter the page.
export function Hero({
  fleet,
  hostsOnline,
  hostsTotal,
  gauges,
  picked,
  pick,
  next,
  narrow,
}: {
  fleet: Fleet;
  hostsOnline: number;
  hostsTotal: number;
  gauges: Gauge[];
  picked: string;
  pick: (name: string) => void;
  // Opens the session that has waited longest for the user.
  next?: () => void;
  narrow: boolean;
}) {
  const sizes = useSizes();
  const motion = useMotion();
  const [strike, hit] = useStrike(motion);
  const charge = useCharge(motion, fleet.running);
  const flicker = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(1)).current;
  const [combo, count] = useState(0);
  const [hovered, hover] = useState("");
  const [focused, focus] = useState("");
  const cooling = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const line = fleetLine(fleet);
  const tile = narrow ? 50 : 54;
  const { fontScale, width } = useWindowDimensions();
  const largeType = narrow && sizes.finger && (fontScale > 1.15 || width < 320);

  // Another session started waiting: the banner strikes on its own.
  const before = useRef(fleet.need);
  useEffect(() => {
    if (fleet.need > before.current) hit();
    before.current = fleet.need;
  }, [fleet.need, hit]);

  // Distant lightning every few seconds while hosts are connected.
  useEffect(() => {
    if (!motion || !fleet.online) return;
    let timer: ReturnType<typeof setTimeout>;
    let active = true;
    const flash = (toValue: number, duration: number) =>
      Animated.timing(flicker, {
        toValue,
        duration,
        useNativeDriver: native,
      });
    const wait = () => {
      if (!active) return;
      timer = setTimeout(
        () => {
          Animated.sequence([
            flash(1, 60),
            flash(0.2, 90),
            flash(0.8, 50),
            flash(0, 380),
          ]).start(wait);
        },
        5200 + Math.random() * 6400,
      );
    };
    wait();
    return () => {
      active = false;
      clearTimeout(timer);
      flicker.stopAnimation();
      flicker.setValue(0);
    };
  }, [motion, fleet.online, flicker]);
  useEffect(
    () => () => {
      if (cooling.current) clearTimeout(cooling.current);
    },
    [],
  );

  function crack() {
    hit();
    count((previous) => previous + 1);
    if (cooling.current) clearTimeout(cooling.current);
    cooling.current = setTimeout(() => count(0), 1500);
    pop.stopAnimation();
    pop.setValue(0);
    if (!motion) return;
    Animated.timing(pop, {
      toValue: 1,
      duration: 900,
      easing: Easing.out(Easing.quad),
      useNativeDriver: native,
    }).start();
  }
  const frame = (name: string) =>
    focused === name ? storm.bolt : "rgba(255,255,255,0.14)";
  const banner = {
    borderRadius: 18,
    overflow: "hidden",
    padding: narrow ? 14 : 15,
    gap: narrow ? 12 : 10,
    backgroundColor: storm.deep,
    backgroundImage: `linear-gradient(135deg, ${storm.deep} 0%, ${storm.mid} 64%, #4B31BD 100%)`,
  } as object;
  return (
    <View style={banner}>
      <Animated.View
        pointerEvents="none"
        style={{
          position: "absolute",
          right: narrow ? -34 : 6,
          top: narrow ? -26 : -18,
          opacity: Animated.add(
            Animated.multiply(flicker, 0.42),
            Animated.multiply(strike, 0.7),
          ).interpolate({
            inputRange: [0, 1],
            outputRange: [0.13, 1],
            extrapolate: "clamp",
          }),
          transform: [{ rotate: "8deg" }],
        }}
      >
        <PaseoIcon
          icon={{ svg: fork(storm.bolt) }}
          size={narrow ? 190 : 250}
          color={storm.bolt}
        />
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 0,
          bottom: 0,
          backgroundColor: storm.paper,
          opacity: Animated.add(
            Animated.multiply(strike, 0.3),
            Animated.multiply(flicker, 0.06),
          ),
        }}
      />
      <View style={{ ...row, gap: narrow ? 12 : 16 }}>
        <View style={{ width: tile, height: tile }}>
          <Animated.View
            pointerEvents="none"
            style={
              {
                position: "absolute",
                left: tile * 0.15,
                top: tile * 0.15,
                width: tile * 0.7,
                height: tile * 0.7,
                borderRadius: tile,
                // A soft halo where the platform can blur one.
                boxShadow: `0 0 ${tile * 0.55}px ${tile * 0.28}px ${storm.glow}`,
                opacity: charge.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.35, 0.95],
                }),
              } as object
            }
          />
          <Pressable
            ref={strikeTip}
            accessibilityRole="button"
            accessibilityLabel="雷霆嘎巴 · 劈一下"
            onPress={crack}
            onHoverIn={() => hover("bolt")}
            onHoverOut={() => hover("")}
            onFocus={() => keyboardFocus() && focus("bolt")}
            onBlur={() => focus("")}
            style={{
              borderRadius: tile * 0.3,
              borderWidth: 2,
              borderColor: focused === "bolt" ? storm.bolt : "transparent",
              margin: -2,
              cursor: "pointer",
            }}
          >
            <Animated.View
              pointerEvents="none"
              style={{
                transform: [
                  {
                    scale: strike.interpolate({
                      inputRange: [0, 1],
                      outputRange: [
                        motion && hovered === "bolt" ? 1.07 : 1,
                        1.24,
                      ],
                    }),
                  },
                  {
                    rotate: strike.interpolate({
                      inputRange: [0, 1],
                      outputRange: ["0deg", "-11deg"],
                    }),
                  },
                ],
              }}
            >
              <PaseoIcon
                icon={{ svg: logoMark() }}
                size={tile}
                color={storm.bolt}
              />
            </Animated.View>
          </Pressable>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View
            style={{ ...row, gap: 8, flexWrap: largeType ? "wrap" : "nowrap" }}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{
                color: storm.paper,
                fontSize: narrow ? 24 : 28,
                lineHeight: narrow ? 32 : 35,
                fontWeight: "900",
                fontStyle: "italic",
                letterSpacing: narrow ? 3 : 5,
              }}
            >
              雷霆嘎巴
            </Text>
            <Text
              style={{
                color: storm.bolt,
                fontSize: sizes.secondary,
                fontWeight: "700",
                letterSpacing: 1,
                borderWidth: 1,
                borderColor: "rgba(255,210,63,0.5)",
                borderRadius: 6,
                paddingHorizontal: 6,
                paddingVertical: 1,
              }}
            >
              {overviewName}
            </Text>
          </View>
          <Animated.View
            style={{
              opacity: combo
                ? pop.interpolate({
                    inputRange: [0, 0.85, 1],
                    outputRange: [0, 0, 1],
                  })
                : 1,
            }}
          >
            <Text
              numberOfLines={2}
              style={{
                color: storm.haze,
                fontSize: narrow ? sizes.control + 1 : 15,
                lineHeight: narrow ? 20 : 22,
              }}
            >
              {line.text}
            </Text>
          </Animated.View>
          {combo > 0 && (
            <Animated.View
              pointerEvents="none"
              style={{
                position: "absolute",
                left: 0,
                bottom: 0,
                right: 0,
                opacity: pop.interpolate({
                  inputRange: [0, 0.7, 1],
                  outputRange: [1, 1, 0],
                }),
                transform: [
                  {
                    translateY: pop.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0, -4],
                    }),
                  },
                  { rotate: "-2deg" },
                ],
              }}
            >
              <Text
                accessibilityLiveRegion="polite"
                style={{
                  alignSelf: "flex-start",
                  color: storm.deep,
                  backgroundColor: storm.bolt,
                  fontSize: sizes.control + 1,
                  fontWeight: "900",
                  paddingHorizontal: 8,
                  paddingVertical: 2,
                  borderRadius: 8,
                  overflow: "hidden",
                }}
              >
                {shout(combo)}
              </Text>
            </Animated.View>
          )}
        </View>
        {next && !narrow && (
          <Strike label={"劈下一个 · " + fleet.need} on={next} />
        )}
      </View>
      {next && narrow && (
        <Strike label={"劈下一个 · " + fleet.need} on={next} fill />
      )}
      <View style={{ ...row, flexWrap: "wrap", gap: narrow ? 6 : 8 }}>
        {gauges.map((gauge) => {
          const chosen = picked === gauge.name;
          return (
            <Pressable
              key={gauge.name}
              accessibilityRole="button"
              accessibilityState={{ selected: chosen }}
              accessibilityLabel={"只看" + gauge.label + " · " + gauge.count}
              onPress={() => pick(chosen ? "" : gauge.name)}
              onHoverIn={() => hover(gauge.name)}
              onHoverOut={() => hover("")}
              onFocus={() => keyboardFocus() && focus(gauge.name)}
              onBlur={() => focus("")}
              style={({ pressed }) => ({
                flexGrow: 1,
                flexBasis: largeType ? "45%" : "21%",
                flexDirection: narrow ? "column" : "row",
                alignItems: "center",
                justifyContent: "center",
                gap: narrow ? 0 : 8,
                minHeight: sizes.finger ? 52 : 42,
                paddingVertical: narrow ? 7 : 5,
                paddingHorizontal: narrow ? 4 : 6,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: chosen ? storm.bolt : frame(gauge.name),
                backgroundColor: chosen
                  ? "rgba(255,210,63,0.16)"
                  : hovered === gauge.name
                    ? "rgba(255,255,255,0.13)"
                    : "rgba(255,255,255,0.07)",
                cursor: "pointer",
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Text
                style={{
                  color: gauge.loud && gauge.count ? storm.bolt : storm.paper,
                  fontSize: narrow ? 20 : 22,
                  textAlign: narrow ? "center" : "left",
                  lineHeight: narrow ? 26 : 30,
                  fontWeight: "800",
                  fontVariant: ["tabular-nums"],
                }}
              >
                {gauge.count}
              </Text>
              <Text
                numberOfLines={1}
                style={{
                  color: storm.haze,
                  fontSize: sizes.secondary,
                  textAlign: narrow ? "center" : "left",
                }}
              >
                {gauge.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {narrow && (
        <View style={{ ...row, gap: 6 }}>
          <View
            style={{
              width: 7,
              height: 7,
              borderRadius: 4,
              backgroundColor:
                hostsOnline && hostsOnline === hostsTotal
                  ? "#5BE49B"
                  : storm.bolt,
            }}
          />
          <Text
            style={{
              flexShrink: 1,
              color: storm.haze,
              fontSize: sizes.secondary,
            }}
          >
            {hostsTotal
              ? hostsOnline + "/" + hostsTotal + " 台主机在线 · 点闪电试试连击"
              : "还没有登记主机"}
          </Text>
        </View>
      )}
    </View>
  );
}

function Strike({
  label,
  on,
  fill,
}: {
  label: string;
  on: () => void;
  fill?: boolean;
}) {
  const sizes = useSizes();
  const [hovered, hover] = useState(false);
  const [focused, focus] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label + " · 打开最久未活动的待处理会话"}
      onPress={on}
      onHoverIn={() => hover(true)}
      onHoverOut={() => hover(false)}
      onFocus={() => focus(keyboardFocus())}
      onBlur={() => focus(false)}
      style={({ pressed }) => ({
        ...row,
        gap: 4,
        justifyContent: "center",
        alignSelf: fill ? "stretch" : "center",
        minHeight: sizes.finger ? sizes.hit : 36,
        paddingHorizontal: 14,
        borderRadius: 12,
        borderWidth: 2,
        borderColor: focused ? storm.paper : storm.bolt,
        backgroundColor: storm.bolt,
        cursor: "pointer",
        opacity: pressed ? 0.75 : 1,
        transform: [{ scale: hovered ? 1.04 : 1 }],
      })}
    >
      <Text
        style={{
          color: storm.deep,
          fontSize: sizes.control + 1,
          fontWeight: "800",
          fontVariant: ["tabular-nums"],
        }}
      >
        {label}
      </Text>
      <Icon name="right" color={storm.deep} />
    </Pressable>
  );
}
