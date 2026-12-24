import React, { memo, useEffect, useMemo, useState } from "react";
import { Animated, Pressable, ScrollView, Text, View } from "react-native";
import type { PluginWorkspacePanelProps } from "@getpaseo/plugin/client";
import { Icon as Graphic } from "@getpaseo/plugin/client/ui";
import { resolveWorkspace } from "./creation";
import { sizesFor, type IconName } from "./design";
import { spin, useLoop } from "./fleet-chart";
import { sweepArt } from "./fleet-map";
import { Icon } from "./icons";
import {
  folderTitle,
  hostLabel,
  serviceStatus,
  shortWorkspaceId,
  states,
} from "./model";
import { NewSession } from "./new-session";
import { RenameWorkspace } from "./rename-workspace";
import { useData } from "./data";
import { OrbitColors } from "./theme";
import { elapsed } from "./time";
import {
  Button,
  Metrics,
  T,
  keyboardFocus,
  row,
  useColors,
  useInk,
  useMotion,
  useSizes,
  wrap,
} from "./ui";
import {
  craftLimit,
  waiting,
  worklineArt,
  worklineMap,
  type Body,
} from "./workline-art";
import { workline, type Leg, type Workline } from "./workline-model";

// A workspace tab that shows one line of work: where it lives, the sessions
// flying under it, and what needs the user. Opened from the header button,
// the Command Center or Mod+Shift+L.
export function WorklinePanel(props: PluginWorkspacePanelProps) {
  return (
    <OrbitColors host={props.theme.colors}>
      <Metrics.Provider value={sizesFor(props.layout)}>
        <Body {...props} />
      </Metrics.Provider>
    </OrbitColors>
  );
}

