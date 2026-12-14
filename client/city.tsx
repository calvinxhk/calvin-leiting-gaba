import React, { useMemo, useRef, useState } from "react";
import { PanResponder, Platform, View, Pressable } from "react-native";
import { Button, T, row, useColors, type Palette, useSizes } from "./ui";
import { Tool } from "./icons";
import type { NodeRow } from "./model";

type Point = [number, number];
type XYZ = [number, number, number];
type Camera = { project: (p: XYZ) => Point; depth: (p: XYZ) => number };
function camera(
  width: number,
  height: number,
  angle: number,
  zoom: number,
  n: number,
): Camera {
  const c = Math.cos(angle),
    s = Math.sin(angle),
    pitch = 0.56;
  const depth = ([x, y]: XYZ) => x * s + y * c;
  const scale =
    Math.min(width / (n * 1.46 + 0.18), height / (n * 0.82 + 1.32)) * zoom;
  return {
    depth,
    project: ([x, y, z]) => [
      width / 2 + scale * (x * c - y * s),
      height * 0.535 + scale * (depth([x, y, z]) * pitch - z * 0.83 + 0.16),
    ],
  };
}
// Project the two edge vectors of a plane as columns of an affine matrix.
function Plane({
  cam,
  p,
  u,
  v,
  color,
  opacity = 1,
  border,
}: {
  cam: Camera;
  p: XYZ;
  u: XYZ;
  v: XYZ;
  color: string;
  opacity?: number;
  border?: string;
}) {
  const [x, y] = cam.project(p);
  const plus = ([a, b, c]: XYZ) => cam.project([p[0] + a, p[1] + b, p[2] + c]);
  const [x1, y1] = plus(u),
    [x2, y2] = plus(v);
  const w = Math.hypot(x1 - x, y1 - y),
    h = Math.hypot(x2 - x, y2 - y);
  if (w < 0.01 || h < 0.01) return null;
  const a = (x1 - x) / w,
    b = (y1 - y) / w,
    c = (x2 - x) / h,
    d = (y2 - y) / h;
  const matrix =
    Platform.OS === "web"
      ? [a, b, c, d, 0, 0]
      : [a, b, 0, 0, c, d, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        width: w + 0.4,
        height: h + 0.4,
        left: (x1 + x2 - w) / 2,
        top: (y1 + y2 - h) / 2,
        backgroundColor: color,
        opacity,
        borderWidth: border ? 1 : 0,
        borderColor: border,
        transform: [{ matrix }],
      }}
    />
  );
}
function Box({
  cam,
  p,
  size,
  height,
  color,
  light = false,
}: {
  cam: Camera;
  p: XYZ;
  size: number;
  height: number;
  color: string;
  light?: boolean;
}) {
  const [x, y, z] = p,
    r = size / 2;
  const fx = cam.depth([1, 0, 0]) >= 0 ? 1 : -1,
    fy = cam.depth([0, 1, 0]) >= 0 ? 1 : -1;
  const f1: XYZ = [x + fx * r, y - r, z],
    f2: XYZ = [x - r, y + fy * r, z];
  const top: XYZ = [x - r, y - r, z + height],
    dx: XYZ = [size, 0, 0],
    dy: XYZ = [0, size, 0],
    up: XYZ = [0, 0, height];
  const colors = useColors();
  const sizes = useSizes();
  const roof: XYZ = [x - r * 0.68, y - r * 0.68, z + height];
  return (
    <>
      <Plane cam={cam} p={f1} u={dy} v={up} color={color} />
      <Plane
        cam={cam}
        p={f1}
        u={dy}
        v={up}
        color={colors.surface0}
        opacity={0.48}
      />
      <Plane cam={cam} p={f2} u={dx} v={up} color={color} />
      <Plane
        cam={cam}
        p={f2}
        u={dx}
        v={up}
        color={colors.surface0}
        opacity={0.2}
      />
      <Plane
        cam={cam}
        p={top}
        u={dx}
        v={dy}
        color={color}
        border={light ? colors.foreground : undefined}
      />
      {light && height > 0.25 && (
        <>
          <Plane
            cam={cam}
            p={roof}
            u={[size * 0.68, 0, 0]}
            v={[0, size * 0.68, 0]}
            color={colors.surface0}
            opacity={0.16}
          />
          <Plane
            cam={cam}
            p={[x - r * 0.56, y - r * 0.56, z + height]}
            u={[size * 0.56, 0, 0]}
            v={[0, size * 0.56, 0]}
            color={color}
          />
          <Plane
            cam={cam}
            p={[x - r * 0.38, y - r * 0.38, z + height]}
            u={[size * 0.18, 0, 0]}
            v={[0, size * 0.18, 0]}
            color={colors.foreground}
            opacity={0.52}
          />
        </>
      )}
      {light &&
        height > 0.18 &&
        Array.from(
          { length: Math.max(1, Math.floor(height / 0.1)) },
          (_, i) => (0.086 * (i + 1)) / height,
        ).map((t) => (
          <React.Fragment key={t}>
            <Plane
              cam={cam}
              p={[f1[0], f1[1], z + height * t]}
              u={dy}
              v={[0, 0, 0.012]}
              color={colors.surface0}
              opacity={0.45}
            />
            <Plane
              cam={cam}
              p={[f2[0], f2[1], z + height * t]}
              u={dx}
              v={[0, 0, 0.012]}
              color={colors.surface0}
              opacity={0.36}
            />
            <Plane
              cam={cam}
              p={[x - r * 0.76, y + fy * r, z + height * t - 0.02]}
              u={[size * 0.19, 0, 0]}
              v={[0, 0, 0.012]}
              color={colors.foreground}
              opacity={0.67}
            />
          </React.Fragment>
        ))}
    </>
  );
}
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
      name: "空闲 / 关闭",
      count: n.counts.idle + n.counts.closed,
      color: c.foregroundMuted,
    },
  ];
}
const initial = 0.65;
export function City({
  products,
  focus,
  select,
  height,
}: {
  products: NodeRow[];
  focus: string;
  select: (key: string) => void;
  height: number;
}) {
  const sizes = useSizes();
  const c = useColors(),
    [width, setWidth] = useState(0),
    [angle, rotate] = useState(initial),
    [zoom, scale] = useState(1);
  const start = useRef(initial),
    rotation = useRef(angle);
  rotation.current = angle;
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) =>
          Math.abs(g.dx) > 7 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderGrant: () => {
          start.current = rotation.current;
        },
        onPanResponderMove: (_, g) => rotate(start.current + g.dx * 0.009),
      }),
    [],
  );
  const n = Math.ceil(Math.sqrt(products.length)) || 1;
  const cam = camera(width, height, angle, zoom, n);
  const peak = Math.max(
    1,
    ...products.flatMap((p) => series(p, c).map((t) => t.count)),
  );
  const cells = products
    .map((product, i) => {
      const cols = Math.min(n, products.length - Math.floor(i / n) * n);
      const x = (i % n) - (cols - 1) / 2,
        y = Math.floor(i / n) - (Math.ceil(products.length / n) - 1) / 2;
      return { product, x, y, i, depth: cam.depth([x, y, 0]) };
    })
    .sort((a, b) => a.depth - b.depth);
  const span = Math.min(110, Math.max(50, width / (n * 1.75)));
  return (
    <View
      style={{
        height,
        overflow: "hidden",
        borderRadius: 16,
        backgroundColor: c.surface1,
        borderWidth: 1,
        borderColor: c.border,
      }}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      {...pan.panHandlers}
    >
      {!!width && (
        <>
          <View
            pointerEvents="none"
            style={{ position: "absolute", top: 0, left: 0 }}
          >
            {[1, 0.82, 0.66, 0.5, 0.34].map((r) => (
              <View
                key={r}
                style={{
                  position: "absolute",
                  left: (width * (1 - r)) / 2,
                  top: height * (0.56 - r * 0.42),
                  width: width * r,
                  height: height * r * 0.84,
                  borderRadius: 9999,
                  backgroundColor: c.accent,
                  opacity: 0.031,
                }}
              />
            ))}
            {Array.from({ length: 29 }, (_, i) => (
              <React.Fragment key={i}>
                <Plane
                  cam={cam}
                  p={[(i - 14) * 0.32, -5, -0.08]}
                  u={[0, 10, 0]}
                  v={[0.004, 0, 0]}
                  color={c.foregroundMuted}
                  opacity={0.15}
                />
                <Plane
                  cam={cam}
                  p={[-5, (i - 14) * 0.32, -0.08]}
                  u={[10, 0, 0]}
                  v={[0, 0.004, 0]}
                  color={c.foregroundMuted}
                  opacity={0.15}
                />
              </React.Fragment>
            ))}
            {cells.map(({ product: p, x, y }) => {
              const on = p.key === focus;
              return (
                <React.Fragment key={p.key}>
                  <Plane
                    cam={cam}
                    p={[x - 0.4, y - 0.4, -0.09]}
                    u={[0.87, 0, 0]}
                    v={[0, 0.87, 0]}
                    color={c.surface0}
                    opacity={0.64}
                  />
                  <Plane
                    cam={cam}
                    p={[x - 0.44, y - 0.44, -0.06]}
                    u={[0.94, 0, 0]}
                    v={[0, 0.94, 0]}
                    color={on ? c.accent : c.foregroundMuted}
                    opacity={on ? 0.19 : 0.1}
                  />
                  <Box
                    cam={cam}
                    p={[x, y, 0]}
                    size={0.86}
                    height={0.05}
                    color={on ? c.accent : c.border}
                  />
                  <Box
                    cam={cam}
                    p={[x, y, 0.05]}
                    size={0.82}
                    height={0.045}
                    color={c.surface2}
                  />
                  <Plane
                    cam={cam}
                    p={[x - 0.4, y - 0.003, 0.095]}
                    u={[0.8, 0, 0]}
                    v={[0, 0.006, 0]}
                    color={c.foregroundMuted}
                    opacity={0.6}
                  />
                  <Plane
                    cam={cam}
                    p={[x - 0.003, y - 0.4, 0.095]}
                    u={[0.006, 0, 0]}
                    v={[0, 0.8, 0]}
                    color={c.foregroundMuted}
                    opacity={0.6}
                  />
                  {series(p, c)
                    .map((s, i) => ({
                      ...s,
                      pos: [
                        x + ((i % 2) - 0.5) * 0.36,
                        y + (Math.floor(i / 2) - 0.5) * 0.36,
                        0.095,
                      ] as XYZ,
                    }))
                    .sort((a, b) => cam.depth(a.pos) - cam.depth(b.pos))
                    .map((s) => (
                      <Box
                        key={s.name}
                        cam={cam}
                        p={s.pos}
                        size={0.29}
                        height={
                          s.count ? 0.08 + (0.57 * s.count) / peak : 0.009
                        }
                        color={s.count ? s.color : c.border}
                        light={s.count > 0}
                      />
                    ))}
                </React.Fragment>
              );
            })}
          </View>
          {cells.map(({ product: p, x, y }) => {
            const [left, top] = cam.project([x, y, 0.06]),
              on = p.key === focus;
            return (
              <Pressable
                key={p.key}
                accessibilityLabel={"查看项目 " + p.name}
                accessibilityRole="button"
                onPress={() => select(p.key)}
                style={{
                  position: "absolute",
                  width: span,
                  height: span * 1.25,
                  left: left - span / 2,
                  top: top - span * 0.87,
                  justifyContent: "flex-end",
                  alignItems: "center",
                }}
              >
                <View
                  style={{
                    paddingHorizontal: 7,
                    paddingVertical: 3,
                    maxWidth: span,
                    borderRadius: 8,
                    backgroundColor: on ? c.accent : c.surface0,
                    borderWidth: 1,
                    borderColor: on ? c.accent : c.border,
                  }}
                >
                  <T
                    size={sizes.secondary}
                    bold
                    color={on ? c.accentForeground : c.foreground}
                  >
                    {p.name}
                  </T>
                </View>
              </Pressable>
            );
          })}
        </>
      )}
      <View style={{ position: "absolute", left: 14, top: 12 }}>
        <T size={10} bold muted>
          会话分布
        </T>
      </View>
      <View style={{ ...row, position: "absolute", top: 10, right: 14 }}>
        <T muted size={sizes.secondary}>
          {Math.round(((((angle * 180) / Math.PI) % 360) + 360) % 360)}° ·{" "}
          {Math.round(zoom * 100)}%
        </T>
      </View>
      <View style={{ ...row, position: "absolute", bottom: 10, right: 10 }}>
        <Tool
          icon="rotateLeft"
          label="向左旋转"
          on={() => rotate(angle - 0.35)}
        />
        <Tool
          icon="rotateRight"
          label="向右旋转"
          on={() => rotate(angle + 0.35)}
        />
        <Tool
          icon="zoomOut"
          label="缩小"
          on={() => scale(Math.max(0.6, zoom - 0.15))}
        />
        <Tool
          icon="zoomIn"
          label="放大"
          on={() => scale(Math.min(1.55, zoom + 0.15))}
        />
        <Button
          small
          label="复位"
          on={() => {
            rotate(initial);
            scale(1);
          }}
        />
      </View>
    </View>
  );
}
