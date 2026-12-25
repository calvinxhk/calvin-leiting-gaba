import React, { useState } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { densityNames, densityOf, setDensity } from "./density";
import { VoiceControl } from "./voice-control";
import { NamingControl } from "./naming-control";
import type { IconName } from "./design";
import { Icon } from "./icons";
import { appearances, type Appearance, type Config } from "./model";
import type { Tab } from "./settings";
import { Segmented, T, keyboardFocus, row, useColors, useSizes } from "./ui";
import { Swatches } from "./tone-picker";
import {
  fleetTones,
  fleetToneNames,
  mixedTone,
  zonePaint,
  type FleetTone,
} from "./zones";

function Line({
  label,
  children,
  // A row of its own on a phone, for a control that wants the full width.
  wide = false,
}: {
  label: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  const sizes = useSizes();
  const { fontScale } = useWindowDimensions();
  const stacked = sizes.finger && (wide || fontScale > 1.1);
  return (
    <View style={stacked ? { gap: 4 } : { ...row, gap: 8 }}>
      <View style={stacked ? undefined : { width: sizes.control * 3.4 }}>
        <T muted size={sizes.control}>
          {label}
        </T>
      </View>
      <View style={stacked ? undefined : { flex: 1, minWidth: 0 }}>
        {children}
      </View>
    </View>
  );
}

function More({
  icon,
  label,
  summary,
  on,
}: {
  icon: IconName;
  label: string;
  summary: string;
  on: () => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [hovered, hover] = useState(false);
  const [focused, focus] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label + " · " + summary}
      onPress={on}
      onHoverIn={() => hover(true)}
      onHoverOut={() => hover(false)}
      onFocus={() => focus(keyboardFocus())}
      onBlur={() => focus(false)}
      style={({ pressed }) => ({
        ...row,
        gap: 8,
        minHeight: sizes.row,
        paddingHorizontal: 6,
        borderRadius: sizes.radius,
        borderWidth: 1,
        borderColor: focused ? colors.accentText : "transparent",
        backgroundColor: hovered ? colors.surface2 : undefined,
        cursor: "pointer",
        opacity: pressed ? 0.65 : 1,
      })}
    >
      <Icon name={icon} color={colors.foregroundMuted} />
      <T size={sizes.control}>{label}</T>
      <View style={{ flex: 1, minWidth: 0, alignItems: "flex-end" }}>
        <T muted size={sizes.secondary} lines={sizes.finger ? 2 : 1}>
          {summary}
        </T>
      </View>
      <Icon name="right" color={colors.foregroundMuted} />
    </Pressable>
  );
}

// The whole view menu in one place: the two choices people change often are
// set right here, and the rest is one press further.
export function ViewMenu({
  config,
  save,
  hidden,
  several,
  open,
}: {
  config: Config;
  save: (next: Config) => void;
  // Projects the user has hidden in the hosts now in view.
  hidden: number;
  // One host has nothing to group by.
  several: boolean;
  open: (tab: Tab) => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const density = densityOf(config);
  const tuned = Object.keys(config.rowFields).length;
  const grouped =
    Object.keys(config.mapping).length + Object.keys(config.collections).length;
  return (
    <View
      style={{
        gap: 8,
        padding: sizes.finger ? 0 : 8,
        borderRadius: sizes.radius + 2,
        borderWidth: sizes.finger ? 0 : 1,
        borderColor: colors.border,
        backgroundColor: colors.surface0,
      }}
    >
      <Line label="外观">
        <Segmented
          label="侧栏和总览的明暗"
          value={config.appearance}
          change={(appearance) => save({ ...config, appearance })}
          options={(Object.keys(appearances) as Appearance[]).map((value) => ({
            value,
            label:
              value === "auto" && sizes.finger ? "跟随" : appearances[value],
          }))}
        />
      </Line>
      <Line label="配色" wide>
        <Swatches<FleetTone>
          label="每台主机的颜色"
          value={config.fleetTone}
          choose={(fleetTone) => save({ ...config, fleetTone })}
          options={fleetTones.map((tone) => ({
            value: tone,
            name: fleetToneNames[tone],
            fill:
              tone === mixedTone
                ? (["violet", "olive", "cocoa"] as const).map(
                    (each) => zonePaint(each, colors.dark).solid,
                  )
                : [zonePaint(tone, colors.dark).solid],
          }))}
        />
      </Line>
      <Line label="信息量">
        <Segmented
          label="每行显示多少信息"
          value={density}
          change={(next) => save(setDensity(config, next))}
          options={densityNames.map((value) => ({ value, label: value }))}
        />
      </Line>
      {several && (
        <Line label="分组">
          <Segmented
            label="侧栏最外层"
            value={config.groupBy}
            change={(groupBy) => save({ ...config, groupBy })}
            options={[
              { value: "host", label: "按主机" },
              { value: "project", label: "按项目" },
            ]}
          />
        </Line>
      )}
      <Line label="工作区">
        <Segmented
          label="工作区层级"
          value={config.workspaceView}
          change={(workspaceView) => save({ ...config, workspaceView })}
          options={[
            { value: "auto", label: "分层" },
            { value: "flat", label: "平铺" },
          ]}
        />
      </Line>
      <Line label="命名">
        <NamingControl />
      </Line>
      <VoiceControl />
      <View style={{ height: 1, backgroundColor: colors.border }} />
      <View>
        <More
          icon={hidden ? "hidden" : "visible"}
          label="项目显隐"
          summary={hidden ? hidden + " 个已隐藏" : "全部显示"}
          on={() => open("项目")}
        />
        <More
          icon="lower"
          label="排序"
          summary={"会话按" + config.sort.agent}
          on={() => open("排序")}
        />
        <More
          icon="id"
          label="字段"
          summary={
            (density ?? "自定义") + (tuned ? " · " + tuned + " 行单独设置" : "")
          }
          on={() => open("字段")}
        />
        <More
          icon="folder"
          label="归组"
          summary={grouped ? grouped + " 条规则" : "按项目名"}
          on={() => open("归组")}
        />
      </View>
    </View>
  );
}
