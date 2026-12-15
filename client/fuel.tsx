import React, { useMemo, useState, type ReactNode } from "react";
import { Pressable, Text, View, useWindowDimensions } from "react-native";
import { ProviderIcon, ScrollView } from "@getpaseo/plugin/client/ui";
import { deckPlan } from "./fuel-art";
import { FuelGauge, MiniGauge } from "./fuel-gauge";
import { Icon, Tool, tooltip } from "./icons";
import {
  compact,
  contextLoad,
  crowded,
  filling,
  money,
  paceLine,
  paceOf,
  pressing,
  resetLine,
  ringWindows,
  span,
  type FleetUsage,
  type Load,
  type QuotaAccount,
  type QuotaWindow,
  type Tone,
  type Usage,
  promptTokens,
} from "./usage";
import { Button, keyboardFocus, row, T, useInk, useSizes } from "./ui";

const percent = (used: number | undefined) =>
  used === undefined ? "—" : Math.round(used) + "%";

// A quota bar the height of a rule, with a notch where the clock stands.
function Meter({
  used,
  elapsed,
  tone,
}: {
  used: number | undefined;
  elapsed?: number;
  tone: Tone;
}) {
  const ink = useInk();
  return (
    <View style={{ height: 8, justifyContent: "center" }}>
      <View
        style={{
          height: 4,
          borderRadius: 4,
          backgroundColor: ink.cell,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            width: `${Math.min(100, used ?? 0)}%`,
            height: 4,
            borderRadius: 4,
            backgroundColor: ink.fuel[tone],
          }}
        />
      </View>
      {elapsed !== undefined && (
        <View
          style={{
            position: "absolute",
            left: `${elapsed * 100}%`,
            marginLeft: -1,
            top: 0,
            bottom: 0,
            width: 2,
            borderRadius: 1,
            backgroundColor: ink.paper,
          }}
        />
      )}
    </View>
  );
}

// A forecast is a warning. It turns into an alarm when the quota is gone, or
// will be within the half hour.
function reading(window: QuotaWindow, now: number) {
  const pace = paceOf(window, now);
  const soon =
    pace.runsOutAt !== undefined && pace.runsOutAt - now <= 30 * 60_000;
  const alarm: Tone | undefined =
    pace.verdict === "empty" || (pace.verdict === "over" && soon)
      ? "danger"
      : pace.verdict === "over" || pace.verdict === "tight"
        ? "warning"
        : undefined;
  return {
    pace,
    reset: resetLine(window, now),
    verdict: paceLine(pace, now),
    alarm,
    urgent: pace.verdict === "over" || pace.verdict === "empty",
  };
}

