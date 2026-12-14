import React, { useEffect } from "react";
import { View } from "react-native";
import type { PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { FleetContext, LiveBolt, type Fleet } from "./brand";
import { mountBrandRow } from "./bridge";
import { panelPalette } from "./contrast";
import { useData } from "./data";
import { sizesFor, storm } from "./design";
import { visibleRoot } from "./model";
import { Colors, Metrics, T, useColors, useSizes } from "./ui";

// How many sessions wait for the user, beside the row that leads to them.
function Waiting({ count }: { count: number }) {
  const colors = useColors();
  const sizes = useSizes();
  return (
    <View
      accessibilityLabel={count + " 个会话等你拍板"}
      style={{
        minWidth: sizes.secondary + 9,
        paddingHorizontal: 6,
        marginRight: 6,
        borderRadius: 20,
        alignItems: "center",
        backgroundColor: colors.dark
          ? "rgba(255,210,63,0.2)"
          : "rgba(181,122,0,0.14)",
      }}
    >
      <T
        tabular
        bold
        size={sizes.secondary}
        color={colors.dark ? storm.bolt : storm.boltInk}
      >
        {count}
      </T>
    </View>
  );
}

// The brand's row in Paseo's own header, under any sidebar view: the living
// bolt, the name, and how many sessions wait. One press opens the radar.
export function BrandRow(props: PluginSidebarItemProps) {
  const { hosts, view, prefs } = useData();
  const sizes = sizesFor(props.layout);
  useEffect(mountBrandRow, []);
  // Every host at once, minus the projects the user chose to hide.
  const all =
    view && prefs.status === "ready"
      ? visibleRoot(view.all, prefs.values)
      : undefined;
  const fleet: Fleet = {
    online: hosts.filter((host) => host.status === "online").length,
    total: all?.total ?? 0,
    need: all?.need ?? 0,
    running: all?.counts.running ?? 0,
    finished: all?.counts.finished ?? 0,
  };
  return (
    <Colors.Provider value={panelPalette(props.theme.colors)}>
      <Metrics.Provider value={sizes}>
        <FleetContext.Provider value={fleet}>
          <SidebarRow
            icon={LiveBolt}
            label={sizes.finger ? "雷霆嘎巴 · 雷达站" : "雷霆嘎巴"}
            active={props.currentScreen?.screenId === "space"}
            onPress={() => props.openScreen({ screenId: "space" })}
            trailing={fleet.need ? <Waiting count={fleet.need} /> : undefined}
          />
        </FleetContext.Provider>
      </Metrics.Provider>
    </Colors.Provider>
  );
}
