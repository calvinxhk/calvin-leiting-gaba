import React, { useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { ActionRow } from "./action-row";
import { overviewName, towerName } from "./design";
import type { stageCounts } from "./model";
import { bannerSky, OrbitMark, Panorama, Wordmark } from "./orbit";
import { Icon } from "./icons";
import { StageReadout } from "./stage-readout";
import { descriptions, focuses, stageLabels } from "./stages";
import { row, wrap, T, useColors, useSizes } from "./ui";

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

// The tower's banner: what lies ahead, and the whole fleet by stage. The
// sidebar may be narrowed to one host; these numbers always cover every
// online host.
export function Hero({
  headline,
  openLeads,
  color,
  online,
  narrow,
  fleet,
}: {
  headline: string;
  openLeads: () => void;
  color: string;
  online: string;
  narrow: boolean;
  fleet: ReturnType<typeof stageCounts>;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const { fontScale } = useWindowDimensions();
  const [width, measure] = useState(0);
  const large = fontScale > 1.2;
  const slim = narrow || width < 450 * fontScale;
  const pair = width > 0 && width < 253 * fontScale;
  const inline = width >= 580 * Math.max(1, fontScale);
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
          paddingHorizontal: slim ? 12 : 18,
          paddingVertical: slim ? 5 : 9,
          alignItems: "flex-start",
        }}
      >
        {!pair && <Panorama />}
        <View
          style={{
            ...(inline ? { ...wrap, columnGap: 24 } : { gap: 1 }),
            maxWidth: pair ? "100%" : "70%",
          }}
        >
          <View style={{ ...wrap, columnGap: 10, rowGap: 1 }}>
            {!slim && <OrbitMark size={23} />}
            <Wordmark
              small={slim || width < 560 || large}
              name={towerName}
              abbreviated={width < 330 * fontScale || (slim && large)}
              tag="TOWER"
            />
            <T tabular muted size={sizes.control}>
              {online}
            </T>
          </View>
          <View style={{ marginLeft: -6, alignItems: "flex-start" }}>
            <ActionRow label={"查看先机 · " + headline} on={openLeads}>
              <T bold size={slim ? sizes.title : 18} color={color} lines={2}>
                {headline}
              </T>
              <Icon name="down" color={color} />
            </ActionRow>
          </View>
        </View>
      </View>
      <View
        role="group"
        aria-label="全部主机读数"
        style={{
          ...row,
          flexWrap: "wrap",
          gap: 0,
          borderTopWidth: 1,
          borderTopColor: colors.border,
        }}
      >
        {focuses.map((stage) => (
          <View
            key={stage}
            accessible
            accessibilityLabel={
              stageLabels[stage] +
              " " +
              fleet[stage] +
              " · " +
              descriptions[stage]
            }
            style={{
              minWidth: 0,
              flexBasis: pair ? "50%" : "25%",
              flexDirection: inline ? "row-reverse" : "column",
              gap: inline ? 7 : 0,
              alignItems: "center",
              justifyContent: "center",
              paddingVertical: inline ? 8 : 5,
            }}
          >
            <StageReadout
              stage={stage}
              selected={false}
              count={fleet[stage]}
              total={fleet.all}
              compact
              tight={!inline}
            />
          </View>
        ))}
      </View>
    </View>
  );
}
