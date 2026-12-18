import React, { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, View, useWindowDimensions } from "react-native";
import { Voyage } from "./voyage";
import { Hero } from "./brand";
import { useData, useQuota, useUsage } from "./data";
import { FleetChart } from "./fleet-chart";
import { fleetMap } from "./fleet-map";
import { briefLine, foresight, projectPulse, type Lead } from "./foresight";
import { FuelDeck } from "./fuel";
import { emptyReading, useFuelDisplay } from "./fuel-scope";
import type { Nav } from "./list";
import {
  stageCounts,
  tasks,
  visibleRoot,
  type Host,
  type NodeRow,
} from "./model";
import { CardBoundary, LeadList, PulseCard, useSeverity } from "./tower";
import { fleetUsage, quotaAccounts, type QuotaAccount } from "./usage";
import { Button, Panel, T, useColors, useInk, useSizes } from "./ui";

// Context readings move while replies stream. Only the parts that read them
// listen, so the project list stays put in between.
function useOutlook({
  projects,
  accounts,
  hosts,
  online,
  now,
  narrow,
  nav,
  fuel,
  alerts,
  fleet,
}: {
  fleet: ReturnType<typeof stageCounts>;
  projects: NodeRow[];
  accounts: QuotaAccount[];
  hosts: readonly Host[];
  online: number;
  now: number;
  narrow: boolean;
  nav: Nav;
  fuel: (account?: string) => void;
  alerts: () => void;
}) {
  const usage = useUsage();
  const tint = useSeverity();
  const leads = useMemo(
    () => foresight({ projects, usage, accounts, hosts, now }),
    [projects, usage, accounts, hosts, now],
  );
  const brief = briefLine(leads, online);
  const open = (lead: Lead) => lead.target?.a && nav.agent(lead.target.a);
  return {
    hero: (
      <CardBoundary name="塔台横幅">
        <Hero
          fleet={fleet}
          narrow={narrow}
          headline={brief.text}
          openLeads={alerts}
          openFuel={() => fuel()}
          accounts={accounts}
          now={now}
          color={tint(brief.severity)}
          online={online + "/" + hosts.length + " 台在线"}
        />
      </CardBoundary>
    ),
    list: (
      <CardBoundary name="先机">
        <LeadList leads={leads} open={open} fuel={fuel} />
      </CardBoundary>
    ),
  };
}

function Outlook({
  children,
  ...props
}: Parameters<typeof useOutlook>[0] & {
  children: (parts: ReturnType<typeof useOutlook>) => React.ReactNode;
}) {
  return <>{children(useOutlook(props))}</>;
}

function LiveDeck({
  sessions,
  ...deck
}: Omit<Parameters<typeof FuelDeck>[0], "fleet"> & { sessions: NodeRow[] }) {
  const usage = useUsage();
  const fleet = useMemo(
    () =>
      fleetUsage(
        sessions.map((item) => {
          const agent = item.a!;
          return {
            key: item.key,
            name: item.name,
            provider: agent.provider ?? "",
            usage: usage.get(agent.ref.hostId)?.get(agent.ref.id),
          };
        }),
      ),
    [sessions, usage],
  );
  return <FuelDeck {...deck} fleet={fleet} />;
}

