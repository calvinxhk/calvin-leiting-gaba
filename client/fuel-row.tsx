import React, { useEffect, useMemo, useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import type {
  PluginComposerPillItemProps,
  PluginComposerPillPopoverProps,
  PluginHostProps,
  PluginPopoverProps,
  PluginSidebarItemProps,
} from "@getpaseo/plugin/client";
import { useAgent } from "@getpaseo/plugin/client";
import { ComposerPill, SidebarRow } from "@getpaseo/plugin/client/ui";
import { panelPalette } from "./contrast";
import { useData, useQuota, useUsage } from "./data";
import { sizesFor } from "./design";
import { FuelBrief } from "./fuel";
import { Icon } from "./icons";
import { MiniGauge } from "./fuel-gauge";
import {
  compact,
  contextLoad,
  quotaAccounts,
  creditPool,
  balanceHeadline,
  shortProvider,
  depleted,
  fuelLeft,
  headline,
  remaining,
  toneOf,
  type Tone,
} from "./usage";
import { Colors, Metrics, row, T, useInk, useSizes } from "./ui";

// Paseo draws these rows, pills and popovers on its own surfaces, so they
// take the host's colours and not the station's night or day paper.
function Frame({
  host,
  children,
}: {
  host: PluginHostProps;
  children: ReactNode;
}) {
  const palette = useMemo(
    () => panelPalette(host.theme.colors),
    [host.theme.colors],
  );
  return (
    <Colors.Provider value={palette}>
      <Metrics.Provider value={sizesFor(host.layout)}>
        {children}
      </Metrics.Provider>
    </Colors.Provider>
  );
}

// Countdowns are spelled to the minute.
function useNow(snapshot: object) {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return useMemo(() => Date.now(), [now, snapshot]);
}

function Brief({
  scope,
  agentId,
  provider,
  close,
  openScreen,
}: {
  // One host's plans, or every host's when empty.
  scope: string;
  agentId?: string;
  provider?: string;
  close: () => void;
  openScreen: PluginPopoverProps["openScreen"];
}) {
  const quota = useQuota();
  const usage = useUsage();
  const { hosts } = useData();
  const now = useNow(quota.hosts);
  const names = useMemo(
    () => new Map(hosts.map((item) => [item.serverId, item.label])),
    [hosts],
  );
  const accounts = useMemo(
    () => quotaAccounts(quota.hosts, scope, now),
    [quota.hosts, scope, now],
  );
  return (
    <FuelBrief
      accounts={accounts}
      names={names}
      now={now}
      session={agentId ? usage.get(scope)?.get(agentId) : undefined}
      provider={provider}
      loading={!quota.hosts.size}
      refresh={quota.refresh}
      tower={() => {
        // A second visit can target the same mounted tower.
        openScreen({ screenId: "space", params: { fuel: String(Date.now()) } });
        close();
      }}
    />
  );
}

function QuotaPopover(props: PluginPopoverProps) {
  return (
    <Frame host={props}>
      <Brief scope="" close={props.close} openScreen={props.openScreen} />
    </Frame>
  );
}

function Figure({
  name,
  value,
  extra,
  tone,
  open,
}: {
  open: () => void;
  name: string;
  value: string;
  extra?: string;
  tone: Tone;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const stack = sizes.finger && !!extra;
  const label =
    [name, value].filter(Boolean).join(" ") + (extra ? " · " + extra : "");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={open}
      style={{
        maxWidth: stack ? 186 : "70%",
        minHeight: sizes.hit,
        cursor: "pointer",
        justifyContent: "center",
        alignItems: "flex-end",
        marginRight: 6,
      }}
    >
      <View style={{ ...row, maxWidth: "100%", gap: 5 }}>
        {!!name && (
          <T size={sizes.secondary} color={ink.soft}>
            {name}
          </T>
        )}
        <T
          lines={stack ? 1 : 2}
          tabular
          bold
          size={sizes.control}
          color={tone === "ok" ? ink.paper : ink.fuel[tone]}
        >
          {value}
          {extra && !stack && (
            <T bold tabular size={sizes.control} color={ink.trace}>
              {" "}
              · {extra}
            </T>
          )}
        </T>
      </View>
      {stack && (
        <View style={{ ...row, gap: 4 }}>
          <Icon name="credits" color={ink.trace} />
          <T bold tabular size={sizes.control} color={ink.trace}>
            {extra}
          </T>
        </View>
      )}
    </Pressable>
  );
}

function PoolIcon() {
  return <Icon name="credits" color={useInk().trace} role="symbol" />;
}

// Offer the plan with the largest usable reserve. Even if every login has
// expired, keep a way to inspect the failure and refresh the report.
export function FuelRow(props: PluginSidebarItemProps) {
  const quota = useQuota();
  const now = useNow(quota.hosts);
  const accounts = useMemo(
    () => quotaAccounts(quota.hosts, "", now),
    [quota.hosts, now],
  );
  const first = headline(accounts);
  const used = first?.window.used;
  const available = balanceHeadline(accounts);
  const balance = available?.balance;
  const credits = first && creditPool(first.account);
  const tone = first?.window.tone ?? balance?.tone ?? "warning";
  const open = () => props.openPopover(QuotaPopover);
  const Gauge = useMemo(
    () =>
      function Gauge({ size }: { size?: number }) {
        if (used === undefined && balance) return <PoolIcon />;
        return (
          <MiniGauge
            size={Math.max(18, (size ?? 16) + 3)}
            amount={used === undefined ? undefined : fuelLeft(used)}
            tone={tone}
          />
        );
      },
    [used, tone, balance],
  );
  if (!accounts.length) return null;
  return (
    <Frame host={props}>
      <SidebarRow
        icon={Gauge}
        label="燃料"
        onPress={open}
        trailing={
          <Figure
            open={open}
            name={
              first
                ? shortProvider(first.account) + " " + first.window.name
                : available
                  ? shortProvider(available.account)
                  : ""
            }
            extra={credits?.value}
            value={
              first
                ? "剩余 " + remaining(used)
                : (balance?.text ??
                  (accounts.every((a) => a.problem)
                    ? "暂不可用"
                    : accounts.every((a) => a.problem || depleted(a))
                      ? "已用尽"
                      : "部分待更新"))
            }
            tone={tone}
          />
        }
      />
    </Frame>
  );
}

function SessionPopover(props: PluginComposerPillPopoverProps) {
  // Providers count cache reads differently, so the turn is read by its own.
  const provider = useAgent(props.agentId, (agent) => agent.provider);
  return (
    <Frame host={props}>
      <Brief
        scope={props.host.id}
        agentId={props.agentId}
        provider={provider ?? ""}
        close={props.close}
        openScreen={props.openScreen}
      />
    </Frame>
  );
}

// The pill shows how much context the current session still has.
// A quota hint only describes this session's provider on this host.
export function FuelPill(props: PluginComposerPillItemProps) {
  const provider = useAgent(props.agentId, (agent) => agent.provider);
  const reading = useUsage().get(props.host.id)?.get(props.agentId);
  const quota = useQuota();
  const now = useNow(quota.hosts);
  const accounts = useMemo(
    () =>
      quotaAccounts(quota.hosts, props.host.id, now).filter(
        (account) => account.provider.toLowerCase() === provider?.toLowerCase(),
      ),
    [quota.hosts, props.host.id, provider, now],
  );
  const load = contextLoad(reading);
  const first = headline(accounts);
  const used = load === undefined ? first?.window.used : load * 100;
  const shown = used === undefined ? undefined : fuelLeft(used);
  const tone = load === undefined ? (first?.window.tone ?? "ok") : toneOf(used);
  const credit = first
    ? creditPool(first.account)
    : balanceHeadline(accounts)?.balance;
  const Gauge = useMemo(
    () =>
      function Gauge({ size }: { size?: number }) {
        if (shown === undefined) return <PoolIcon />;
        return (
          <MiniGauge
            size={Math.max(16, (size ?? 14) + 2)}
            amount={shown}
            tone={tone}
          />
        );
      },
    [shown, tone],
  );
  if (shown === undefined && !credit) return null;
  const quotaLine =
    first && first.window.used !== undefined
      ? shortProvider(first.account) +
        " " +
        first.window.name +
        " 剩余 " +
        remaining(first.window.used)
      : "";
  return (
    <Frame host={props}>
      <ComposerPill
        icon={Gauge}
        label={
          load === undefined
            ? first
              ? first.window.name + " 燃料剩余 " + remaining(first.window.used)
              : "燃料 " + credit?.value
            : "上下文剩余 " + remaining(used)
        }
        title={[
          load === undefined
            ? ""
            : "上下文剩余 " +
              remaining(used) +
              " · " +
              compact(
                Math.max(0, reading!.contextMax! - reading!.contextUsed!),
              ) +
              " / " +
              compact(reading!.contextMax!),
          quotaLine,
          credit && credit.label + " " + credit.value,
        ]
          .filter(Boolean)
          .join("，")}
        onPress={() => props.openPopover(SessionPopover)}
      />
    </Frame>
  );
}