function WindowRow({
  window,
  now,
  hot,
  dense,
  plain = false,
  enter,
  leave,
  pin,
}: {
  window: QuotaWindow;
  now: number;
  hot: boolean;
  plain?: boolean;
  // A narrow plate has one line for the name, the reset time and the figure.
  dense: boolean;
  enter: () => void;
  leave: () => void;
  pin: () => void;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const [focused, focus] = useState(false);
  const { pace, reset, verdict, alarm, urgent } = reading(window, now);
  const label = [
    window.name,
    window.used === undefined
      ? "没有读数"
      : "已用 " + Math.round(window.used) + "%",
    reset,
    verdict,
  ]
    .filter(Boolean)
    .join("，");
  const forecast = !!verdict && (!dense || !!alarm) && (
    <T
      tabular
      bold={urgent}
      size={sizes.secondary}
      color={alarm ? ink.fuel[alarm] : ink.soft}
    >
      {verdict}
    </T>
  );
  return (
    <Pressable
      ref={tooltip(label)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: hot }}
      // React Native Web reads the ARIA prop, native the state above.
      aria-selected={hot}
      onPress={pin}
      onHoverIn={enter}
      onHoverOut={leave}
      onFocus={() => {
        focus(keyboardFocus());
        if (keyboardFocus()) enter();
      }}
      onBlur={() => {
        focus(false);
        leave();
      }}
      style={{
        gap: 2,
        paddingVertical: plain ? 3 : 5,
        paddingHorizontal: 8,
        borderRadius: 9,
        borderWidth: 1,
        borderColor: focused ? ink.trace : "transparent",
        backgroundColor: hot ? ink.hover : undefined,
        cursor: "pointer",
      }}
    >
      <View style={{ ...row, gap: 8 }}>
        <T flex={!dense || plain} bold size={sizes.control} color={ink.paper}>
          {window.name}
        </T>
        {dense && !plain && (
          <T flex tabular size={sizes.secondary} color={ink.soft}>
            {reset}
          </T>
        )}
        <T
          tabular
          bold
          size={sizes.title}
          color={window.tone === "ok" ? ink.paper : ink.fuel[window.tone]}
        >
          {percent(window.used)}
        </T>
      </View>
      <Meter used={window.used} elapsed={pace.elapsed} tone={window.tone} />
      {plain
        ? forecast ||
          (!!reset && (
            <T tabular size={sizes.secondary} color={ink.soft}>
              {reset}
            </T>
          ))
        : dense
          ? forecast
          : !!(reset || verdict) && (
              <View
                style={{ ...row, flexWrap: "wrap", columnGap: 8, rowGap: 0 }}
              >
                {!!reset && (
                  <T tabular size={sizes.secondary} color={ink.soft}>
                    {reset}
                  </T>
                )}
                {forecast}
              </View>
            )}
    </Pressable>
  );
}

function hostsLine(
  hosts: string[],
  names: ReadonlyMap<string, string>,
  brief = false,
) {
  const first = names.get(hosts[0]) ?? hosts[0];
  if (hosts.length < 2) return first;
  return brief
    ? hosts.length + " 台主机"
    : first + " 等 " + hosts.length + " 台";
}

function Plate({
  children,
  width,
  share = false,
  alarm = false,
}: {
  children: ReactNode;
  width?: number;
  // Split a row's width evenly with the plates beside this one.
  share?: boolean;
  alarm?: boolean;
}) {
  const ink = useInk();
  return (
    <View
      style={{
        width,
        ...(share ? { flexGrow: 1, flexShrink: 1, flexBasis: 0 } : null),
        minWidth: 0,
        padding: 12,
        gap: 8,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: alarm ? ink.fuel.danger + "8C" : ink.edge,
        backgroundColor: ink.panel,
      }}
    >
      {children}
    </View>
  );
}

