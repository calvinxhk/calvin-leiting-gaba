import React, { useMemo, useRef, useState } from "react";
import {
  PanResponder,
  Platform,
  View,
  Pressable,
  Text,
  useWindowDimensions,
} from "react-native";
import { Icon as Graphic } from "@getpaseo/plugin/client/ui";
import { cityHit, cityScene, initialAngle, maxZoom, minZoom } from "./city-art";
import { Icon } from "./icons";
import type { NodeRow } from "./model";
import { turn } from "./radar-art";
import { RadarKey, SignalSymbol, signalLabels } from "./radar-controls";
import { projectSignals, signals, type RadarProject } from "./radar-data";
import { ordinal } from "./radar-dial";
import { ProjectLine } from "./radar-plot";
import { row, T, type Palette, useSizes, wrap, useInk } from "./ui";

export function series(n: NodeRow, c: Palette) {
  return [
    { name: "执行中", count: n.counts.running, color: c.statusSuccess },
    { name: "待处理", count: n.need, color: c.statusWarning },
    {
      name: "本轮结束",
      count: n.counts.finished,
      color: c.accent === c.statusSuccess ? c.foreground : c.accent,
    },
    {
      name: "空闲 / 休眠",
      count: n.counts.idle + n.counts.closed,
      color: c.foregroundMuted,
    },
  ];
}

type Props = {
  projects: RadarProject[];
  width: number;
  focus: string;
  paged: boolean;
  select: (key: string) => void;
  hover: string;
  peek: (key: string) => void;
};

function Viewport({
  projects,
  width,
  height,
  scopeLabel,
  focus,
  select,
  hover,
  peek,
}: Props & { height: number; scopeLabel: string }) {
  const ink = useInk();
  const sizes = useSizes();
  const { fontScale } = useWindowDimensions();
  const [angle, rotate] = useState(initialAngle);
  const [zoom, scale] = useState(100);
  const start = useRef(initialAngle);
  const rotation = useRef(angle);
  const moved = useRef(false);
  rotation.current = angle;
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponderCapture: () => {
          moved.current = false;
          return false;
        },
        onMoveShouldSetPanResponderCapture: (_, gesture) =>
          Math.abs(gesture.dx) > 7 &&
          Math.abs(gesture.dx) > Math.abs(gesture.dy),
        onPanResponderGrant: () => {
          moved.current = true;
          start.current = rotation.current;
        },
        onPanResponderMove: (_, gesture) => {
          if (Number.isFinite(gesture.dx))
            rotate((start.current + gesture.dx * 0.009) % turn);
        },
      }),
    [],
  );
  const scene = useMemo(
    () => cityScene(projects, width, height, angle, zoom, hover || focus, ink),
    [projects, width, height, angle, zoom, hover, focus, ink],
  );
  if (!scene) return null;
  const hit = (x: number, y: number) =>
    projects[cityHit(scene.tiles, x, y)]?.node.key ?? "";
  const degrees = ((Math.round((angle * 180) / Math.PI) % 360) + 360) % 360;
  const font = Math.min(18, Math.max(11, Math.floor(scene.scale * 0.14)));
  return (
    <View style={{ width, gap: 4 }}>
      <View style={{ ...wrap, rowGap: 2, justifyContent: "space-between" }}>
        <T size={sizes.secondary} bold color={ink.trace} tabular>
          {scopeLabel}
        </T>
        {width >= 245 * fontScale && (
          <T size={sizes.secondary} color={ink.soft}>
            {width < 310 * fontScale
              ? "拖动旋转"
              : focus
                ? "拖动旋转 · 再点取消"
                : "拖动旋转 · 点选项目"}
          </T>
        )}
        <T size={sizes.secondary} color={ink.paper} tabular>
          {degrees}° · {zoom}%
        </T>
      </View>
      <View {...pan.panHandlers}>
        <Pressable
          accessible={false}
          focusable={false}
          onPress={({ nativeEvent }) => {
            if (moved.current) return;
            const event = nativeEvent as typeof nativeEvent & {
              offsetX?: number;
              offsetY?: number;
            };
            const key = hit(
              event.locationX ?? event.offsetX ?? NaN,
              event.locationY ?? event.offsetY ?? NaN,
            );
            peek("");
            if (key || focus) select(key);
          }}
          onPointerMove={({ nativeEvent }) => {
            if (
              Platform.OS === "web" &&
              nativeEvent.pointerType === "mouse" &&
              !nativeEvent.buttons
            )
              peek(hit(nativeEvent.offsetX, nativeEvent.offsetY));
          }}
          onHoverOut={() => peek("")}
          style={({ pressed }) => ({
            width,
            height,
            overflow: "hidden",
            borderRadius: 12,
            cursor: "pointer",
            opacity: pressed ? 0.85 : 1,
            ...(Platform.OS === "web" ? { touchAction: "pan-y" } : {}),
          })}
        >
          <View
            pointerEvents="none"
            accessible={false}
            style={{ position: "absolute", left: 0, top: 0 }}
          >
            <Graphic
              icon={{ svg: scene.svg }}
              size={scene.size}
              color={ink.trace}
            />
            {scene.tiles.map(({ index, roof }) => (
              <Text
                key={index}
                accessible={false}
                allowFontScaling={false}
                style={{
                  position: "absolute",
                  left: roof.x - 18,
                  top: roof.y - 12,
                  width: 36,
                  height: 24,
                  textAlign: "center",
                  lineHeight: 24,
                  color: projects[index].node.total ? ink.background : ink.soft,
                  fontWeight: "700",
                  fontSize: font,
                  fontVariant: ["tabular-nums"],
                  includeFontPadding: false,
                }}
              >
                {ordinal(index)}
              </Text>
            ))}
          </View>
        </Pressable>
      </View>
      <View
        style={{
          ...wrap,
          gap: 0,
          borderRadius: 10,
          backgroundColor: ink.panel,
          justifyContent: "space-evenly",
        }}
      >
        <RadarKey
          label="向左旋转"
          active={false}
          on={() => rotate((angle - 0.35) % turn)}
        >
          <Icon name="rotateLeft" color={ink.paper} />
        </RadarKey>
        <RadarKey
          label="向右旋转"
          active={false}
          on={() => rotate((angle + 0.35) % turn)}
        >
          <Icon name="rotateRight" color={ink.paper} />
        </RadarKey>
        <View style={{ width: 1, height: 16, backgroundColor: ink.edge }} />
        <RadarKey
          label="缩小"
          active={false}
          disabled={zoom <= minZoom}
          on={() => scale(Math.max(minZoom, zoom - 10))}
        >
          <Icon name="zoomOut" color={ink.paper} />
        </RadarKey>
        <RadarKey
          label="放大"
          active={false}
          disabled={zoom >= maxZoom}
          on={() => scale(Math.min(maxZoom, zoom + 10))}
        >
          <Icon name="zoomIn" color={ink.paper} />
        </RadarKey>
        <View style={{ width: 1, height: 16, backgroundColor: ink.edge }} />
        <RadarKey
          label="复位"
          active={false}
          on={() => {
            rotate(initialAngle);
            scale(100);
          }}
        >
          <T size={sizes.control} color={ink.trace} bold>
            复位
          </T>
        </RadarKey>
      </View>
    </View>
  );
}

