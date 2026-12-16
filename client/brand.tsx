import React, { useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { ActionRow } from "./action-row";
import { overviewName, towerName } from "./design";
import { bannerSky, OrbitMark, Panorama, Wordmark } from "./orbit";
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

// The tower's banner. The sidebar already counts sessions by stage, so the
// banner only says how much lies ahead.
export function Hero({
  headline,
  color,
  detail,
  narrow,
}: {
  headline: string;
  color: string;
  detail: string;
  narrow: boolean;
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
  );
}
