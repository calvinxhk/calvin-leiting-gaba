import React, { memo, useEffect, useMemo, useState } from "react";
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  View,
  useWindowDimensions,
} from "react-native";
import { Icon as Graphic } from "@getpaseo/plugin/client/ui";
import {
  fleetArt,
  mapSize,
  satelliteArt,
  stationColor,
  sweepArt,
  type FleetMap,
  type MapFocus,
  type Planet,
  type Station,
} from "./fleet-map";
import { accountName } from "./foresight";
import { Icon, Tool } from "./icons";
import { OrbitMark } from "./orbit";
import { ProjectSessions } from "./project-pulse";
import { connectionNames } from "./hosts";
import type { A, Host } from "./model";
import { signals } from "./signals";
import { Card, Heading, Mix, TowerLine } from "./tower";
import { span, type QuotaAccount } from "./usage";
import {
  Button,
  T,
  keyboardFocus,
  row,
  wrap,
  useInk,
  useMotion,
  useSizes,
} from "./ui";

export function useLoop(duration: number, on: boolean) {
  const [phase] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!on) {
      phase.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(phase, {
        toValue: 1,
        duration,
        easing: Easing.linear,
        isInteraction: false,
        useNativeDriver: Platform.OS !== "web",
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [on, duration, phase]);
  return phase;
}

export const spin = (phase: Animated.Value, reverse = false) => ({
  transform: [
    {
      rotate: phase.interpolate({
        inputRange: [0, 1],
        outputRange: reverse ? ["360deg", "0deg"] : ["0deg", "360deg"],
      }),
    },
  ],
});

function stationText(station: Station) {
  if (station.status !== "online")
    return "主机 " + station.label + " · " + connectionNames[station.status];
  if (!station.total) return "主机 " + station.label + " · 在线 · 暂无会话";
  return (
    "主机 " +
    station.label +
    " · 在线 · " +
    station.total +
    " 个会话" +
    (station.need ? "，待应答 " + station.need : "") +
    (station.running ? "，航行中 " + station.running : "")
  );
}

function planetText(planet: Planet) {
  return (
    "项目 " +
    planet.name +
    " · " +
    planet.total +
    " 个会话" +
    (planet.need ? "，待应答 " + planet.need : "") +
    (planet.running ? "，航行中 " + planet.running : "") +
    " · " +
    planet.hosts.size +
    " 台主机"
  );
}

const Sky = memo(function Sky({
  map,
  size,
  focus,
  choose,
}: {
  map: FleetMap;
  size: number;
  focus: MapFocus;
  choose: (next: MapFocus) => void;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const motion = useMotion();
  const sweep = useLoop(8000, motion);
  const orbit = useLoop(30000, motion);
  const pulse = useLoop(2400, motion);
  const [hover, over] = useState<MapFocus>(null);
  const [ring, point] = useState("");
  const lit = hover ?? focus;
  const art = useMemo(
    () => ({ svg: fleetArt(map, ink, lit) }),
    [map, ink, lit],
  );
  const beam = useMemo(() => ({ svg: sweepArt(ink) }), [ink]);
  const moons = useMemo(
    () => map.planets.map((planet) => satelliteArt(planet, ink)),
    [map, ink],
  );
  const scale = size / mapSize;
  // Small maps keep host labels to the name; the list below has the counts.
  const compact = size < 420;
  const at = (value: number) => Math.round(value * scale);
  const chip = ink.background + "D9";
  const same = (a: MapFocus, b: MapFocus) =>
    !!a && !!b && a.kind === b.kind && a.key === b.key;
  const handlers = (next: NonNullable<MapFocus>) => ({
    accessibilityRole: "button" as const,
    accessibilityState: { selected: same(focus, next) },
    onHoverIn: () => over(next),
    onHoverOut: () => over(null),
    onFocus: () => keyboardFocus() && point(next.kind + next.key),
    onBlur: () => point(""),
    onPress: () => choose(same(focus, next) ? null : next),
  });
  const beacons = [
    ...map.planets.map((p) => ({ ...p, mark: "p" + p.key })),
    ...map.stations.map((s) => ({ ...s, mark: "s" + s.id })),
  ].filter((body) => body.need);
  return (
    <View
      role="group"
      aria-label="舰队星图画面"
      style={{ width: size, height: size }}
    >
      <Graphic icon={art} size={size} color={ink.trace} />
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: size,
          height: size,
          overflow: "hidden",
        }}
      >
        <Animated.View
          style={motion ? spin(sweep) : { transform: [{ rotate: "-35deg" }] }}
        >
          <Graphic icon={beam} size={size} color={ink.trace} />
        </Animated.View>
      </View>
      {map.planets.map((planet, index) => {
        const side = moons[index].side * scale;
        return (
          <View
            key={planet.key}
            pointerEvents="none"
            style={{
              position: "absolute",
              left: planet.x * scale - side / 2,
              top: planet.y * scale - side / 2,
              width: side,
              height: side,
              opacity: lit && !sameOrNear(map, lit, planet.key) ? 0.3 : 1,
            }}
          >
            <Animated.View
              style={[
                { width: side, height: side },
                motion && planet.running ? spin(orbit, index % 2 === 1) : null,
              ]}
            >
              <Graphic icon={moons[index]} size={side} color={ink.trace} />
            </Animated.View>
          </View>
        );
      })}
      {beacons.map((body) => {
        const side = (body.r * 2 + 14) * scale;
        return (
          <Animated.View
            key={body.mark}
            pointerEvents="none"
            style={{
              position: "absolute",
              left: body.x * scale - side / 2,
              top: body.y * scale - side / 2,
              width: side,
              height: side,
              borderRadius: side / 2,
              borderWidth: 1.5,
              borderColor: body.error ? ink.tones.异常 : ink.tones.待回答,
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
      })}
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: at(200 - 27),
          top: at(200 - 27),
          width: at(54),
          height: at(54),
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <OrbitMark size={at(42)} />
      </View>
      {map.planets.map((planet) => {
        const width = Math.min(110, Math.round(size * 0.27));
        const left = Math.max(
          0,
          Math.min(size - width, planet.x * scale - width / 2),
        );
        return (
          <View
            key={"label" + planet.key}
            pointerEvents="none"
            style={{
              position: "absolute",
              left,
              width,
              top: (planet.y + planet.r + 11) * scale,
              alignItems: "center",
              opacity: lit && !sameOrNear(map, lit, planet.key) ? 0.35 : 1,
            }}
          >
            <View
              style={{
                ...row,
                gap: 4,
                maxWidth: "100%",
                paddingHorizontal: 5,
                borderRadius: 6,
                backgroundColor: chip,
              }}
            >
              <T bold size={sizes.secondary} color={ink.paper}>
                {planet.name}
              </T>
              <T tabular size={sizes.secondary} color={ink.soft}>
                {planet.total}
              </T>
            </View>
          </View>
        );
      })}
      {map.stations.map((station) => {
        const width = Math.min(128, Math.round(size * (compact ? 0.34 : 0.31)));
        const left = Math.max(
          0,
          Math.min(size - width, station.x * scale - width / 2),
        );
        const above = station.y < mapSize / 2 - 1;
        const reach = (station.r + 9) * scale;
        const color = stationColor(station.status, ink);
        return (
          <View
            key={"label" + station.id}
            pointerEvents="none"
            style={{
              position: "absolute",
              left,
              width,
              alignItems: "center",
              ...(above
                ? { bottom: size - station.y * scale + reach }
                : { top: station.y * scale + reach }),
              opacity:
                lit && !sameOrNear(map, lit, station.id, "host") ? 0.35 : 1,
            }}
          >
            <View
              style={{
                ...row,
                gap: 4,
                maxWidth: "100%",
                paddingHorizontal: 5,
                borderRadius: 6,
                backgroundColor: chip,
              }}
            >
              <T
                bold
                size={sizes.secondary}
                color={station.status === "online" ? ink.paper : ink.soft}
              >
                {station.label}
              </T>
              {!(compact && station.status === "online") && (
                <T tabular size={sizes.secondary} color={color}>
                  {station.status === "online"
                    ? String(station.total)
                    : connectionNames[station.status]}
                </T>
              )}
            </View>
          </View>
        );
      })}
      {[
        ...map.planets.map((p) => ({
          next: { kind: "project" as const, key: p.key },
          x: p.x,
          y: p.y,
          r: p.r + 6,
          label: planetText(p),
        })),
        ...map.stations.map((s) => ({
          next: { kind: "host" as const, key: s.id },
          x: s.x,
          y: s.y,
          r: s.r + 6,
          label: stationText(s),
        })),
      ].map(({ next, x, y, r, label }) => {
        const box = Math.max(sizes.hit, Math.round(r * 2 * scale));
        const focused = ring === next.kind + next.key;
        return (
          <Pressable
            key={next.kind + next.key}
            {...handlers(next)}
            accessibilityLabel={label}
            style={({ pressed }) => ({
              position: "absolute",
              left: x * scale - box / 2,
              top: y * scale - box / 2,
              width: box,
              height: box,
              borderRadius: box / 2,
              borderWidth: focused ? 2 : 0,
              borderColor: ink.trace,
              backgroundColor: pressed ? ink.hover + "66" : undefined,
              cursor: "pointer",
            })}
          />
        );
      })}
    </View>
  );
});

function sameOrNear(
  map: FleetMap,
  focus: NonNullable<MapFocus>,
  key: string,
  kind: "host" | "project" = "project",
) {
  if (focus.kind === kind) {
    if (focus.key === key) return true;
    return false;
  }
  return map.routes.some((route) =>
    kind === "project"
      ? route.host === focus.key && route.project === key
      : route.project === focus.key && route.host === key,
  );
}

function Dot({ color, size = 8 }: { color: string; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
      }}
    />
  );
}

function Figures({
  need,
  running,
  total,
  extra,
}: {
  need: number;
  running: number;
  total?: number;
  extra?: string;
}) {
  const ink = useInk();
  const sizes = useSizes();
  return (
    <View style={{ ...wrap, columnGap: 10, rowGap: 2 }}>
      {!!need && (
        <T tabular bold size={sizes.control} color={ink.tones.待回答}>
          待应答 {need}
        </T>
      )}
      {!!running && (
        <T tabular size={sizes.control} color={ink.tones.执行中}>
          航行中 {running}
        </T>
      )}
      <T tabular size={sizes.control} color={ink.soft}>
        {[total !== undefined && total + " 个会话", extra]
          .filter(Boolean)
          .join(" · ")}
      </T>
    </View>
  );
}

function FleetReadout({
  map,
  hosts,
  choose,
}: {
  map: FleetMap;
  hosts: readonly Pick<Host, "serverId" | "label" | "status">[];
  choose: (next: MapFocus) => void;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const stations = new Map(map.stations.map((s) => [s.id, s]));
  const online = hosts.filter((host) => host.status === "online").length;
  return (
    <View style={{ gap: 6 }}>
      <T bold color={ink.paper}>
        全部主机 · {online}/{hosts.length} 在线
      </T>
      {hosts.map((host) => {
        const station = stations.get(host.serverId);
        const color = stationColor(host.status, ink);
        const live = host.status === "online";
        const status = connectionNames[host.status];
        const label = [
          host.label,
          status,
          live && station && "航行中 " + station.running,
          live && station && "异常 " + station.error,
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <TowerLine
            key={host.serverId}
            label={station ? "查看主机 " + label : label}
            on={
              station
                ? () => choose({ kind: "host", key: host.serverId })
                : undefined
            }
          >
            <View style={{ ...row, gap: 7 }}>
              <Dot color={color} />
              <T flex bold lines={2} color={live ? ink.paper : ink.soft}>
                {host.label}
              </T>
              <T size={sizes.control} color={color}>
                {status}
              </T>
              {live && station && (
                <>
                  <T
                    tabular
                    size={sizes.control}
                    color={station.running ? ink.tones.执行中 : ink.soft}
                  >
                    航行中 {station.running}
                  </T>
                  <T
                    tabular
                    bold={!!station.error}
                    size={sizes.control}
                    color={station.error ? ink.tones.异常 : ink.soft}
                  >
                    异常 {station.error}
                  </T>
                </>
              )}
              {station && <Icon name="right" color={ink.soft} />}
            </View>
          </TowerLine>
        );
      })}
    </View>
  );
}

function Back({ on }: { on: () => void }) {
  return <Button small quiet label="返回全舰队" on={on} />;
}

function HostReadout({
  station,
  map,
  accounts,
  fuel,
  choose,
}: {
  station: Station;
  map: FleetMap;
  accounts: readonly QuotaAccount[];
  fuel: (key: string) => void;
  choose: (next: MapFocus) => void;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const color = stationColor(station.status, ink);
  const planets = new Map(map.planets.map((p) => [p.key, p]));
  const routes = map.routes
    .filter((route) => route.host === station.id)
    .sort((a, b) => b.count - a.count);
  const mine = accounts.filter((account) => account.hosts.includes(station.id));
  return (
    <View style={{ gap: 8 }}>
      <View style={{ ...row, gap: 8 }}>
        <Dot color={color} size={10} />
        <T flex bold size={17} color={ink.paper}>
          {station.label}
        </T>
        <Back on={() => choose(null)} />
      </View>
      <T size={sizes.control} color={color}>
        {connectionNames[station.status]}
        {station.status === "online"
          ? " · " + station.projects + " 个项目"
          : ""}
      </T>
      {station.total > 0 && (
        <>
          <Mix parts={station.parts} total={station.total} />
          <Figures
            need={station.need}
            running={station.running}
            total={station.total}
            extra={station.error ? "异常 " + station.error : undefined}
          />
        </>
      )}
      {!!routes.length && (
        <T bold size={sizes.control} color={ink.soft}>
          项目
        </T>
      )}
      {routes.map((route) => {
        const planet = planets.get(route.project);
        if (!planet) return null;
        return (
          <TowerLine
            key={route.project}
            label={
              "查看项目 " +
              planet.name +
              " · 这台主机上 " +
              route.count +
              " 个会话" +
              (route.need ? "，待应答 " + route.need : "")
            }
            on={() => choose({ kind: "project", key: planet.key })}
          >
            <View style={{ ...row, gap: 8 }}>
              <Dot color={ink.tones[planet.tone]} />
              <T flex bold color={ink.paper}>
                {planet.name}
              </T>
              {!!route.need && (
                <T tabular size={sizes.control} color={ink.tones.待回答}>
                  待应答 {route.need}
                </T>
              )}
              <T tabular color={ink.paper}>
                {route.count} 会话
              </T>
              <Icon name="right" color={ink.soft} />
            </View>
          </TowerLine>
        );
      })}
      {!!mine.length && (
        <T bold size={sizes.control} color={ink.soft}>
          套餐燃料
        </T>
      )}
      {mine.map((account) => (
        <TowerLine
          key={account.key}
          label={"在燃料舱查看 " + accountName(account)}
          on={() => fuel(account.key)}
        >
          <View style={row}>
            <Icon name="gauge" color={ink.trace} />
            <T flex bold lines={2} color={ink.paper}>
              {accountName(account)}
            </T>
            <T size={sizes.control} color={ink.trace}>
              看燃料舱
            </T>
            <Icon name="up" color={ink.trace} />
          </View>
        </TowerLine>
      ))}
    </View>
  );
}

function ProjectReadout({
  planet,
  map,
  names,
  open,
  choose,
}: {
  planet: Planet;
  map: FleetMap;
  names: ReadonlyMap<string, string>;
  open: (agent: A) => void;
  choose: (next: MapFocus) => void;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const stations = new Map(map.stations.map((s) => [s.id, s]));
  const [sessions, toggle] = useState(false);
  const hosts = [...planet.hosts].sort((a, b) => b[1] - a[1]);
  const kinds = signals.filter((name) => planet.parts[name]);
  return (
    <View style={{ gap: 8 }}>
      <View style={{ ...row, gap: 8 }}>
        <Dot color={ink.tones[planet.tone]} size={10} />
        <T flex bold size={17} color={ink.paper}>
          {planet.name}
        </T>
        <Back on={() => choose(null)} />
      </View>
      <T size={sizes.control} color={ink.soft}>
        分布在 {planet.hosts.size} 台主机
        {planet.latest === undefined
          ? ""
          : " · 最后活动 " +
            (planet.latest < 60_000 ? "刚刚" : span(planet.latest) + "前")}
      </T>
      <View style={{ ...wrap, columnGap: 10, rowGap: 4 }}>
        {kinds.map((name) => (
          <View key={name} style={{ ...row, gap: 5 }}>
            <Dot color={ink.tones[name]} />
            <T tabular size={sizes.control} color={ink.soft}>
              {name} {planet.parts[name]}
            </T>
          </View>
        ))}
      </View>
      <T bold size={sizes.control} color={ink.soft}>
        主机
      </T>
      {hosts.map(([id, count]) => {
        const station = stations.get(id);
        const name = station?.label ?? names.get(id) ?? id;
        return (
          <TowerLine
            key={id}
            label={
              "查看主机 " + name + " · 这个项目在上面有 " + count + " 个会话"
            }
            on={station ? () => choose({ kind: "host", key: id }) : undefined}
          >
            <View style={{ ...row, gap: 8 }}>
              <Dot color={stationColor(station?.status ?? "online", ink)} />
              <T flex bold color={ink.paper}>
                {name}
              </T>
              <T tabular color={ink.paper}>
                {count} 会话
              </T>
              {station && <Icon name="right" color={ink.soft} />}
            </View>
          </TowerLine>
        );
      })}
      <TowerLine
        label={(sessions ? "收起 " : "查看 ") + planet.name + " 的会话"}
        expanded={sessions}
        on={() => toggle(!sessions)}
      >
        <View style={row}>
          <Icon name="agent" color={ink.trace} />
          <T flex bold color={ink.trace}>
            {sessions ? "收起会话" : "查看会话"} · {planet.total}
          </T>
          <Icon name={sessions ? "down" : "right"} color={ink.trace} />
        </View>
      </TowerLine>
      {sessions && (
        <ProjectSessions project={planet.project} names={names} open={open} />
      )}
    </View>
  );
}

// The whole fleet in one picture: hosts on the outer orbit, projects inside,
// a route wherever a host carries a project's sessions.
export function FleetChart({
  map,
  hosts,
  accounts,
  names,
  open,
  fuel,
}: {
  map: FleetMap;
  hosts: readonly Pick<Host, "serverId" | "label" | "status">[];
  accounts: readonly QuotaAccount[];
  names: ReadonlyMap<string, string>;
  open: (agent: A) => void;
  fuel: (key: string) => void;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const { fontScale } = useWindowDimensions();
  const [width, measure] = useState(0);
  const [focus, choose] = useState<MapFocus>(null);
  const [preference, setExpanded] = useState<boolean>();
  const expanded = preference ?? hosts.length > 1;
  const beside = width >= 720 * Math.max(1, fontScale);
  const size = Math.floor(
    beside ? Math.min(460, width * 0.51) : Math.min(width, 480),
  );
  const station =
    focus?.kind === "host"
      ? map.stations.find((s) => s.id === focus.key)
      : undefined;
  const planet =
    focus?.kind === "project"
      ? map.planets.find((p) => p.key === focus.key)
      : undefined;
  // A host or project that left the map takes its selection with it.
  useEffect(() => {
    if (focus && !station && !planet) choose(null);
  }, [focus, station, planet]);
  const readout = station ? (
    <HostReadout
      station={station}
      map={map}
      accounts={accounts}
      fuel={fuel}
      choose={choose}
    />
  ) : planet ? (
    <ProjectReadout
      key={planet.key}
      open={open}
      planet={planet}
      map={map}
      names={names}
      choose={choose}
    />
  ) : (
    <FleetReadout map={map} hosts={hosts} choose={choose} />
  );
  const overflow = [
    map.hiddenHosts && map.hiddenHosts + " 台主机",
    map.hiddenProjects && map.hiddenProjects + " 个项目",
    map.hiddenSessions && map.hiddenSessions + " 个会话",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <Card label="舰队星图">
      <Heading name="舰队星图">
        <View style={{ ...wrap, columnGap: 12, rowGap: 4 }}>
          <View style={{ ...row, gap: 5 }}>
            <Icon name="hexagon" color={ink.trace} />
            <T tabular size={sizes.control} color={ink.soft}>
              {hosts.length} 台主机
            </T>
          </View>
          <View style={{ ...row, gap: 5 }}>
            <Icon name="circle" color={ink.fuel.ok} />
            <T tabular size={sizes.control} color={ink.soft}>
              {map.planets.length + map.hiddenProjects} 个项目
            </T>
          </View>
        </View>
        <Tool
          label={expanded ? "收起舰队星图" : "展开舰队星图"}
          icon={expanded ? "down" : "right"}
          caption={expanded ? "收起" : "展开"}
          expanded={expanded}
          on={() => setExpanded(!expanded)}
        />
      </Heading>
      {expanded && (
        <>
          {!!overflow && (
            <T size={sizes.secondary} lines={2} color={ink.soft}>
              图外 · {overflow}
            </T>
          )}
          <View
            onLayout={(event) => measure(event.nativeEvent.layout.width)}
            style={{
              flexDirection: beside ? "row" : "column",
              alignItems: beside ? "flex-start" : "center",
              gap: 16,
            }}
          >
            {size > 0 && (
              <Sky map={map} size={size} focus={focus} choose={choose} />
            )}
            <View
              style={
                beside
                  ? { flex: 1, minWidth: 0 }
                  : { width: "100%", minWidth: 0 }
              }
            >
              {readout}
            </View>
          </View>
        </>
      )}
    </Card>
  );
}