// One signed-in plan: its windows on a gauge, and each window spelled out.
function Account({
  account,
  names,
  now,
  width,
  wide = false,
  brief = false,
}: {
  account: QuotaAccount;
  names: ReadonlyMap<string, string>;
  now: number;
  width?: number;
  // Room for the windows beside the gauge, each with its forecast.
  wide?: boolean;
  // A popover's version: a small gauge with one line per window.
  brief?: boolean;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const rings = useMemo(() => ringWindows(account), [account]);
  const order = useMemo(
    () => [
      ...rings,
      ...account.windows.filter((window) => !rings.includes(window)),
    ],
    [account, rings],
  );
  // A hovered window wins over a pinned one, and with neither the gauge
  // reads the window that is closest to its limit.
  const [peeked, peek] = useState<string>();
  const [pinned, pin] = useState<string>();
  const chosen = order.find(({ id }) => id === (peeked ?? pinned));
  const shown = chosen ?? pressing(rings) ?? pressing(order);
  const ring = chosen ? rings.indexOf(chosen) : -1;
  const alarm = order.some(({ tone }) => tone === "danger");
  const inner = (width ?? 0) - 26;
  const beside = wide || brief;
  const size = brief
    ? 92
    : wide
      ? Math.min(156, Math.max(128, Math.floor(inner * 0.43)))
      : Math.min(136, inner - 24);
  const gauge = !!rings.length && (
    <FuelGauge
      size={size}
      readings={rings.map((window) => ({
        used: window.used,
        elapsed: paceOf(window, now).elapsed,
      }))}
      focus={ring}
      value={shown?.used}
      caption={shown?.name ?? ""}
      tone={shown?.tone}
      mark={
        <Text
          allowFontScaling={false}
          style={{ color: ink.soft, fontSize: 10, letterSpacing: 1 }}
        >
          已用
        </Text>
      }
    />
  );
  const windows = (
    <View style={{ flex: beside ? 1 : undefined, minWidth: 0, gap: 1 }}>
      {(brief ? rings : order).map((window) => (
        <WindowRow
          key={window.id}
          window={window}
          now={now}
          hot={chosen === window}
          dense={!wide}
          plain={brief}
          enter={() => peek(window.id)}
          leave={() => peek(undefined)}
          pin={() => pin(pinned === window.id ? undefined : window.id)}
        />
      ))}
      {(brief ? [] : account.balances).map((balance) => (
        <View
          key={balance.id}
          style={{
            ...row,
            flexWrap: "wrap",
            justifyContent: "space-between",
            columnGap: 8,
            rowGap: 0,
            paddingHorizontal: 8,
            paddingVertical: 4,
          }}
        >
          <T size={sizes.control} color={ink.soft}>
            {balance.label}
          </T>
          <T
            tabular
            size={sizes.control}
            color={balance.tone === "ok" ? ink.paper : ink.fuel[balance.tone]}
          >
            {balance.text}
          </T>
        </View>
      ))}
    </View>
  );
  return (
    <Plate width={width} alarm={alarm}>
      <View
        ref={tooltip(account.hosts.map((id) => names.get(id) ?? id).join("、"))}
        style={{ ...row, gap: 6 }}
      >
        <ProviderIcon
          provider={account.provider}
          hostId={account.hosts[0]}
          size={14}
          color={ink.paper}
        />
        <T bold size={sizes.title} color={ink.paper}>
          {account.name}
        </T>
        {!!account.plan && (
          <View
            style={{
              paddingHorizontal: 6,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: ink.chipEdge,
              backgroundColor: ink.chip,
            }}
          >
            <T size={sizes.secondary} color={ink.paper}>
              {account.plan}
            </T>
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0, alignItems: "flex-end" }}>
          <T size={sizes.secondary} color={ink.soft}>
            {hostsLine(account.hosts, names, !wide)}
          </T>
        </View>
      </View>
      {beside ? (
        <View style={{ ...row, gap: brief ? 6 : 10, alignItems: "center" }}>
          {gauge}
          {windows}
        </View>
      ) : (
        <>
          {gauge && <View style={{ alignItems: "center" }}>{gauge}</View>}
          {windows}
        </>
      )}
    </Plate>
  );
}

const barWidth = 8;
const barPitch = 11;
const bayHeight = 58;

function loadTone(load: number): Tone {
  return load >= crowded ? "danger" : load >= filling ? "warning" : "ok";
}

function loadLine({ load, used, max }: Load) {
  return Math.round(load * 100) + "% · " + compact(used) + " / " + compact(max);
}

// Every session with a context reading as one bar, fullest first. The two
// rules mark where a session starts to fill up and where it is about to
// compact its history.
function ContextBay({
  loads,
  open,
}: {
  loads: Load[];
  open: (key: string) => void;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const [width, measure] = useState(0);
  const [hot, heat] = useState<string>();
  const [focused, focus] = useState<string>();
  const room = Math.max(1, Math.floor((width - 26 + 3) / barPitch));
  const bars = loads.slice(0, room);
  const rest = loads.length - bars.length;
  const full = loads.filter(({ load }) => load >= crowded).length;
  const chosen = bars.find(({ key }) => key === hot) ?? loads[0];
  return (
    <View
      onLayout={(event) => measure(event.nativeEvent.layout.width)}
      style={{ gap: 8 }}
    >
      <View style={{ ...row, gap: 8 }}>
        <T bold size={sizes.title} color={ink.paper}>
          上下文
        </T>
        <T
          flex
          tabular
          size={sizes.secondary}
          color={full ? ink.fuel.danger : ink.soft}
        >
          {!loads.length
            ? ""
            : full
              ? full + " 个会话逼近上限"
              : loads.length + " 个会话有读数"}
        </T>
      </View>
      {loads.length ? (
        <>
          <View style={{ height: bayHeight, justifyContent: "flex-end" }}>
            {[crowded, filling].map((level) => (
              <View
                key={level}
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  bottom: level * bayHeight,
                  ...row,
                  gap: 4,
                }}
              >
                <View
                  style={{
                    flex: 1,
                    height: 1,
                    backgroundColor: ink.fuel[loadTone(level)],
                    opacity: 0.4,
                  }}
                />
                <Text
                  allowFontScaling={false}
                  style={{
                    width: 22,
                    fontSize: 9,
                    lineHeight: 10,
                    marginVertical: -5,
                    color: ink.fuel[loadTone(level)],
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {level * 100}%
                </Text>
              </View>
            ))}
            <View
              style={{
                flexDirection: "row",
                alignItems: "flex-end",
                gap: barPitch - barWidth,
                height: bayHeight,
              }}
            >
              {bars.map((item) => {
                const label =
                  "打开会话 " +
                  item.name +
                  " · 上下文 " +
                  Math.round(item.load * 100) +
                  "%";
                const lit = hot === item.key;
                return (
                  <Pressable
                    key={item.key}
                    ref={tooltip(label)}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                    onPress={() => open(item.key)}
                    onHoverIn={() => heat(item.key)}
                    onHoverOut={() => heat(undefined)}
                    onFocus={() => {
                      if (!keyboardFocus()) return;
                      focus(item.key);
                      heat(item.key);
                    }}
                    onBlur={() => {
                      focus(undefined);
                      heat(undefined);
                    }}
                    style={{
                      width: barWidth,
                      height: bayHeight,
                      justifyContent: "flex-end",
                      cursor: "pointer",
                      borderRadius: 3,
                      backgroundColor: lit ? ink.hover : undefined,
                    }}
                  >
                    <View
                      style={{
                        height: Math.max(3, item.load * bayHeight),
                        borderRadius: 2.5,
                        borderWidth: focused === item.key ? 1 : 0,
                        borderColor: ink.paper,
                        backgroundColor: ink.fuel[loadTone(item.load)],
                        opacity: lit ? 1 : hot ? 0.45 : 0.82,
                      }}
                    />
                  </Pressable>
                );
              })}
              {rest > 0 && (
                <T tabular size={sizes.secondary} color={ink.soft}>
                  +{rest}
                </T>
              )}
            </View>
          </View>
          <View style={{ ...row, gap: 8 }}>
            <T flex size={sizes.control} color={ink.paper}>
              {chosen.name}
            </T>
            <T
              tabular
              bold
              size={sizes.control}
              color={
                loadTone(chosen.load) === "ok"
                  ? ink.paper
                  : ink.fuel[loadTone(chosen.load)]
              }
            >
              {loadLine(chosen)}
            </T>
          </View>
        </>
      ) : (
        <T lines={2} size={sizes.control} color={ink.soft}>
          这些会话还没有上下文读数，下一轮回复后出现。
        </T>
      )}
    </View>
  );
}

function Part({
  color,
  name,
  value,
}: {
  color: string;
  name: string;
  value: number;
}) {
  const ink = useInk();
  const sizes = useSizes();
  return (
    <View style={{ ...row, gap: 5 }}>
      <View
        style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: color }}
      />
      <T size={sizes.secondary} color={ink.soft}>
        {name}
      </T>
      <T tabular bold size={sizes.secondary} color={ink.paper}>
        {compact(value)}
      </T>
    </View>
  );
}

