import React, { useState, type ReactNode } from "react";
import { Pressable, Text, View, useWindowDimensions } from "react-native";
import { ProviderIcon, ScrollView } from "@getpaseo/plugin/client/ui";
import { ActionRow } from "./action-row";
import { deckPlan } from "./fuel-art";
import { FuelGauge } from "./fuel-gauge";
import { useFuelControls, type FuelDisplay } from "./fuel-scope";
import { Icon, Tool, tooltip } from "./icons";
import {
  accountLabel,
  compact,
  contextLoad,
  crowded,
  filling,
  money,
  paceLine,
  paceOf,
  depleted,
  hasBackupCredits,
  limitingWindow,
  fuelLeft,
  planLabel,
  remaining,
  resetLine,
  primaryWindows,
  nextAccountReset,
  span,
  type Balance,
  type FleetUsage,
  type Load,
  type QuotaAccount,
  type QuotaWindow,
  type Tone,
  type Usage,
  promptTokens,
} from "./usage";
import { exactTime } from "./time";
import {
  Button,
  Segmented,
  keyboardFocus,
  row,
  wrap,
  T,
  useInk,
  useSizes,
} from "./ui";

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

// A row always pairs a reserve with its period and next reset. On demand
// the second line adds the exact local reset time and the usage forecast.
function WindowRow({
  window,
  now,
  hot,
  pinned,
  enter,
  leave,
  pin,
}: {
  window: QuotaWindow;
  now: number;
  hot: boolean;
  pinned: boolean;
  enter?: () => void;
  leave?: () => void;
  pin: () => void;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const [focused, focus] = useState(false);
  const { reset, verdict, alarm } = reading(window, now);
  const left = remaining(window.used);
  const absolute =
    window.resetsAt && exactTime(new Date(window.resetsAt).toISOString());
  const label = [
    window.name,
    window.used === undefined ? "暂无读数" : "剩余 " + left,
    reset,
    verdict,
  ]
    .filter(Boolean)
    .join("，");
  const color = window.tone === "ok" ? ink.paper : ink.fuel[window.tone];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: pinned, expanded: pinned }}
      aria-selected={pinned}
      aria-expanded={pinned}
      onPress={pin}
      onHoverIn={enter}
      onHoverOut={leave}
      onFocus={() => {
        focus(keyboardFocus());
        if (keyboardFocus()) enter?.();
      }}
      onBlur={() => {
        focus(false);
        leave?.();
      }}
      style={({ pressed }) => ({
        minHeight: sizes.hit,
        justifyContent: "center",
        gap: 3,
        paddingVertical: 5,
        paddingHorizontal: 6,
        borderRadius: 9,
        borderWidth: 1,
        borderColor: focused ? ink.trace : "transparent",
        backgroundColor: pressed || hot || pinned ? ink.hover : undefined,
        cursor: "pointer",
      })}
    >
      <View style={{ ...row, gap: 5 }}>
        <T flex bold lines={2} size={sizes.control} color={ink.paper}>
          {window.name}
        </T>
        <T tabular bold size={sizes.title} color={color}>
          剩余 {left}
        </T>
        <Icon name={pinned ? "down" : "right"} color={ink.soft} />
      </View>
      <View style={{ ...row, gap: 8 }}>
        <View
          testID="reserve-track"
          style={{
            flex: 1,
            minWidth: 24,
            height: 6,
            overflow: "hidden",
            borderRadius: 3,
            backgroundColor: ink.cell,
          }}
        >
          <View
            style={{
              width: `${fuelLeft(window.used ?? 100)}%`,
              height: 6,
              borderRadius: 3,
              backgroundColor: ink.fuel[window.tone],
            }}
          />
        </View>
        {!!reset && (
          <View style={{ width: "56%", alignItems: "flex-end" }}>
            <T lines={2} tabular size={sizes.secondary} color={ink.soft}>
              {reset}
            </T>
          </View>
        )}
      </View>
      {pinned && (
        <View style={{ ...row, gap: 4 }}>
          <Icon name="clock" color={ink.soft} />
          <T flex tabular size={sizes.secondary} lines={2} color={ink.soft}>
            {absolute ? absolute + " 重置" : "重置时间未知"}
          </T>
        </View>
      )}
      {alarm && verdict && (
        <T tabular size={sizes.secondary} color={ink.fuel[alarm]} lines={2}>
          {verdict}
        </T>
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

// The popover needs no dial. The tower's single dial follows a selected
// period; its label, colour and fill always describe the same amount.
function BalanceLine({ balance, now }: { balance: Balance; now: number }) {
  const ink = useInk();
  const sizes = useSizes();
  const pool = balance.unit === "credits" && balance.id === "credits";
  const tone =
    balance.tone === "ok"
      ? pool
        ? ink.trace
        : ink.paper
      : ink.fuel[balance.tone];
  return (
    <View
      style={{
        gap: 3,
        backgroundColor: pool ? ink.background : undefined,
        borderRadius: 8,
        paddingHorizontal: 7,
        paddingVertical: pool ? 8 : 4,
      }}
    >
      <View
        style={{
          ...wrap,
          justifyContent: "space-between",
          columnGap: 6,
          rowGap: 1,
        }}
      >
        <View style={{ ...row, gap: 4, flexShrink: 1 }}>
          {pool && <Icon name="credits" color={tone} role="symbol" />}
          <T lines={2} size={sizes.control} color={ink.soft}>
            {balance.label}
          </T>
        </View>
        <T
          tabular
          bold
          lines={2}
          size={pool ? sizes.title + 1 : sizes.control}
          color={tone}
        >
          {pool ? balance.value : balance.text}
        </T>
      </View>
      {balance.resetsAt !== undefined && (
        <T size={sizes.secondary} color={ink.soft}>
          {span(balance.resetsAt - now)}后重置
        </T>
      )}
    </View>
  );
}

function AccountHeading({ account }: { account: QuotaAccount }) {
  const sizes = useSizes();
  const ink = useInk();
  const [expanded, expand] = useState(false);
  const [focused, focus] = useState(false);
  const name = accountLabel(account.name);
  const plan = planLabel(account.plan);
  const details =
    plan.toLowerCase() !== account.plan.toLowerCase() || plan.length > 10;
  const tag = (
    <View
      style={{
        ...row,
        gap: 3,
        minWidth: 0,
        maxWidth: "100%",
        paddingHorizontal: 6,
        paddingVertical: 1,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: focused ? ink.trace : ink.chipEdge,
        backgroundColor: ink.chip,
      }}
    >
      <T size={sizes.secondary} color={ink.paper}>
        {plan}
      </T>
      {details && <Icon name={expanded ? "up" : "down"} color={ink.soft} />}
    </View>
  );
  return (
    <View style={{ gap: 3, minWidth: 0 }}>
      <View style={{ ...row, gap: 6, minWidth: 0 }}>
        <ProviderIcon
          provider={account.provider}
          hostId={account.hosts[0]}
          size={16}
          color={ink.paper}
        />
        <T bold flex lines={2} size={sizes.title} color={ink.paper}>
          {name.provider}
        </T>
        {!!plan &&
          (details ? (
            <Pressable
              ref={tooltip(account.plan)}
              accessibilityRole="button"
              accessibilityLabel={
                (expanded ? "收起" : "查看") + "完整套餐名 " + plan
              }
              accessibilityState={{ expanded }}
              aria-expanded={expanded}
              onFocus={() => focus(keyboardFocus())}
              onBlur={() => focus(false)}
              onPress={() => expand(!expanded)}
              style={{
                minHeight: sizes.hit,
                minWidth: sizes.hit,
                maxWidth: "55%",
                justifyContent: "center",
                alignItems: "flex-end",
                cursor: "pointer",
              }}
            >
              {tag}
            </Pressable>
          ) : (
            <View style={{ maxWidth: "55%" }}>{tag}</View>
          ))}
      </View>
      {expanded && (
        <T selectable lines={0} size={sizes.control} color={ink.paper}>
          {account.plan}
        </T>
      )}
      {!!name.account && (
        <T selectable lines={0} size={sizes.control} color={ink.paper}>
          {name.account}
        </T>
      )}
    </View>
  );
}

function Account({
  account,
  names,
  now,
  width,
  wide = false,
  brief = false,
  byReset = false,
}: {
  account: QuotaAccount;
  names: ReadonlyMap<string, string>;
  now: number;
  width?: number;
  wide?: boolean;
  brief?: boolean;
  byReset?: boolean;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const primary = primaryWindows(account, byReset);
  const other = account.windows.filter((window) => !primary.includes(window));
  const [more, expand] = useState(false);
  const [peeked, peek] = useState<string>();
  const [pinned, pin] = useState<string>();
  const order =
    brief && !more && primary.length ? primary : [...primary, ...other];
  const chosen = order.find(({ id }) => id === (peeked ?? pinned));
  const shown = chosen?.used !== undefined ? chosen : limitingWindow(account);
  const beside = wide && !brief && (width ?? 0) >= (sizes.finger ? 415 : 355);
  const size = beside ? 122 : 110;
  const hosts = account.hosts.map((id) => names.get(id) ?? id).join("、");
  const gauge = !brief && shown && (
    <View style={{ alignItems: "center" }}>
      <FuelGauge
        size={size}
        used={shown.used}
        caption={shown.name}
        tone={shown.tone}
      />
    </View>
  );
  return (
    <Plate
      width={width}
      alarm={shown?.tone === "danger" && !hasBackupCredits(account)}
    >
      <View style={{ gap: 3 }}>
        <AccountHeading account={account} />
        <View style={{ ...row, gap: 5 }}>
          <Icon name="host" color={ink.soft} />
          <T flex size={sizes.secondary} color={ink.soft} lines={2}>
            {hosts}
          </T>
          {account.partial && (
            <T size={sizes.secondary} color={ink.fuel.warning}>
              部分待更新
            </T>
          )}
        </View>
      </View>
      {account.balances
        .filter((b) => b.unit === "credits")
        .map((balance) => (
          <BalanceLine key={balance.id} balance={balance} now={now} />
        ))}
      <View
        style={{
          flexDirection: beside ? "row" : "column",
          alignItems: beside ? "center" : "stretch",
          gap: beside ? 8 : 0,
        }}
      >
        {gauge}
        <View style={{ flex: beside ? 1 : undefined, minWidth: 0, gap: 1 }}>
          {order.map((window) => (
            <WindowRow
              key={window.id}
              window={window}
              now={now}
              hot={chosen === window}
              pinned={pinned === window.id}
              enter={brief ? undefined : () => peek(window.id)}
              leave={brief ? undefined : () => peek(undefined)}
              pin={() => pin(pinned === window.id ? undefined : window.id)}
            />
          ))}
          {account.balances
            .filter((b) => b.unit !== "credits")
            .map((balance) => (
              <BalanceLine key={balance.id} balance={balance} now={now} />
            ))}
          {brief && !!primary.length && !!other.length && (
            <Tool
              icon={more ? "down" : "right"}
              label={more ? "收起其他周期" : "显示其他周期"}
              caption={more ? "收起" : "其他周期 · " + other.length}
              expanded={more}
              on={() => expand(!more)}
            />
          )}
        </View>
      </View>
    </Plate>
  );
}

type FocusPlan = { key: string };
type Sort = "current" | "left" | "reset";

function usePlans(accounts: QuotaAccount[], focus?: FocusPlan) {
  // Each jump from a lead selects its own plan. Ordinary deck visits and the
  // sidebar always start with usable reserves, even after viewing an error.
  const [choice, order] = useState<{ sort: Sort; focus?: FocusPlan }>();
  const target = focus && accounts.find((account) => account.key === focus.key);
  const mode = choice && choice.focus === focus ? choice.sort : "current";
  const chosen = mode === "current" && target;
  const tanks = accounts.filter(
    (account) => account === chosen || (!account.problem && !depleted(account)),
  );
  const rest = accounts.filter(
    (account) => account !== chosen && (account.problem || depleted(account)),
  );
  const sort = mode === "current" && !target ? "left" : mode;
  if (sort === "reset")
    tanks.sort((a, b) => nextAccountReset(a) - nextAccountReset(b));
  if (sort === "current")
    tanks.sort((a, b) => Number(b === target) - Number(a === target));
  const control = (tanks.length > 1 || (!!target && accounts.length > 1)) && (
    <Segmented
      label="燃料排序"
      mode="buttons"
      value={sort}
      change={(next) => order({ sort: next, focus })}
      options={[
        ...(target
          ? [
              {
                value: "current" as const,
                label: "提醒优先",
              },
            ]
          : []),
        { value: "left", label: "剩余最多" },
        { value: "reset", label: "最早重置" },
      ]}
    />
  );
  return { tanks, rest, control, byReset: sort === "reset" };
}

function Problem({
  account,
  names,
}: {
  account: QuotaAccount;
  names: ReadonlyMap<string, string>;
}) {
  const ink = useInk();
  const sizes = useSizes();
  return (
    <View style={{ ...row, gap: 8, padding: 8 }}>
      <Icon name="warn" color={ink.fuel.warning} />
      <View style={{ flex: 1, gap: 2 }}>
        <T bold lines={2} size={sizes.control} color={ink.paper}>
          {[
            account.name,
            planLabel(account.plan),
            hostsLine(account.hosts, names),
          ]
            .filter(Boolean)
            .join(" · ")}
        </T>
        <T lines={3} size={sizes.secondary} color={ink.soft}>
          {account.problem}
        </T>
      </View>
    </View>
  );
}

function Unavailable({
  accounts,
  names,
  now,
  only,
}: {
  accounts: QuotaAccount[];
  names: ReadonlyMap<string, string>;
  now: number;
  only: boolean;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const [show, toggle] = useState(false);
  if (!accounts.length) return null;
  const label = "已用尽或不可用 · " + accounts.length;
  return (
    <View style={{ gap: 6 }}>
      {only ? (
        <T bold color={ink.soft} size={sizes.control}>
          {label}
        </T>
      ) : (
        <Tool
          icon={show ? "down" : "right"}
          label={label}
          caption={label}
          expanded={show}
          on={() => toggle(!show)}
        />
      )}
      {(only || show) &&
        accounts.map((account) => {
          if (!account.problem)
            return (
              <Account
                brief
                key={account.key}
                account={account}
                names={names}
                now={now}
              />
            );
          return <Problem key={account.key} account={account} names={names} />;
        })}
    </View>
  );
}

const barWidth = 8;
const barPitch = 11;
const bayHeight = 58;

function loadTone(load: number): Tone {
  return load >= crowded ? "danger" : load >= filling ? "warning" : "ok";
}

function loadLine({ load, used, max }: Load) {
  return (
    remaining(load * 100) +
    " · " +
    compact(Math.max(0, max - used)) +
    " / " +
    compact(max)
  );
}

// Put the least free context first. The lines mark 40% and 20% left.
// On touch, the detail rows replace narrow bars as session targets.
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
  const [list, expand] = useState(false);
  const [limit, more] = useState(10);
  // Leave room for both threshold labels and the number of hidden bars.
  const { fontScale } = useWindowDimensions();
  const capacity = Math.floor((width - 26) / barPitch);
  const moreWidth =
    (1 + String(loads.length).length) *
    sizes.secondary *
    0.75 *
    Math.max(1, fontScale);
  const room =
    loads.length <= capacity
      ? capacity
      : Math.max(1, Math.floor((width - 26 - moreWidth) / barPitch));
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
          上下文剩余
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
              : loads.length + " 个会话"}
        </T>
        {!!loads.length && (
          <Tool
            icon={list ? "down" : "right"}
            caption={list ? "收起明细" : "明细"}
            expanded={list}
            label={
              list
                ? "收起上下文明细"
                : "上下文明细 · " + loads.length + " 个会话"
            }
            on={() => expand(!list)}
          />
        )}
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
                  bottom: (1 - level) * bayHeight,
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
                  {remaining(level * 100)}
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
                  " · 上下文剩余 " +
                  remaining(item.load * 100);
                const lit = hot === item.key;
                const bar = (
                  <View
                    style={{
                      width: barWidth,
                      height: (fuelLeft(item.load * 100) / 100) * bayHeight,
                      borderRadius: 2.5,
                      borderWidth: focused === item.key ? 1 : 0,
                      borderColor: ink.paper,
                      backgroundColor: ink.fuel[loadTone(item.load)],
                      opacity: lit ? 1 : hot ? 0.45 : 0.82,
                    }}
                  />
                );
                if (sizes.finger || list)
                  return <React.Fragment key={item.key}>{bar}</React.Fragment>;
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
                    {bar}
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
          {list ? (
            <>
              {loads.slice(0, limit).map((item) => (
                <Pressable
                  key={item.key}
                  accessibilityRole="button"
                  accessibilityLabel={
                    "打开会话 " + item.name + " · 上下文剩余 " + loadLine(item)
                  }
                  onPress={() => open(item.key)}
                  onFocus={() => keyboardFocus() && focus(item.key)}
                  onBlur={() => focus(undefined)}
                  onHoverIn={() => heat(item.key)}
                  onHoverOut={() => heat(undefined)}
                  style={({ pressed }) => ({
                    ...row,
                    minHeight: Math.max(44, sizes.hit),
                    gap: 8,
                    paddingHorizontal: 6,
                    paddingVertical: 4,
                    borderRadius: 8,
                    cursor: "pointer",
                    borderWidth: 1,
                    borderColor:
                      focused === item.key ? ink.trace : "transparent",
                    backgroundColor:
                      pressed || hot === item.key ? ink.hover : ink.background,
                  })}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <T bold lines={2} size={sizes.control} color={ink.paper}>
                      {item.name}
                    </T>
                    <T
                      tabular
                      size={sizes.secondary}
                      color={
                        loadTone(item.load) === "ok"
                          ? ink.soft
                          : ink.fuel[loadTone(item.load)]
                      }
                    >
                      {loadLine(item)}
                    </T>
                  </View>
                  <Icon name="open" color={ink.soft} />
                </Pressable>
              ))}
              {loads.length > limit && (
                <Button
                  small
                  label={"更多会话 · 还有 " + (loads.length - limit) + " 个"}
                  on={() => more(limit + 10)}
                />
              )}
            </>
          ) : (
            <View style={{ ...wrap, gap: 8 }}>
              <T flex lines={2} size={sizes.control} color={ink.paper}>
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
          )}
        </>
      ) : (
        <T lines={2} size={sizes.control} color={ink.soft}>
          暂无上下文读数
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
  const [details, toggle] = useState(false);
  const fresh = Math.max(0, fleet.prompt - fleet.cached);
  const parts = [
    { name: "缓存命中", value: fleet.cached, color: ink.tokens.cached },
    { name: "新输入", value: fresh, color: ink.tokens.fresh },
    { name: "输出", value: fleet.output, color: ink.tokens.output },
  ];
  const total = fleet.prompt + fleet.output;
  return (
    <View style={{ gap: 8 }}>
      <ActionRow
        label={(details ? "收起" : "展开") + "最近一轮 token"}
        on={() => toggle(!details)}
        expanded={details}
      >
        <T bold size={sizes.title} color={ink.paper}>
          最近一轮 token
        </T>
        <T flex tabular lines={2} size={sizes.secondary} color={ink.soft}>
          {fleet.metered ? fleet.metered + " 个会话" : ""}
        </T>
        <Icon name={details ? "down" : "right"} color={ink.trace} />
      </ActionRow>
      {details &&
        (fleet.metered ? (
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
              {fleet.hit !== undefined && (
                <T flex tabular lines={2} size={sizes.control} color={ink.soft}>
                  缓存命中率 {Math.round(fleet.hit * 100)}%
                </T>
              )}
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
            <View
              style={{ ...row, flexWrap: "wrap", columnGap: 12, rowGap: 2 }}
            >
              {parts.map((part) => (
                <Part key={part.name} {...part} />
              ))}
            </View>
            {!!fleet.priced && (
              <T tabular lines={2} size={sizes.secondary} color={ink.soft}>
                费用估算 {money(fleet.cost)} · 仅含 {fleet.priced}{" "}
                个上报费用的会话
              </T>
            )}
          </>
        ) : (
          <T lines={2} size={sizes.control} color={ink.soft}>
            暂无 token 读数
          </T>
        ))}
    </View>
  );
}

export type Deck = {
  display: FuelDisplay;
  focus?: FocusPlan;
  accounts: QuotaAccount[];
  fleet: FleetUsage;
  names: ReadonlyMap<string, string>;
  now: number;
  // A sheet already carries the deck's name.
  titled: boolean;
  emptyText: string;
  refresh: () => void;
  open: (key: string) => void;
};

function updated(accounts: QuotaAccount[], now: number) {
  const latest = Math.max(0, ...accounts.map((item) => item.fetchedAt ?? 0));
  if (!latest) return "";
  return now - latest < 60_000 ? "刚刚更新" : span(now - latest) + "前更新";
}

export function FuelDeck({
  display,
  focus,
  accounts,
  fleet,
  names,
  now,
  titled,
  emptyText,
  refresh,
  open,
}: Deck) {
  const ink = useInk();
  const sizes = useSizes();
  const [width, measure] = useState(0);
  const { tanks, rest, control, byReset } = usePlans(accounts, focus);
  const scope = useFuelControls(display, names);
  const plan = deckPlan(width, tanks.length);
  const cluster = !!tanks.length && (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
      {tanks.map((account) =>
        account.problem ? (
          <Plate key={account.key} width={plan.module}>
            <Problem account={account} names={names} />
          </Plate>
        ) : (
          <Account
            key={account.key}
            account={account}
            names={names}
            now={now}
            width={plan.module}
            wide={plan.wide}
            byReset={byReset}
          />
        ),
      )}
    </View>
  );
  const inactive = (
    <Unavailable accounts={rest} names={names} now={now} only={!tanks.length} />
  );
  const split = plan.beside || width < 560;
  const telemetry = (
    <View
      style={{
        flex: plan.beside ? 1 : undefined,
        minWidth: 0,
        flexDirection: split ? "column" : "row",
        alignItems: split ? "stretch" : "flex-start",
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
      role="region"
      aria-label="燃料舱"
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
          {["剩余燃料", updated(tanks, now)].filter(Boolean).join(" · ")}
        </T>
        {width >= 600 && control}
        {width >= 600 && scope.button}
        <Tool icon="rotateRight" label="刷新燃料" on={refresh} />
      </View>
      {/* Mount the controls in their final row after the first measurement.
          Moving a focused button between rows can drop a tap or key press. */}
      {width > 0 && width < 600 && (
        <View style={{ ...wrap, justifyContent: "space-between" }}>
          {control}
          {scope.button}
        </View>
      )}
      {scope.summary}
      {scope.panel}
      {!accounts.length && (
        <Plate>
          <T lines={3} size={sizes.control} color={ink.soft}>
            {emptyText}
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
            {inactive}
            {telemetry}
          </>
        ))}
      {plan.beside && inactive}
    </View>
  );
}

// The session’s free context and the token mix of its latest turn.
function SessionCard({ usage, provider }: { usage: Usage; provider: string }) {
  const ink = useInk();
  const sizes = useSizes();
  const load = contextLoad(usage);
  const tone = load === undefined ? "ok" : loadTone(load);
  const prompt = promptTokens(usage, provider);
  const cached = Math.min(prompt, usage.cached ?? 0);
  const metered = usage.input !== undefined || usage.output !== undefined;
  if (!metered && load === undefined) return null;
  return (
    <Plate alarm={tone === "danger"}>
      <View style={{ ...row, gap: 8 }}>
        <T flex bold size={sizes.title} color={ink.paper}>
          本会话上下文剩余
        </T>
        <T
          tabular
          bold
          size={sizes.title}
          color={tone === "ok" ? ink.paper : ink.fuel[tone]}
        >
          {load === undefined ? "—" : remaining(load * 100)}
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
                  width: `${fuelLeft(load * 100)}%`,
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
                  left: `${fuelLeft(level * 100)}%`,
                  top: 0,
                  bottom: 0,
                  width: 1,
                  backgroundColor: ink.fuel[loadTone(level)],
                }}
              />
            ))}
          </View>
          <T tabular size={sizes.secondary} color={ink.soft} lines={2}>
            {compact(Math.max(0, usage.contextMax! - usage.contextUsed!)) +
              " / " +
              compact(usage.contextMax!)}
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

