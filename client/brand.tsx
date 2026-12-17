import React, { useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { ActionRow } from "./action-row";
import { overviewName, towerName } from "./design";
import type { stageCounts } from "./model";
import { bannerSky, OrbitMark, Panorama, Wordmark } from "./orbit";
import { Icon } from "./icons";
import { MiniGauge } from "./fuel-gauge";
import {
  balanceHeadline,
  creditPool,
  fuelLeft,
  headline as fuelHeadline,
  remaining,
  resetLine,
  shortProvider,
  span,
  type QuotaAccount,
} from "./usage";
import { nextReset } from "./foresight";
import { StageReadout } from "./stage-readout";
import { descriptions, focuses, stageLabels } from "./stages";
import { row, wrap, T, useColors, useInk, useSizes } from "./ui";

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

// One plan, one period. The clock must describe the same reading as the
// gauge, even when another plan on another host resets earlier.
function FuelLink({
  accounts,
  now,
  on,
}: {
  accounts: QuotaAccount[];
  now: number;
  on: () => void;
}) {
  const sizes = useSizes();
  const ink = useInk();
  const top = fuelHeadline(accounts);
  const pool = top ? undefined : balanceHeadline(accounts);
  const account = top?.account ?? pool?.account;
  const credits = top && creditPool(top.account);
  const tone = top?.window.tone ?? pool?.balance.tone ?? "ok";
  const reset = pool
    ? pool.balance.resetsAt
    : !top
      ? nextReset(accounts, now)
      : undefined;
  const clock = top
    ? resetLine(top.window, now)
    : reset
      ? span(reset - now) + "后重置"
      : "";
  const amount = top ? remaining(top.window.used) : pool?.balance.value;
  const name = ["燃料", account && shortProvider(account), top?.window.name]
    .filter(Boolean)
    .join(" · ");
  return (
    <ActionRow label="查看燃料" on={on} selected>
      {top ? (
        <MiniGauge amount={fuelLeft(top.window.used!)} size={26} tone={tone} />
      ) : (
        <Icon
          name={pool ? "credits" : "gauge"}
          color={ink.trace}
          role="symbol"
        />
      )}
      <View style={{ flex: 1, minWidth: 0, paddingVertical: 3, gap: 3 }}>
        <View style={{ ...row, justifyContent: "space-between" }}>
          <T flex bold lines={2} size={sizes.control} color={ink.paper}>
            {name}
          </T>
          {amount && (
            <T
              bold
              tabular
              lines={2}
              size={sizes.title}
              color={tone === "ok" ? ink.trace : ink.fuel[tone]}
            >
              剩余 {amount}
            </T>
          )}
        </View>
        {(!!clock || !!credits) && (
          <View style={{ ...wrap, justifyContent: "space-between", rowGap: 2 }}>
            {!!clock && (
              <T muted size={sizes.secondary} lines={2}>
                {clock}
              </T>
            )}
            {credits && (
              <View style={{ ...row, gap: 3 }}>
                <Icon name="credits" color={ink.trace} />
                <T bold tabular size={sizes.control} color={ink.trace}>
                  {credits.value}
                </T>
              </View>
            )}
          </View>
        )}
      </View>
      <Icon name="down" color={ink.trace} />
    </ActionRow>
  );
}

// The tower's banner: what lies ahead, and the whole fleet by stage. The
// sidebar may be narrowed to one host; these numbers always cover every
// online host.
export function Hero({
  headline,
  openLeads,
  openFuel,
  accounts,
  now,
  color,
  online,
  narrow,
  fleet,
}: {
  headline: string;
  openLeads: () => void;
  openFuel: () => void;
  accounts: QuotaAccount[];
  now: number;
  color: string;
  online: string;
  narrow: boolean;
  fleet: ReturnType<typeof stageCounts>;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const { fontScale } = useWindowDimensions();
  const [width, measure] = useState(0);
  const large = fontScale > 1.2;
  const slim = narrow || width < 450 * fontScale;
  const pair = width > 0 && width < 253 * fontScale;
  const stacked = width < 755 * Math.max(1, fontScale);
  const link = <FuelLink accounts={accounts} now={now} on={openFuel} />;
  return (
    <View
      onLayout={(event) => measure(event.nativeEvent.layout.width)}
      style={{
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 16,
        overflow: "hidden",
        backgroundColor: colors.surface1,
      }}
    >
      <View
        style={{
          backgroundColor: colors.dark ? bannerSky.dark : bannerSky.light,
          paddingLeft: slim ? 14 : 22,
          paddingRight: slim ? 14 : 22,
          paddingVertical: slim ? 10 : 14,
          minHeight: slim ? 92 : 112,
          flexDirection: "row",
          alignItems: "center",
          gap: slim ? 12 : 32,
        }}
      >
        {!pair && <Panorama />}
        <View
          style={{
            gap: slim ? 2 : 6,
            maxWidth: pair ? "100%" : stacked ? "68%" : "40%",
          }}
        >
          <View style={{ ...wrap, columnGap: 10, rowGap: 1 }}>
            {!slim && <OrbitMark size={28} />}
            <Wordmark
              small={slim || width < 560 || large}
              name={towerName}
              abbreviated={pair || (slim && large)}
              tag="TOWER"
            />
            <T tabular muted size={sizes.control}>
              {online}
            </T>
          </View>
          <View style={{ marginLeft: -6, alignItems: "flex-start" }}>
            <ActionRow label={"查看先机 · " + headline} on={openLeads}>
              <T bold size={slim ? sizes.title : 18} color={color} lines={2}>
                {headline}
              </T>
              <Icon name="down" color={color} />
            </ActionRow>
          </View>
        </View>
        {!stacked && (
          <View style={{ width: "39%", maxWidth: 350 }}>{link}</View>
        )}
      </View>
      {stacked && <View style={{ padding: 6 }}>{link}</View>}
      <View
        role="group"
        aria-label="全部主机读数"
        style={{
          ...row,
          flexWrap: "wrap",
          gap: 0,
          borderTopWidth: 1,
          borderTopColor: colors.border,
        }}
      >
        {focuses.map((stage) => (
          <View
            key={stage}
            accessible
            accessibilityLabel={
              stageLabels[stage] +
              " " +
              fleet[stage] +
              " · " +
              descriptions[stage]
            }
            style={{
              minWidth: 0,
              flexBasis: pair ? "50%" : "25%",
              alignItems: "center",
              justifyContent: "center",
              paddingTop: 6,
              paddingBottom: 9,
            }}
          >
            <StageReadout
              stage={stage}
              selected={false}
              count={fleet[stage]}
              total={fleet.all}
              compact={slim}
              tight={slim}
            />
          </View>
        ))}
      </View>
    </View>
  );
}