// What the sessions' latest turns were made of. A host reports one turn per
// session, so this is a cross-section of now and not a running total.
function TokenMix({ fleet }: { fleet: FleetUsage }) {
  const ink = useInk();
  const sizes = useSizes();
  const fresh = Math.max(0, fleet.prompt - fleet.cached);
  const parts = [
    { name: "缓存命中", value: fleet.cached, color: ink.tokens.cached },
    { name: "新输入", value: fresh, color: ink.tokens.fresh },
    { name: "输出", value: fleet.output, color: ink.tokens.output },
  ];
  const total = fleet.prompt + fleet.output;
  return (
    <View style={{ gap: 8 }}>
      <View style={{ ...row, gap: 8 }}>
        <T bold size={sizes.title} color={ink.paper}>
          最近一轮 token
        </T>
        <T flex tabular size={sizes.secondary} color={ink.soft}>
          {fleet.metered ? fleet.metered + " 个会话" : ""}
        </T>
      </View>
      {fleet.metered ? (
        <>
          <View style={{ ...row, alignItems: "flex-end", gap: 10 }}>
            <Text
              allowFontScaling={false}
              style={{
                color: ink.paper,
                fontSize: 26,
                lineHeight: 30,
                fontWeight: "800",
                fontVariant: ["tabular-nums"],
              }}
            >
              {compact(total)}
            </Text>
            <View style={{ flex: 1, minWidth: 0, paddingBottom: 3 }}>
              <T tabular size={sizes.secondary} color={ink.soft}>
                {[
                  fleet.hit === undefined
                    ? ""
                    : "缓存命中率 " + Math.round(fleet.hit * 100) + "%",
                  fleet.priced ? "费用估算 " + money(fleet.cost) : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </T>
            </View>
          </View>
          <View
            style={{
              flexDirection: "row",
              height: 10,
              gap: 2,
              borderRadius: 5,
              overflow: "hidden",
            }}
          >
            {parts.map(
              ({ name, value, color }) =>
                value > 0 && (
                  <View
                    key={name}
                    style={{
                      flexGrow: value,
                      flexBasis: 0,
                      minWidth: 4,
                      backgroundColor: color,
                    }}
                  />
                ),
            )}
          </View>
          <View style={{ ...row, flexWrap: "wrap", columnGap: 12, rowGap: 2 }}>
            {parts.map((part) => (
              <Part key={part.name} {...part} />
            ))}
          </View>
          <T lines={2} size={sizes.secondary} color={ink.soft}>
            每个会话最后一次回复的用量，不是累计。
          </T>
        </>
      ) : (
        <T lines={2} size={sizes.control} color={ink.soft}>
          这些会话还没有 token 读数，下一轮回复后出现。
        </T>
      )}
    </View>
  );
}

export type Deck = {
  accounts: QuotaAccount[];
  fleet: FleetUsage;
  names: ReadonlyMap<string, string>;
  now: number;
  // A sheet already carries the deck's name.
  titled: boolean;
  // No host has answered a quota request yet, or the last one failed.
  loading: boolean;
  failed: boolean;
  refresh: () => void;
  open: (key: string) => void;
};

function updated(accounts: QuotaAccount[], now: number) {
  const latest = Math.max(0, ...accounts.map((item) => item.fetchedAt ?? 0));
  if (!latest) return "";
  return now - latest < 60_000 ? "刚刚更新" : span(now - latest) + "前更新";
}

export function FuelDeck({
  accounts,
  fleet,
  names,
  now,
  titled,
  loading,
  failed,
  refresh,
  open,
}: Deck) {
  const ink = useInk();
  const sizes = useSizes();
  const [width, measure] = useState(0);
  const tanks = accounts.filter((item) => !item.problem);
  const faults = accounts.filter((item) => item.problem);
  const plan = deckPlan(width, tanks.length);
  const cluster = !!tanks.length && (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
      {tanks.map((account) => (
        <Account
          key={account.key}
          account={account}
          names={names}
          now={now}
          width={plan.module}
          wide={plan.wide}
        />
      ))}
    </View>
  );
  const split = plan.beside || width < 560;
  const telemetry = (
    <View
      style={{
        flex: plan.beside ? 1 : undefined,
        minWidth: 0,
        flexDirection: split ? "column" : "row",
        gap: 12,
      }}
    >
      <Plate share={!split}>
        <ContextBay loads={fleet.loads} open={open} />
      </Plate>
      <Plate share={!split}>
        <TokenMix fleet={fleet} />
      </Plate>
    </View>
  );
  return (
    <View
      onLayout={(event) => measure(event.nativeEvent.layout.width)}
      style={{ gap: 12 }}
    >
      <View style={{ ...row, gap: 8 }}>
        {titled && (
          <T bold size={15} color={ink.paper}>
            燃料舱
          </T>
        )}
        <T flex tabular size={sizes.secondary} color={ink.soft}>
          {["额度与用量", updated(tanks, now)].filter(Boolean).join(" · ")}
        </T>
        <Tool icon="rotateRight" label="刷新额度" on={refresh} />
      </View>
      {!tanks.length && (
        <Plate>
          <T lines={3} size={sizes.control} color={ink.soft}>
            {loading
              ? "正在读取各主机的额度…"
              : failed
                ? "这些主机没有上报额度。读取额度需要主机运行 Paseo 0.21 或更新的版本。"
                : "这些主机上还没有带额度的提供方登录。"}
          </T>
        </Plate>
      )}
      {width > 0 &&
        (plan.beside ? (
          <View style={{ flexDirection: "row", gap: 12 }}>
            {cluster}
            {telemetry}
          </View>
        ) : (
          <>
            {cluster}
            {telemetry}
          </>
        ))}
      {faults.map((account) => (
        <View key={account.key} style={{ ...row, gap: 6, paddingLeft: 2 }}>
          <Icon name="warn" color={ink.fuel.warning} />
          <T flex lines={2} size={sizes.control} color={ink.soft}>
            {account.name +
              " · " +
              hostsLine(account.hosts, names) +
              "：" +
              account.problem}
          </T>
        </View>
      ))}
    </View>
  );
}

// The reading to put first: among the plans, the window closest to its limit.
export function headline(accounts: QuotaAccount[]) {
  let found: { account: QuotaAccount; window: QuotaWindow } | undefined;
  for (const account of accounts) {
    if (account.problem) continue;
    const window = pressing(ringWindows(account));
    if (!window) continue;
    if (!found || pressing([found.window, window]) !== found.window)
      found = { account, window };
  }
  return found;
}

function Pip({ account, now }: { account: QuotaAccount; now: number }) {
  const ink = useInk();
  const sizes = useSizes();
  const window = pressing(ringWindows(account));
  if (!window) return null;
  const { reset, verdict, alarm } = reading(window, now);
  return (
    <View style={{ ...row, gap: 7, height: slot(sizes.finger) }}>
      <MiniGauge size={30} used={window.used} />
      <View>
        <View style={{ ...row, gap: 5 }}>
          <T bold size={sizes.control} color={ink.paper}>
            {account.name}
          </T>
          <T size={sizes.secondary} color={ink.soft}>
            {window.name}
          </T>
          <T
            tabular
            bold
            size={sizes.control}
            color={window.tone === "ok" ? ink.paper : ink.fuel[window.tone]}
          >
            {percent(window.used)}
          </T>
        </View>
        <T
          tabular
          size={sizes.secondary}
          color={alarm ? ink.fuel[alarm] : ink.soft}
        >
          {alarm ? verdict : reset || verdict || "没有重置时间"}
        </T>
      </View>
    </View>
  );
}

// A reading on the strip is two lines of small type.
const slot = (finger: boolean) => (finger ? 40 : 34);

// The deck in one line: the tightest window of all, the fullest context,
// then the other plans for as long as the line has room. The strip keeps one
// height, so the chart below it stays put while filters change.
export function FuelStrip({
  accounts,
  fleet,
  now,
  selected,
  open,
}: {
  accounts: QuotaAccount[];
  fleet: FleetUsage;
  now: number;
  selected: boolean;
  open: () => void;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const [hot, hover] = useState(false);
  const [focused, focus] = useState(false);
  const tanks = accounts.filter(
    (item) => !item.problem && ringWindows(item).length,
  );
  const top = fleet.loads[0];
  const first = headline(accounts);
  if (!tanks.length && !top && !fleet.metered) return null;
  const others = tanks.filter((item) => item !== first?.account);
  const label =
    (selected ? "收起燃料舱" : "打开燃料舱") +
    (first
      ? " · " +
        first.account.name +
        " " +
        first.window.name +
        " 已用 " +
        percent(first.window.used)
      : "") +
    (fleet.crowded ? " · " + fleet.crowded + " 个会话上下文逼近上限" : "");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded: selected }}
      onPress={open}
      onHoverIn={() => hover(true)}
      onHoverOut={() => hover(false)}
      onFocus={() => focus(keyboardFocus())}
      onBlur={() => focus(false)}
      style={({ pressed }) => ({
        ...row,
        gap: 14,
        height: slot(sizes.finger) + 14,
        paddingLeft: 10,
        paddingRight: 8,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: focused || selected ? ink.trace : ink.edge,
        backgroundColor: hot || selected ? ink.panel : ink.background,
        cursor: "pointer",
        opacity: pressed ? 0.84 : 1,
      })}
    >
      <View
        style={{
          ...row,
          flex: 1,
          minWidth: 0,
          // A reading that does not fit wraps below the line and out of sight.
          flexWrap: "wrap",
          overflow: "hidden",
          height: slot(sizes.finger),
          columnGap: 18,
          rowGap: 12,
        }}
      >
        {first && <Pip account={first.account} now={now} />}
        {top && (
          <View
            style={{
              height: slot(sizes.finger),
              justifyContent: "center",
              maxWidth: "100%",
            }}
          >
            <View style={{ ...row, gap: 5 }}>
              <T bold size={sizes.control} color={ink.paper}>
                上下文
              </T>
              <T
                tabular
                bold
                size={sizes.control}
                color={
                  loadTone(top.load) === "ok"
                    ? ink.paper
                    : ink.fuel[loadTone(top.load)]
                }
              >
                {fleet.crowded
                  ? fleet.crowded + " 个逼近上限"
                  : "最高 " + Math.round(top.load * 100) + "%"}
              </T>
            </View>
            <T size={sizes.secondary} color={ink.soft}>
              {top.name}
            </T>
          </View>
        )}
        {others.map((account) => (
          <Pip key={account.key} account={account} now={now} />
        ))}
      </View>
      <View style={{ ...row, gap: 2 }}>
        {!sizes.finger && (
          <T size={sizes.secondary} color={selected ? ink.trace : ink.soft}>
            燃料舱
          </T>
        )}
        <Icon
          name={selected ? "down" : "right"}
          color={ink.trace}
          role="symbol"
        />
      </View>
    </Pressable>
  );
}

