import React, { useEffect, useMemo, useState, type ReactNode } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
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
import { emptyReading, useFuelDisplay } from "./fuel-scope";
import { Icon, tooltip } from "./icons";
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
    () => panelPalette(host.theme.colors, host.theme.appearance),
    [host.theme.colors, host.theme.appearance],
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
  hostId,
  agentId,
  provider,
  close,
  openScreen,
}: {
  // The composer follows its session. The sidebar follows the saved scope.
  scope: string;
  hostId?: string;
  agentId?: string;
  provider?: string;
  close: () => void;
  openScreen: PluginPopoverProps["openScreen"];
}) {
  const usage = useUsage();
  const session = agentId ? usage.get(scope)?.get(agentId) : undefined;
  const quota = useQuota(
    agentId
      ? { hostId: scope, agentId, provider, scopeKey: session?.scopeKey }
      : undefined,
  );
  const display = useFuelDisplay(quota.hosts, hostId);
  const reports = scope ? quota.hosts : display.reports;
  const { hosts } = useData();
  const now = useNow(quota.hosts);
  const names = useMemo(
    () => new Map(hosts.map((item) => [item.serverId, item.label])),
    [hosts],
  );
  const accounts = useMemo(
    () => quotaAccounts(reports, scope, now),
    [reports, scope, now],
  );
  return (
    <FuelBrief
      accounts={accounts}
      display={scope ? undefined : display}
      names={names}
      now={now}
      session={session}
      provider={provider}
      emptyText={accounts.length ? "" : emptyReading(display, hosts, scope)}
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
      <Brief
        scope=""
        hostId={props.host.id}
        close={props.close}
        openScreen={props.openScreen}
      />
    </Frame>
  );
}

function Figure({
  name,
  fullName,
  period,
  value,
  extra,
  tone,
  open,
  width,
}: {
  width: number;
  open: () => void;
  name: string;
  fullName?: string;
  period?: string;
  value: string;
  extra?: string;
  tone: Tone;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const { fontScale } = useWindowDimensions();
  // Paseo wraps trailing content in its own auto-sized press target. A
  // percentage of that target shrinks the figure a second time. Reserve
  // the icon and 燃料 label from the measured width of the entire row.
  const room = Math.max(80, (width || 260) - (sizes.finger ? 94 : 86));
  // Drop secondary detail before shortening the provider or the reserve.
  // The accessible name and hover title always contain the full reading.
  const units = room / (sizes.secondary * fontScale);
  const shownPeriod =
    units < 10 ? "" : units < 12 ? period?.replace(" 小时", "h") : period;
  const shownValue = units < 13 ? value.split(" / ")[0] : value;
  const label =
    [fullName ?? name, period, value].filter(Boolean).join(" ") +
    (extra ? " · " + extra : "");
  return (
    <Pressable
      ref={tooltip(label)}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={open}
      style={{
        maxWidth: room,
        minHeight: sizes.hit,
        cursor: "pointer",
        justifyContent: "center",
        alignItems: "flex-end",
        marginRight: 6,
      }}
    >
      <View
        style={{
          ...row,
          flexWrap: "wrap",
          maxWidth: room,
          justifyContent: "flex-end",
          columnGap: 6,
          rowGap: 0,
        }}
      >
        <View style={{ ...row, maxWidth: room, gap: 5 }}>
          {!!name && (
            <T size={sizes.secondary} color={ink.soft}>
              {[name, shownPeriod].filter(Boolean).join(" ")}
            </T>
          )}
          <View style={{ flexShrink: 0, maxWidth: room }}>
            <T
              tabular
              bold
              size={sizes.control}
              color={tone === "ok" ? ink.paper : ink.fuel[tone]}
            >
              {shownValue}
            </T>
          </View>
        </View>
        {!!extra && (
          <View style={{ ...row, maxWidth: room, gap: 4 }}>
            <Icon name="credits" color={ink.trace} />
            <T bold tabular size={sizes.control} color={ink.trace}>
              {extra}
            </T>
          </View>
        )}
      </View>
    </Pressable>
  );
}

function PoolIcon() {
  return <Icon name="credits" color={useInk().trace} role="symbol" />;
}

// Offer the plan with the largest usable reserve. Even if every login has
// expired, keep a way to inspect the failure and refresh the report.
export function FuelRow(props: PluginSidebarItemProps) {
  const [width, measure] = useState(0);
  const quota = useQuota();
  const display = useFuelDisplay(quota.hosts);
  const now = useNow(quota.hosts);
  const accounts = useMemo(
    () => quotaAccounts(display.reports, "", now),
    [display.reports, now],
  );
  const first = headline(accounts);
  const used = first?.window.used;
  const available = balanceHeadline(accounts);
  const balance = available?.balance;
  const account = first?.account ?? available?.account;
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
  // Keep the picker reachable even if the only selected host goes offline.
  if (
    !accounts.length &&
    !display.filtered &&
    (display.prefs.status === "ready" || display.prefs.status === "loading")
  )
    return null;
  return (
    <Frame host={props}>
      <View onLayout={(event) => measure(event.nativeEvent.layout.width)}>
        <SidebarRow
          icon={Gauge}
          label="燃料"
          onPress={open}
          trailing={
            <Figure
              width={width}
              open={open}
              period={first?.window.name}
              name={account ? shortProvider(account) : ""}
              fullName={account?.reportId ? account.name : undefined}
              extra={credits?.value}
              value={
                first
                  ? "剩余 " + remaining(used)
                  : (balance?.text ??
                    (!accounts.length
                      ? "暂无读数"
                      : accounts.every((a) => a.problem)
                        ? "暂不可用"
                        : accounts.every((a) => a.problem || depleted(a))
                          ? "已用尽"
                          : "部分待更新"))
              }
              tone={tone}
            />
          }
        />
      </View>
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
// The daemon resolves the session's actual login, including custom providers.
export function FuelPill(props: PluginComposerPillItemProps) {
  const provider = useAgent(props.agentId, (agent) => agent.provider);
  const reading = useUsage().get(props.host.id)?.get(props.agentId);
  const quota = useQuota({
    hostId: props.host.id,
    agentId: props.agentId,
    provider: provider ?? "",
    scopeKey: reading?.scopeKey,
  });
  const now = useNow(quota.hosts);
  const accounts = useMemo(
    () => quotaAccounts(quota.hosts, props.host.id, now),
    [quota.hosts, props.host.id, now],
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
      ? (first.account.reportId
          ? first.account.name
          : shortProvider(first.account)) +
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
