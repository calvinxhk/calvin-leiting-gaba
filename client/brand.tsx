import React, { useState } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { ActionRow } from "./action-row";
import { overviewName, towerName } from "./design";
import { Icon, tooltip } from "./icons";
import type { stageCounts } from "./model";
import { bannerSky, OrbitMark, Panorama, Wordmark } from "./orbit";
import { descriptions, focuses, stageLabels, type Focus } from "./stages";
import { StageReadout } from "./stage-readout";
import { keyboardFocus, row, T, useColors, useSizes } from "./ui";

type Fleet = ReturnType<typeof stageCounts> & {
  online: number;
  scoped?: boolean;
};

export function fleetLine(fleet: Fleet) {
  if (!fleet.online) return fleet.scoped ? "这台主机已离线" : "暂无在线主机";
  if (fleet.need) return fleet.need + " 个会话等你处理";
  if (fleet.running) return fleet.running + " 个会话执行中";
  return fleet.all ? "暂无待处理请求" : "还没有会话";
}

// Paseo may hide its native header entry. Keep one route to the dashboard.
export function RadarButton({ on }: { on: () => void }) {
  const sizes = useSizes();
  return (
    <ActionRow label={"打开" + overviewName} on={on}>
      <View style={{ width: sizes.hit - 12, alignItems: "center" }}>
        <OrbitMark size={sizes.finger ? 28 : 21} />
      </View>
    </ActionRow>
  );
}

const filters: Record<Focus, string> = {
  all: "",
  running: "执行中",
  need: "待处理",
  finished: stageLabels.finished,
};

export function Hero({
  fleet,
  hostsOnline,
  hostsTotal,
  picked,
  pick,
  next,
  narrow,
}: {
  fleet: Fleet;
  hostsOnline: number;
  hostsTotal: number;
  picked: string;
  pick: (name: string) => void;
  next?: () => void;
  narrow: boolean;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const { fontScale, height } = useWindowDimensions();
  const [hovered, hover] = useState<Focus>();
  const [focused, focus] = useState<Focus>();
  const [width, measure] = useState(0);
  const large = fontScale > 1.2;
  const slim = narrow || width < 450 * fontScale;
  const short = slim && sizes.finger && height < 720;
  const pair = width > 0 && width < 253 * fontScale;
  const online = hostsOnline + "/" + hostsTotal + " 台主机在线";

  return (
    <View
      onLayout={(event) => measure(event.nativeEvent.layout.width)}
      style={{
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 16,
        overflow: "hidden",
        backgroundColor: colors.surface1,
      }}
    >
      <View
        style={{
          backgroundColor: colors.dark ? bannerSky.dark : bannerSky.light,
          paddingLeft: slim ? 14 : 22,
          paddingVertical: short ? 6 : slim ? 12 : 16,
          minHeight: short ? 84 : slim ? 108 : 136,
          justifyContent: "center",
          alignItems: "flex-start",
          gap: short ? 1 : slim ? 4 : 7,
        }}
      >
        {!pair && <Panorama />}
        <View style={{ ...row, gap: 10, maxWidth: short ? "68%" : undefined }}>
          {!slim && <OrbitMark size={30} />}
          <Wordmark
            small={slim || width < 560 || large}
            name={towerName}
            tag="TOWER"
            abbreviated={short}
          />
          {short && (
            <T muted size={sizes.secondary}>
              {online}
            </T>
          )}
        </View>
        {!(short && next) && (
          <View style={{ gap: 2, maxWidth: pair ? "100%" : "62%" }}>
            <T
              bold
              size={slim ? sizes.title + 2 : 18}
              color={fleet.need ? colors.statusWarning : colors.foreground}
              lines={2}
            >
              {fleetLine(fleet)}
            </T>
            {!short && (
              <T muted size={sizes.control} lines={2}>
                {online}
              </T>
            )}
          </View>
        )}
        {next && (
          <ActionRow label={"处理下一个 · " + fleet.need} on={next}>
            <T bold size={sizes.control} color={colors.statusWarning}>
              {short ? "处理下一个 · " + fleet.need : "处理下一个"}
            </T>
            <Icon name="right" color={colors.statusWarning} />
          </ActionRow>
        )}
      </View>
      <View
        style={{
          ...row,
          flexWrap: "wrap",
          gap: 0,
          borderTopWidth: 1,
          borderTopColor: colors.border,
        }}
      >
        {focuses.map((stage) => {
          const selected = picked === filters[stage];
          const count = fleet[stage];
          const label =
            (stage === "all" ? "" : "只看") +
            stageLabels[stage] +
            " · " +
            count;
          return (
            <Pressable
              key={stage}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityHint={descriptions[stage]}
              accessibilityState={{ selected }}
              ref={tooltip(label + " · " + descriptions[stage])}
              onPress={() => pick(selected ? "" : filters[stage])}
              onFocus={() => keyboardFocus() && focus(stage)}
              onBlur={() => focus(undefined)}
              onHoverIn={() => hover(stage)}
              onHoverOut={() => hover(undefined)}
              style={({ pressed }) => ({
                minWidth: 0,
                minHeight: sizes.hit,
                flexBasis: pair ? "50%" : "25%",
                borderWidth: 1,
                borderRadius: 8,
                borderColor:
                  focused === stage ? colors.accentText : "transparent",
                alignItems: "center",
                justifyContent: "center",
                paddingTop: 6,
                paddingBottom: 9,
                backgroundColor: pressed
                  ? colors.selection
                  : hovered === stage
                    ? colors.surface2
                    : undefined,
                cursor: "pointer",
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <StageReadout
                stage={stage}
                selected={selected}
                count={count}
                total={fleet.all}
                compact={slim}
                tight={slim}
              />
              {selected && (
                <View
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    height: 2,
                    width: "56%",
                    bottom: -1,
                    backgroundColor:
                      stage === "need"
                        ? colors.statusWarning
                        : colors.accentText,
                  }}
                />
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