// The composer shows this session's usage and accounts. The sidebar opens
// the same panel for all the selected hosts and providers.
export function FuelBrief({
  accounts,
  display,
  names,
  now,
  session,
  provider = "",
  emptyText,
  refresh,
  tower,
}: {
  accounts: QuotaAccount[];
  display?: FuelDisplay;
  names: ReadonlyMap<string, string>;
  now: number;
  session?: Usage;
  provider?: string;
  emptyText: string;
  refresh: () => void;
  tower: () => void;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const { tanks, rest, control, byReset } = usePlans(accounts);
  const list = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scope = useFuelControls(display, names, () =>
    list.current?.scrollTo({ y: 0, animated: false }),
  );
  // Paseo caps the entire desktop surface at 440, including its own
  // padding. On a short screen leave room for the anchor and sheet header.
  const { height, width, fontScale } = useWindowDimensions();
  const [room, measure] = useState(0);
  // A popover can be much narrower than the current window. Keep both
  // sort labels readable and give the tower link priority over its timestamp.
  const compactBar = room > 0 && room < 12 * sizes.control * fontScale + 80;
  const stackControls = compactBar && !!(control || scope.summary);
  const maxHeight = Math.min(408, Math.max(120, height - 152));
  return (
    <View
      style={{
        gap: 10,
        padding: sizes.finger ? 8 : 12,
        width: sizes.finger ? Math.min(width - 16, 390) : 344,
        maxWidth: "100%",
        maxHeight,
        minHeight: 0,
        flexShrink: 1,
      }}
    >
      <ScrollView
        ref={list}
        testID="quota-list"
        style={{ flexGrow: 0, flexShrink: 1, minHeight: 0 }}
        contentContainerStyle={{ gap: 10, paddingBottom: 2 }}
      >
        {session && <SessionCard usage={session} provider={provider} />}
        {!display && accounts.length > 0 && (
          <T bold size={sizes.control} color={ink.soft}>
            {accounts.every((account) => account.reportId)
              ? "本会话燃料"
              : "提供方余量（仅供参考）"}
          </T>
        )}
        {display ? (
          <View style={stackControls ? { gap: 6 } : row}>
            <View style={stackControls ? undefined : { flex: 1, minWidth: 0 }}>
              {control || scope.summary}
            </View>
            {scope.button}
          </View>
        ) : (
          control
        )}
        {!!control && scope.summary}
        {scope.panel}
        {tanks.map((account) => (
          <Account
            key={account.key}
            account={account}
            names={names}
            now={now}
            brief
            byReset={byReset}
          />
        ))}
        {!accounts.length && (
          <T lines={3} size={sizes.control} color={ink.soft}>
            {emptyText}
          </T>
        )}
        <Unavailable
          accounts={rest}
          names={names}
          now={now}
          only={!tanks.length}
        />
      </ScrollView>
      <View
        testID="quota-actions"
        onLayout={(event) => measure(event.nativeEvent.layout.width)}
        style={{ ...row, gap: 8, flexShrink: 0 }}
      >
        <Button fill small label="在塔台查看燃料舱" on={tower} />
        <Tool icon="rotateRight" label="刷新燃料" on={refresh} />
        {!compactBar && (
          <T tabular size={sizes.secondary} color={ink.soft}>
            {updated(tanks, now)}
          </T>
        )}
      </View>
    </View>
  );
}