export function Space({
  nav,
  fuelEntry,
  hostId,
}: {
  nav: Nav;
  fuelEntry?: string;
  hostId: string;
}) {
  const sizes = useSizes();
  const colors = useColors();
  const ink = useInk();
  const { fontScale } = useWindowDimensions();
  const { hosts, view, prefs } = useData();
  const quota = useQuota();
  const display = useFuelDisplay(quota.hosts, hostId);
  const [width, resize] = useState(0);
  const [minute, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((value) => value + 1), 60_000);
    return () => clearInterval(timer);
  }, []);
  const column = useRef<ScrollView>(null);
  const [focus, showPlan] = useState<{ key: string }>();
  // Where the deck sits in the scrolled column, and whether a jump to it is
  // still owed to the sidebar's quota row or the composer's pill. The map
  // above it measures itself after the first layout, so a jump keeps
  // following the deck for a moment while the column settles.
  const place = useRef({
    body: -1,
    deck: -1,
    alerts: -1,
    target: "deck" as "deck" | "alerts",
    owed: false,
    until: 0,
  });
  const narrow = width < 750;
  const wide = width >= 1080 * Math.max(1, fontScale);
  function jump(target: "deck" | "alerts", account?: string) {
    if (target === "deck") showPlan(account ? { key: account } : undefined);
    place.current.target = target;
    place.current.until = Date.now() + 1500;
    follow();
  }
  function follow() {
    const { body, target } = place.current;
    const offset = place.current[target];
    if (body < 0 || offset < 0) {
      place.current.owed = true;
      return;
    }
    place.current.owed = false;
    column.current?.scrollTo({
      y: Math.max(0, body + offset - 8),
      animated: false,
    });
  }
  function measured() {
    if (place.current.owed || Date.now() < place.current.until) follow();
  }
  const lastEntry = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (lastEntry.current === fuelEntry) return;
    lastEntry.current = fuelEntry;
    if (fuelEntry) jump("deck");
  }, [fuelEntry]);
  const cfg = prefs.status === "ready" ? prefs.values : null;
  // Project and session counts cover the whole fleet, even with fuel filters.
  const root = useMemo(
    () => (view && cfg ? visibleRoot(view.all, cfg) : undefined),
    [view, cfg],
  );
  const now = useMemo(() => Date.now(), [minute, root, quota.hosts]);
  const accounts = useMemo(
    () => quotaAccounts(display.reports, "", now),
    [display.reports, now],
  );
  const sessions = useMemo(() => (root ? tasks(root) : []), [root]);
  const pulse = useMemo(
    () => (root ? projectPulse(root.children, now) : []),
    [root, now],
  );
  const names = useMemo(
    () => new Map(hosts.map((item) => [item.serverId, item.label])),
    [hosts],
  );
  const map = useMemo(
    () => (root ? fleetMap(root.children, hosts, now) : undefined),
    [root, hosts, now],
  );
  if (!view || !cfg || !root || !map)
    return (
      <Panel>
        <T>{prefs.status === "loading" ? "正在获取数据…" : "设置不可用"}</T>
        <Button label="重新读取" on={() => void prefs.reload()} />
      </Panel>
    );
  const { online } = view;
  const deck = (
    <View
      onLayout={(event) => {
        place.current.deck = event.nativeEvent.layout.y;
        measured();
      }}
    >
      <CardBoundary name="燃料舱">
        <View
          style={{
            padding: narrow ? 12 : 16,
            borderRadius: 18,
            borderWidth: 1,
            borderColor: ink.edge,
            backgroundColor: ink.background,
          }}
        >
          <LiveDeck
            focus={focus}
            accounts={accounts}
            display={display}
            sessions={sessions}
            names={names}
            now={now}
            titled
            emptyText={accounts.length ? "" : emptyReading(display, hosts)}
            refresh={quota.refresh}
            open={(key) => {
              const session = sessions.find((item) => item.key === key)?.a;
              if (session) nav.agent(session);
            }}
          />
        </View>
      </CardBoundary>
    </View>
  );
  const chart = (
    <CardBoundary name="舰队星图">
      <FleetChart
        map={map}
        hosts={hosts}
        accounts={accounts}
        names={names}
        now={now}
      />
    </CardBoundary>
  );
  const projects = (
    <CardBoundary name="项目动向">
      <PulseCard
        rows={pulse}
        empty={online ? "暂无可见项目" : "暂无在线主机"}
      />
    </CardBoundary>
  );
  return (
    <ScrollView
      ref={column}
      onLayout={(event) => resize(event.nativeEvent.layout.width)}
      style={{ flex: 1, backgroundColor: colors.surface0 }}
      contentContainerStyle={{
        padding: narrow ? 12 : 16,
        gap: narrow ? 10 : 14,
      }}
      keyboardShouldPersistTaps="handled"
    >
      {!!width && (
        <Outlook
          projects={root.children}
          accounts={accounts}
          hosts={hosts}
          online={online}
          now={now}
          fleet={stageCounts(root)}
          narrow={narrow || (sizes.finger && width < 860)}
          nav={nav}
          fuel={(key) => jump("deck", key)}
          alerts={() => jump("alerts")}
        >
          {({ hero, list }) => (
            <>
              {hero}
              <CardBoundary name="GitHub 成果">
                <Voyage />
              </CardBoundary>
              <View
                onLayout={(event) => {
                  place.current.body = event.nativeEvent.layout.y;
                  measured();
                }}
                style={{ gap: narrow ? 10 : 14 }}
              >
                {/* Phones put what needs a hand first; wider screens lead
                    with the whole fleet. */}
                {!narrow && chart}
                <View
                  onLayout={(event) => {
                    place.current.alerts = event.nativeEvent.layout.y;
                    measured();
                  }}
                  style={
                    wide
                      ? {
                          flexDirection: "row",
                          gap: 14,
                          alignItems: "flex-start",
                        }
                      : undefined
                  }
                >
                  {wide ? (
                    <>
                      <View style={{ flex: 1, minWidth: 0 }}>{list}</View>
                      <View style={{ flex: 1, minWidth: 0 }}>{projects}</View>
                    </>
                  ) : (
                    list
                  )}
                </View>
                {narrow && chart}
                {deck}
                {!wide && projects}
              </View>
            </>
          )}
        </Outlook>
      )}
    </ScrollView>
  );
}