// One session's own reading: how full its context is, and what its latest
// turn was made of.
function SessionCard({ usage, provider }: { usage: Usage; provider: string }) {
  const ink = useInk();
  const sizes = useSizes();
  const load = contextLoad(usage);
  const tone = load === undefined ? "ok" : loadTone(load);
  const prompt = promptTokens(usage, provider);
  const cached = Math.min(prompt, usage.cached ?? 0);
  const metered = usage.input !== undefined || usage.output !== undefined;
  return (
    <Plate alarm={tone === "danger"}>
      <View style={{ ...row, gap: 8 }}>
        <T flex bold size={sizes.title} color={ink.paper}>
          本会话上下文
        </T>
        <T
          tabular
          bold
          size={sizes.title}
          color={tone === "ok" ? ink.paper : ink.fuel[tone]}
        >
          {load === undefined ? "—" : Math.round(load * 100) + "%"}
        </T>
      </View>
      {load !== undefined && (
        <>
          <View style={{ height: 12, justifyContent: "center" }}>
            <View
              style={{
                height: 6,
                borderRadius: 6,
                backgroundColor: ink.cell,
                overflow: "hidden",
              }}
            >
              <View
                style={{
                  width: `${load * 100}%`,
                  height: 6,
                  borderRadius: 6,
                  backgroundColor: ink.fuel[tone],
                }}
              />
            </View>
            {[filling, crowded].map((level) => (
              <View
                key={level}
                style={{
                  position: "absolute",
                  left: `${level * 100}%`,
                  top: 0,
                  bottom: 0,
                  width: 1,
                  backgroundColor: ink.fuel[loadTone(level)],
                }}
              />
            ))}
          </View>
          <T tabular size={sizes.secondary} color={ink.soft} lines={2}>
            {compact(usage.contextUsed!) +
              " / " +
              compact(usage.contextMax!) +
              (load >= crowded
                ? " · 即将压缩历史，适合收尾或另开会话"
                : load >= filling
                  ? " · 过了六成，留意剩余空间"
                  : "")}
          </T>
        </>
      )}
      {metered && (
        <View style={{ ...row, flexWrap: "wrap", columnGap: 12, rowGap: 2 }}>
          <T size={sizes.secondary} color={ink.soft}>
            最近一轮
          </T>
          <Part name="缓存命中" value={cached} color={ink.tokens.cached} />
          <Part
            name="新输入"
            value={prompt - cached}
            color={ink.tokens.fresh}
          />
          <Part
            name="输出"
            value={usage.output ?? 0}
            color={ink.tokens.output}
          />
          {!!usage.cost && (
            <T tabular size={sizes.secondary} color={ink.soft}>
              费用估算 {money(usage.cost)}
            </T>
          )}
        </View>
      )}
    </Plate>
  );
}

