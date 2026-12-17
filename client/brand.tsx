import React, { useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { ActionRow } from "./action-row";
import { overviewName, towerName } from "./design";
import type { stageCounts } from "./model";
import { bannerSky, OrbitMark, Panorama, Wordmark } from "./orbit";
import { StageReadout } from "./stage-readout";
import { descriptions, focuses, stageLabels } from "./stages";
import { row, T, useColors, useSizes } from "./ui";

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
  color,
  detail,
  narrow,
  fleet,
}: {
  headline: string;
  color: string;
  detail: string;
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
          paddingRight: slim ? 14 : 22,
          paddingVertical: slim ? 10 : 14,
          minHeight: slim ? 92 : 112,
          justifyContent: "center",
          alignItems: "flex-start",
          gap: slim ? 3 : 6,
        }}
      >
        {!pair && <Panorama />}
        <View style={{ ...row, gap: 10 }}>
          {!slim && <OrbitMark size={28} />}
          <Wordmark
            small={slim || width < 560 || large}
            name={towerName}
            tag="TOWER"
          />
        </View>
        <View style={{ gap: 2, maxWidth: pair ? "100%" : "62%" }}>
          <T bold size={slim ? sizes.title + 2 : 18} color={color} lines={2}>
            {headline}
          </T>
          <T muted size={sizes.control} lines={2}>
            {detail}
          </T>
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
              alignItems: "center",
              justifyContent: "center",
              paddingTop: 6,
              paddingBottom: 9,
            }}
          >
            <StageReadout
              stage={stage}
              selected={false}
              count={fleet[stage]}
              total={fleet.all}
              compact={slim}
              tight={slim}
            />
          </View>
        ))}
      </View>
    </View>
  );
}
