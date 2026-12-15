import React, { useEffect, useMemo, useState, type ReactNode } from "react";
import { View } from "react-native";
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
import { FuelBrief, headline } from "./fuel";
import { MiniGauge } from "./fuel-gauge";
import { compact, contextLoad, quotaAccounts, type Tone } from "./usage";
import { Colors, Metrics, T, useInk, useSizes } from "./ui";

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
function useNow() {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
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
  const now = useNow();
  const names = useMemo(
    () => new Map(hosts.map((item) => [item.serverId, item.label])),
    [hosts],
  );
  const accounts = useMemo(
    () => quotaAccounts(quota.hosts, scope),
    [quota.hosts, scope],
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
  tone,
}: {
  name: string;
  value: string;
  tone: Tone;
}) {
  const ink = useInk();
  const sizes = useSizes();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        marginRight: 8,
      }}
    >
      <T size={sizes.secondary} color={ink.soft}>
        {name}
      </T>
      <T
        tabular
        bold
        size={sizes.control}
        color={tone === "ok" ? ink.paper : ink.fuel[tone]}
      >
        {value}
      </T>
    </View>
  );
}

// The row at the foot of Paseo's sidebar: the tightest quota window of any
// plan, wherever the user is working. Without a quota report there is no row.
export function FuelRow(props: PluginSidebarItemProps) {
  const quota = useQuota();
  const accounts = useMemo(() => quotaAccounts(quota.hosts), [quota.hosts]);
  const first = headline(accounts);
  const used = first?.window.used;
  const Gauge = useMemo(
    () =>
      function Gauge({ size }: { size?: number }) {
        return <MiniGauge size={Math.max(18, (size ?? 16) + 3)} used={used} />;
      },
    [used],
  );
  if (!first) return null;
  return (
    <Frame host={props}>
      <SidebarRow
        icon={Gauge}
        label="额度"
        onPress={() => props.openPopover(QuotaPopover)}
        trailing={
          <Figure
            name={first.account.name + " " + first.window.name}
            value={used === undefined ? "—" : Math.round(used) + "%"}
            tone={first.window.tone}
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

// The pill above a session's composer: how full this session's context is.
// A quota hint only describes this session's provider on this host.
export function FuelPill(props: PluginComposerPillItemProps) {
  const provider = useAgent(props.agentId, (agent) => agent.provider);
  const reading = useUsage().get(props.host.id)?.get(props.agentId);
  const quota = useQuota();
  const accounts = useMemo(
    () =>
      quotaAccounts(quota.hosts, props.host.id).filter(
        (account) => account.provider.toLowerCase() === provider?.toLowerCase(),
      ),
    [quota.hosts, props.host.id, provider],
  );
  const load = contextLoad(reading);
  const first = headline(accounts);
  const shown = load === undefined ? first?.window.used : load * 100;
  const Gauge = useMemo(
    () =>
      function Gauge({ size }: { size?: number }) {
        return <MiniGauge size={Math.max(16, (size ?? 14) + 2)} used={shown} />;
      },
    [shown],
  );
  if (shown === undefined) return null;
  const quotaLine =
    first && first.window.used !== undefined
      ? first.account.name +
        " " +
        first.window.name +
        "已用 " +
        Math.round(first.window.used) +
        "%"
      : "";
  return (
    <Frame host={props}>
      <ComposerPill
        icon={Gauge}
        label={
          load === undefined
            ? first!.window.name + " " + Math.round(shown) + "%"
            : "上下文 " + Math.round(load * 100) + "%"
        }
        title={[
          load === undefined
            ? ""
            : "上下文已用 " +
              Math.round(load * 100) +
              "% · " +
              compact(reading!.contextUsed!) +
              " / " +
              compact(reading!.contextMax!),
          quotaLine,
        ]
          .filter(Boolean)
          .join("，")}
        onPress={() => props.openPopover(SessionPopover)}
      />
    </Frame>
  );
}
