import { useMemo, useCallback, useSyncExternalStore } from "react";
import { sessionSnapshot, workspaceSnapshot } from "./snapshots";
import { createActivityStore } from "./activity";
import { createQuotaStore } from "./usage";
import {
  defineSettings,
  type PluginAgentSnapshot,
  type PluginWorkspaceSnapshot,
} from "@getpaseo/plugin";
import {
  getPaseoClient,
  useAgents,
  useWorkspaces,
  useHosts,
  useSettings,
} from "@getpaseo/plugin/client";
import { schema, type W, type A } from "./model";
import { hostDirectory, fleetView } from "./hosts";
const settings = defineSettings({
  id: "product-layout",
  scope: "device",
  version: 1,
  schema,
});
// Collections normally return stable references even if titles/status change.
// One group per ref with a projected title lets the SDK invalidate only visible data.
function projection<T extends { ref: { key: string } }, Slice>(
  select: (item: T) => Slice,
) {
  const cache = new WeakMap<T, { key: string; title: string }>();
  return {
    groupBy: (item: T) => {
      let descriptor = cache.get(item);
      if (!descriptor) {
        descriptor = { key: item.ref.key, title: JSON.stringify(select(item)) };
        cache.set(item, descriptor);
      }
      return descriptor;
    },
  };
}
const work = projection<PluginWorkspaceSnapshot, Omit<W, "ref">>(
  ({
    project,
    projectDisplayName,
    projectRootPath,
    directory,
    title,
    name,
    labels,
    branch,
    pinnedAt,
    lastPromptAt,
    indicatorLabel,
    background,
    kind,
  }) => ({
    project,
    projectDisplayName,
    projectRootPath,
    directory,
    title,
    name,
    labels,
    branch,
    pinnedAt,
    lastPromptAt,
    indicatorLabel,
    background,
    kind,
  }),
);
const sessions = projection<PluginAgentSnapshot, Omit<A, "ref">>(
  ({
    workspace,
    status,
    title,
    provider,
    model,
    attentionReason,
    requiresAttention,
    createdAt,
    lastActivityAt,
    parentAgentId,
    background,
    currentModeId,
    backgroundWork,
    cwd,
  }) => ({
    workspace,
    status,
    title,
    provider,
    model,
    attentionReason,
    requiresAttention,
    createdAt,
    lastActivityAt,
    parentAgentId,
    background,
    currentModeId,
    backgroundWork,
    cwd,
  }),
);
const activity = createActivityStore(getPaseoClient);
const quota = createQuotaStore(getPaseoClient);

// The IDs of the hosts that can answer right now, as one stable string.
function useOnline() {
  return JSON.stringify(
    useHosts()
      .filter((host) => host.status === "online")
      .map((host) => host.serverId)
      .sort(),
  );
}

// Each session's latest token and context reading, by host and session ID.
export function useUsage() {
  const online = useOnline();
  const subscribe = useCallback(
    (notify: () => void) => activity.subscribe(JSON.parse(online), notify),
    [online],
  );
  return useSyncExternalStore(
    subscribe,
    activity.readUsage,
    activity.readUsage,
  );
}

// What every online host reports about its providers' quotas.
export function useQuota() {
  const online = useOnline();
  const subscribe = useCallback(
    (notify: () => void) => quota.subscribe(JSON.parse(online), notify),
    [online],
  );
  return {
    hosts: useSyncExternalStore(subscribe, quota.read, quota.read),
    refresh: quota.refresh,
  };
}

// The panels choose their colours before the rest of the data arrives.
export function useAppearance() {
  const prefs = useSettings(settings);
  return prefs.status === "ready" ? prefs.values.appearance : "auto";
}

export function useData() {
  const hosts = useHosts(),
    w = useWorkspaces(work),
    a = useAgents(sessions),
    prefs = useSettings(settings);
  const online = JSON.stringify(
    hosts
      .filter((host) => host.status === "online")
      .map((host) => host.serverId)
      .sort(),
  );
  const subscribe = useCallback(
    (notify: () => void) => activity.subscribe(JSON.parse(online), notify),
    [online],
  );
  const turns = useSyncExternalStore(subscribe, activity.read, activity.read);
  const ws = useMemo<W[]>(() => w.map(workspaceSnapshot), [w]);
  const agents = useMemo<A[]>(
    () =>
      a.map((group) => {
        const ref = group.items[0];
        return sessionSnapshot(group, turns.get(ref.hostId)?.get(ref.id));
      }),
    [a, turns],
  );
  const config = prefs.status === "ready" ? prefs.values : null;
  const directory = useMemo(
    () => hostDirectory(hosts, config?.hostProfiles),
    [hosts, config?.hostProfiles],
  );
  const view = useMemo(
    () => config && fleetView(directory, ws, agents, config),
    [directory, ws, agents, config],
  );
  return { hosts: directory, ws, agents, prefs, view };
}
