import React, { useEffect } from "react";
import { View } from "react-native";
import type { PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { mountBrandRow } from "./bridge";
import { panelPalette } from "./contrast";
import { useData } from "./data";
import { sizesFor, towerName } from "./design";
import { OrbitMark } from "./orbit";
import { Colors, Metrics, T, useColors, useSizes } from "./ui";

function Waiting({ count }: { count: number }) {
  const colors = useColors();
  const sizes = useSizes();
  return (
    <View
      accessibilityLabel={count + " 个会话等你处理"}
      style={{
        minWidth: sizes.secondary + 9,
        paddingHorizontal: 6,
        marginRight: 6,
        borderRadius: 20,
        alignItems: "center",
        backgroundColor: colors.dark
          ? "rgba(255,180,111,0.14)"
          : "rgba(163,75,15,0.1)",
      }}
    >
      <T
        tabular
        bold
        size={sizes.secondary}
        color={colors.dark ? "#FFBC80" : "#8B380C"}
      >
        {count} 待应答
      </T>
    </View>
  );
}

function HeaderIcon({ size }: { size: number }) {
  return <OrbitMark size={Math.max(19, size)} />;
}

export function BrandRow(props: PluginSidebarItemProps) {
  const { view, prefs } = useData();
  const sizes = sizesFor(props.layout);
  useEffect(mountBrandRow, []);
  // The badge sits above the sidebar's own counts, so it covers the same
  // hosts and projects. The tower itself still totals every host.
  const count = view && prefs.status === "ready" ? view.root.need : 0;
  return (
    <Colors.Provider
      value={panelPalette(props.theme.colors, props.theme.appearance)}
    >
      <Metrics.Provider value={sizes}>
        <SidebarRow
          icon={HeaderIcon}
          label={towerName}
          active={props.currentScreen?.screenId === "space"}
          onPress={() => props.openScreen({ screenId: "space" })}
          trailing={count ? <Waiting count={count} /> : undefined}
        />
      </Metrics.Provider>
    </Colors.Provider>
  );
}