function Body({
  workspaceId,
  host,
  navigation,
  openScreen,
  tab,
}: PluginWorkspacePanelProps) {
  const colors = useColors();
  const sizes = useSizes();
  const { hosts, ws, agents } = useData();
  const [width, measure] = useState(0);
  const [panel, setPanel] = useState<"" | "session" | "rename">("");
  const line = useMemo(
    () => workline(ws, agents, host.id, workspaceId),
    [ws, agents, host.id, workspaceId],
  );
  const name = line ? folderTitle(line.workspace) : "";
  const { setTitle } = tab;
  useEffect(() => {
    setTitle(name ? "工作线 · " + name : null);
  }, [name, setTitle]);
  const openAgent = (leg: Leg) =>
    navigation?.openAgent({ agentId: leg.a.ref.id, serverId: host.id });
  const wide = width >= 640;
  const pad = sizes.finger ? 14 : 20;
  return (
    <View
      style={{ flex: 1, backgroundColor: colors.surface0 }}
      onLayout={(event) => measure(event.nativeEvent.layout.width)}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: pad,
          gap: 14,
          maxWidth: 980,
          width: "100%",
          alignSelf: "center",
        }}
      >
        {!line ? (
          <T muted lines={3}>
            正在接收这条工作线的信号…
          </T>
        ) : (
          <>
            <Hero
              line={line}
              machine={hostLabel(hosts, host.id)}
              wide={wide}
              side={
                wide
                  ? 260
                  : Math.max(180, Math.min(320, Math.floor(width - pad * 2)))
              }
              panel={panel}
              setPanel={setPanel}
              tower={
                typeof openScreen === "function"
                  ? () => openScreen({ screenId: "space" })
                  : undefined
              }
            />
            {panel === "rename" && (
              <RenameWorkspace
                workspace={line.workspace}
                shown={name}
                close={() => setPanel("")}
              />
            )}
            {panel === "session" && (
              <View
                style={{
                  maxWidth: 560,
                  minHeight: 460,
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: sizes.radius + 4,
                  padding: 10,
                  backgroundColor: colors.surface1,
                }}
              >
                <NewSession
                  hostId={line.workspace.ref.hostId}
                  target={line.workspace}
                  name={{
                    title: line.workspace.projectDisplayName?.trim() || name,
                    detail:
                      line.workspace.projectDisplayName?.trim() &&
                      line.workspace.projectDisplayName.trim() !== name
                        ? name
                        : "",
                  }}
                  machine={hosts.find((item) => item.serverId === host.id)}
                  available={
                    !!resolveWorkspace(line.workspace, hosts, ws, [host.id])
                  }
                  agents={agents}
                  open={(agent) => {
                    setPanel("");
                    navigation?.openAgent({
                      agentId: agent.ref.id,
                      serverId: agent.ref.hostId,
                    });
                  }}
                  openWorkspace={() => setPanel("")}
                  close={() => setPanel("")}
                />
              </View>
            )}
            <Legs
              line={line}
              open={navigation ? openAgent : undefined}
              start={() => setPanel("session")}
            />
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Hero({
  line,
  machine,
  wide,
  side,
  panel,
  setPanel,
  tower,
}: {
  line: Workline;
  machine: string;
  wide: boolean;
  side: number;
  panel: string;
  setPanel: (next: "" | "session" | "rename") => void;
  tower?: () => void;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const { workspace, counts, last } = line;
  const name = folderTitle(workspace);
  const facts: [IconName, string][] = [
    ["host", machine],
    ...(workspace.branch
      ? [["branch", workspace.branch] as [IconName, string]]
      : []),
    ["folder", workspace.directory],
    ["id", "#" + shortWorkspaceId(workspace.ref.id)],
  ];
  return (
    <View
      role="region"
      aria-label={"工作线 " + name}
      style={{
        flexDirection: wide ? "row" : "column",
        alignItems: wide ? "center" : "stretch",
        gap: wide ? 24 : 14,
        padding: sizes.finger ? 14 : 18,
        backgroundColor: ink.background,
        borderWidth: 1,
        borderColor: ink.edge,
        borderRadius: 18,
      }}
    >
      <View style={{ alignSelf: "center" }}>
        <Sky line={line} side={side} />
      </View>
      <View style={{ flex: wide ? 1 : undefined, minWidth: 0, gap: 10 }}>
        <View style={{ gap: 2 }}>
          <Text
            style={{
              color: ink.trace,
              fontSize: 11,
              letterSpacing: 2.4,
              fontWeight: "600",
            }}
          >
            星港 · 工作线
          </Text>
          <T bold size={sizes.finger ? 24 : 26} lines={2} color={ink.paper}>
            {name}
          </T>
        </View>
        <View style={{ gap: 3 }}>
          {facts.map(([icon, text]) => (
            <View key={icon} style={{ ...row, gap: 7 }}>
              <Icon name={icon} role="symbol" color={ink.soft} />
              <T
                flex
                selectable
                size={sizes.secondary}
                color={ink.soft}
                lines={icon === "folder" ? 3 : 1}
              >
                {text}
              </T>
            </View>
          ))}
          {!!last && (
            <View style={{ ...row, gap: 7 }}>
              <Icon name="clock" role="symbol" color={ink.soft} />
              <T size={sizes.secondary} color={ink.soft}>
                最近活动 {elapsed(new Date(last).toISOString())}
              </T>
            </View>
          )}
        </View>
        <Readouts counts={counts} />
        <View style={{ ...wrap, gap: 8 }}>
          <Button
            selected
            label={panel === "session" ? "收起新建会话" : "新建会话"}
            on={() => setPanel(panel === "session" ? "" : "session")}
          />
          <Button
            label={panel === "rename" ? "收起重命名" : "重命名"}
            on={() => setPanel(panel === "rename" ? "" : "rename")}
          />
          {tower && <Button quiet label="打开塔台" on={tower} />}
        </View>
      </View>
    </View>
  );
}

function Readouts({ counts }: { counts: Workline["counts"] }) {
  const ink = useInk();
  const sizes = useSizes();
  const cells = [
    ["航行中", counts.running, ink.tones.执行中],
    ["待应答", counts.need, ink.tones.待回答],
    ["已靠港", counts.finished, ink.tones.本轮结束],
    ["全部", counts.all, ink.paper],
  ] as const;
  return (
    <View
      role="group"
      aria-label={cells.map(([label, count]) => label + " " + count).join("，")}
      style={{ flexDirection: "row", gap: 6 }}
    >
      {cells.map(([label, count, tone]) => (
        <View
          key={label}
          style={{
            flex: 1,
            minWidth: 0,
            paddingVertical: 8,
            alignItems: "center",
            borderRadius: 12,
            borderWidth: 1,
            borderColor: ink.edge,
            backgroundColor: ink.panel,
          }}
        >
          <Text
            numberOfLines={1}
            style={{
              color: count ? tone : ink.soft,
              fontSize: sizes.finger ? 24 : 22,
              lineHeight: sizes.finger ? 30 : 28,
              fontWeight: "600",
              fontVariant: ["tabular-nums"],
            }}
          >
            {count}
          </Text>
          <T size={sizes.secondary} color={ink.soft}>
            {label}
          </T>
        </View>
      ))}
    </View>
  );
}

const Sky = memo(function Sky({
  line,
  side,
}: {
  line: Workline;
  side: number;
}) {
  const ink = useInk();
  const motion = useMotion();
  const now = line.last || Date.now();
  const { bodies, hidden } = useMemo(
    () =>
      worklineMap(
        line.legs.map((leg) => ({
          key: leg.a.ref.key,
          signal: leg.signal,
          time: leg.last,
        })),
        Date.now(),
      ),
    // Re-plot when the sessions or their states change, not every render.
    [line.legs, now],
  );
  const art = useMemo(() => ({ svg: worklineArt(bodies, ink) }), [bodies, ink]);
  const beam = useMemo(() => ({ svg: sweepArt(ink) }), [ink]);
  const running = line.counts.running > 0;
  const sweep = useLoop(9000, motion && running);
  const pulse = useLoop(2400, motion);
  const scale = side / 400;
  return (
    <View
      accessible
      accessibilityLabel={
        "航迹图：" +
        line.counts.all +
        " 个会话，航行中 " +
        line.counts.running +
        "，待应答 " +
        line.counts.need +
        (hidden ? "，另有 " + hidden + " 个未画出" : "")
      }
      style={{ width: side, height: side }}
    >
      <Graphic icon={art} size={side} color={ink.trace} />
      {running && (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              left: 0,
              top: 0,
              width: side,
              height: side,
            },
            motion ? spin(sweep) : { transform: [{ rotate: "-35deg" }] },
          ]}
        >
          <Graphic icon={beam} size={side} color={ink.trace} />
        </Animated.View>
      )}
      {bodies
        .filter((body) => waiting(body.signal))
        .map((body) => (
          <Beacon
            key={body.key}
            body={body}
            scale={scale}
            pulse={pulse}
            motion={motion}
          />
        ))}
      {hidden > 0 && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            right: 4,
            bottom: 4,
            paddingHorizontal: 7,
            paddingVertical: 2,
            borderRadius: 9,
            backgroundColor: ink.background + "D9",
          }}
        >
          <T size={11} color={ink.soft}>
            另 {hidden} · 上限 {craftLimit}
          </T>
        </View>
      )}
    </View>
  );
});