// The deck folded into a popover: a session's own reading when there is one,
// then every plan, then the way to the full deck.
export function FuelBrief({
  accounts,
  names,
  now,
  session,
  provider = "",
  loading,
  refresh,
  tower,
}: {
  accounts: QuotaAccount[];
  names: ReadonlyMap<string, string>;
  now: number;
  session?: Usage;
  provider?: string;
  loading: boolean;
  refresh: () => void;
  tower: () => void;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const tanks = accounts.filter((item) => !item.problem);
  const faults = accounts.filter((item) => item.problem);
  // Paseo caps the entire desktop surface at 440, including its own
  // padding. On a short screen leave room for the anchor and sheet header.
  const { height } = useWindowDimensions();
  const maxHeight = Math.min(408, Math.max(120, height - 152));
  return (
    <View
      style={{
        gap: 10,
        padding: sizes.finger ? 0 : 12,
        width: sizes.finger ? undefined : 344,
        maxWidth: "100%",
        maxHeight,
        minHeight: 0,
        flexShrink: 1,
      }}
    >
      <ScrollView
        testID="quota-list"
        style={{ flexGrow: 0, flexShrink: 1, minHeight: 0 }}
        contentContainerStyle={{ gap: 10, paddingBottom: 2 }}
      >
        {session && <SessionCard usage={session} provider={provider} />}
        {tanks.map((account) => (
          <Account
            key={account.key}
            account={account}
            names={names}
            now={now}
            brief
          />
        ))}
        {!tanks.length && (
          <T lines={3} size={sizes.control} color={ink.soft}>
            {loading
              ? "正在读取额度…"
              : "主机没有上报额度。读取额度需要主机运行 Paseo 0.21 或更新的版本，并登录带额度的提供方。"}
          </T>
        )}
        {faults.map((account) => (
          <View key={account.key} style={{ ...row, gap: 6 }}>
            <Icon name="warn" color={ink.fuel.warning} />
            <T flex lines={2} size={sizes.secondary} color={ink.soft}>
              {account.name +
                " · " +
                hostsLine(account.hosts, names) +
                "：" +
                account.problem}
            </T>
          </View>
        ))}
      </ScrollView>
      <View testID="quota-actions" style={{ ...row, gap: 8, flexShrink: 0 }}>
        <Button fill small label="在塔台查看燃料舱" on={tower} />
        <Tool icon="rotateRight" label="刷新额度" on={refresh} />
        <T tabular size={sizes.secondary} color={ink.soft}>
          {updated(tanks, now)}
        </T>
      </View>
    </View>
  );
}