export function City(props: Props) {
  const ink = useInk();
  const { projects, width, focus, select, hover, peek, paged } = props;
  const sizes = useSizes();
  const { height, fontScale } = useWindowDimensions();
  const wide = width >= 560 * Math.max(1, fontScale);
  const tile =
    !wide && projects.length > 1 && width >= 245 * Math.max(1, fontScale);
  const plotWidth = wide ? Math.floor(width * 0.57) : width;
  const plotHeight = Math.floor(
    wide
      ? Math.min(490, Math.max(266, plotWidth * 0.81))
      : Math.min(
          330,
          plotWidth * 0.74,
          sizes.finger ? Math.max(158, height * 0.245 - (paged ? 24 : 0)) : 315,
        ),
  );
  if (!projects.length)
    return (
      <View style={{ paddingVertical: 32, alignItems: "center" }}>
        <T color={ink.soft} lines={2}>
          当前条件下没有项目，试试其他筛选条件。
        </T>
      </View>
    );
  const scope = projects.find(({ node }) => node.key === focus);
  const group = scope ? [scope] : projects;
  const tight = width < 315 * fontScale;
  const legendSize = tight ? Math.min(12, sizes.secondary) : sizes.secondary;
  const counts = group.map(({ node }) => projectSignals(node));
  const total = group.reduce((sum, { node }) => sum + node.total, 0);
  const scopeLabel =
    (scope ? "已选" : paged ? "本组" : "合计") + " " + total + " 个会话";
  return (
    <View
      style={{
        flexDirection: wide ? "row" : "column",
        gap: wide ? 16 : 8,
        alignItems: "center",
      }}
    >
      <Viewport
        {...props}
        width={plotWidth}
        height={plotHeight}
        scopeLabel={scopeLabel}
      />
      <View
        style={{
          width: wide ? undefined : "100%",
          flex: wide ? 1 : undefined,
          minWidth: 0,
          gap: 7,
        }}
      >
        <View
          style={{
            ...wrap,
            justifyContent: "center",
            columnGap: tight ? 5 : 10,
            rowGap: 3,
          }}
        >
          {!total && (
            <T color={ink.soft} size={sizes.secondary}>
              暂无会话，空底座表示 0
            </T>
          )}
          {signals.map((kind) => {
            const amount = counts.reduce((sum, item) => sum + item[kind], 0);
            if (!amount) return null;
            return (
              <View key={kind} style={{ ...row, gap: tight ? 2 : 3 }}>
                <SignalSymbol kind={kind} />
                <T color={ink.soft} size={legendSize}>
                  {signalLabels[kind]}
                </T>
                <T tabular bold color={ink.paper} size={legendSize}>
                  {amount}
                </T>
              </View>
            );
          })}
        </View>
        <View
          style={{
            flexDirection: tile ? "row" : "column",
            flexWrap: tile ? "wrap" : "nowrap",
            justifyContent: "space-between",
            rowGap: 5,
          }}
        >
          {projects.map((project, index) => (
            <ProjectLine
              key={project.node.key}
              project={project}
              index={index}
              tile={tile}
              detailed={wide && projects.length <= 6 && width >= 720}
              active={focus === project.node.key}
              highlighted={hover === project.node.key}
              on={() => select(project.node.key)}
              hover={peek}
            />
          ))}
        </View>
      </View>
    </View>
  );
}