function Beacon({
  body,
  scale,
  pulse,
  motion,
}: {
  body: Body;
  scale: number;
  pulse: Animated.Value;
  motion: boolean;
}) {
  const ink = useInk();
  const side = (body.r * 2 + 14) * scale;
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: body.x * scale - side / 2,
        top: body.y * scale - side / 2,
        width: side,
        height: side,
        borderRadius: side / 2,
        borderWidth: 1.5,
        borderColor: ink.tones[body.signal],
        opacity: motion
          ? pulse.interpolate({
              inputRange: [0, 0.7, 1],
              outputRange: [0.85, 0, 0],
            })
          : 0.55,
        transform: motion
          ? [
              {
                scale: pulse.interpolate({
                  inputRange: [0, 0.7, 1],
                  outputRange: [0.9, 1.9, 1.9],
                }),
              },
            ]
          : [],
      }}
    />
  );
}

function Legs({
  line,
  open,
  start,
}: {
  line: Workline;
  open?: (leg: Leg) => void;
  start: () => void;
}) {
  const ink = useInk();
  const sizes = useSizes();
  return (
    <View
      role="region"
      aria-label="航迹"
      style={{
        gap: 4,
        padding: sizes.finger ? 10 : 14,
        backgroundColor: ink.background,
        borderWidth: 1,
        borderColor: ink.edge,
        borderRadius: 16,
      }}
    >
      <View style={{ ...row, paddingHorizontal: 4, paddingBottom: 4 }}>
        <T bold flex size={17} color={ink.paper}>
          航迹
        </T>
        <T size={sizes.secondary} color={ink.soft}>
          {line.legs.length} 个会话
        </T>
      </View>
      {line.legs.length === 0 ? (
        <View style={{ gap: 8, padding: 4 }}>
          <T color={ink.soft} lines={3}>
            这条工作线还没有会话。
          </T>
          <View style={wrap}>
            <Button selected label="新建第一个会话" on={start} />
          </View>
        </View>
      ) : (
        line.legs.map((leg) => (
          <LegRow key={leg.a.ref.key} leg={leg} open={open} />
        ))
      )}
    </View>
  );
}

function LegRow({ leg, open }: { leg: Leg; open?: (leg: Leg) => void }) {
  const ink = useInk();
  const sizes = useSizes();
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const tone = ink.tones[leg.signal];
  const service = serviceStatus(leg.a);
  const detail = [
    states[leg.state],
    service,
    leg.a.provider,
    elapsed(new Date(leg.last || leg.created).toISOString()),
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        "打开会话 " +
        leg.name +
        " · " +
        states[leg.state] +
        (service ? " · " + service : "")
      }
      disabled={!open}
      onPress={() => open?.(leg)}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      onFocus={() => setFocus(keyboardFocus())}
      onBlur={() => setFocus(false)}
      style={({ pressed }) => ({
        ...row,
        gap: 10,
        minHeight: sizes.finger ? 52 : 44,
        paddingHorizontal: 8,
        paddingVertical: 6,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: focus ? ink.trace : "transparent",
        backgroundColor: hover && open ? ink.hover : undefined,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View
        style={{
          width: 12,
          height: 12,
          borderRadius: 6,
          backgroundColor: tone,
          borderWidth: waiting(leg.signal) ? 2 : 0,
          borderColor: ink.background,
          shadowColor: tone,
          shadowOpacity: leg.signal === "执行中" ? 0.8 : 0,
          shadowRadius: 6,
        }}
      />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T bold lines={2} size={sizes.title} color={ink.paper}>
          {leg.name}
        </T>
        <T
          lines={service ? 2 : 1}
          size={sizes.secondary}
          color={waiting(leg.signal) ? tone : ink.soft}
        >
          {detail}
        </T>
      </View>
      {open && <Icon name="right" color={ink.soft} />}
    </Pressable>
  );
}
