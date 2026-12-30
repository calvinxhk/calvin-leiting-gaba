import {
  useMemo,
  useRef,
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { AppState } from "react-native";
import { sessionSnapshot, workspaceSnapshot } from "./snapshots";
import {
  displayAlerts,
  relayAttention,
  remoteHost,
  setAlertScope,
} from "./alerts";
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
import { useToast } from "@getpaseo/plugin/client/ui";
import { loneIdleParents, activityGaps, schema, type W, type A } from "./model";
import { hostDirectory, hostListKey, fleetView } from "./hosts";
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
    indicator,
    indicatorLabel,
    status,
    background,
    kind,
    projectKind,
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
    indicator,
    indicatorLabel,
    status,
    background,
    kind,
    projectKind,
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
    updatedAt,
    lastActivityAt,
    parentAgent,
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
    updatedAt,
    lastActivityAt,
    parentAgent,
    parentAgentId,
    background,
    currentModeId,
    backgroundWork,
    cwd,
  }),
);
const activity = createActivityStore(
  getPaseoClient,
  relayAttention,
  remoteHost,
);
export const retryBackground = activity.retryBackground;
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

function useActivitySubscription(online: string) {
  const toast = useToast();
  const prefs = useSettings(settings);
  const hostScopes =
    prefs.status === "ready" ? prefs.values.hostScopes : undefined;
  // Alerts follow the same host scope as the sidebar. Every surface that
  // relays alerts passes through here, whichever sidebar view is showing.
  useEffect(() => {
    if (hostScopes) setAlertScope(hostScopes);
  }, [hostScopes]);
  useEffect(
    () => displayAlerts((message) => toast.show(message, { durationMs: 5000 })),
    [toast],
  );
  return useCallback(
    (notify: () => void) => {
      let mounted = true;
      const release = activity.subscribe(JSON.parse(online), () => {
        if (mounted) notify();
      });
      const foreground = AppState?.addEventListener("change", (state) => {
        if (state === "active") activity.resume();
      });
      // On mobile the sidebar unmounts before the tower mounts in the same
      // commit. Keep live child IDs through that handoff, then release.
      return () => {
        mounted = false;
        foreground?.remove();
        void Promise.resolve().then(release);
      };
    },
    [online],
  );
}

// Each session's latest token and context reading, by host and session ID.
export function useUsage() {
  const subscribe = useActivitySubscription(useOnline());
  return useSyncExternalStore(
    subscribe,
    activity.readUsage,
    activity.readUsage,
  );
}

// A session query stays on its host, independent of the tower's filters.
export function useQuota(session?: {
  hostId: string;
  agentId: string;
  provider?: string;
  scopeKey?: string;
}) {
  const online = useOnline();
  const { hostId, agentId, provider, scopeKey } = session ?? {};
  const view = useMemo(
    () =>
      hostId && agentId
        ? quota.session(hostId, agentId, provider ?? "", scopeKey)
        : undefined,
    [hostId, agentId, provider, scopeKey],
  );
  const subscribe = useCallback(
    (notify: () => void) => {
      const ids: string[] = JSON.parse(online);
      if (!view) return quota.subscribe(ids, notify);
      return hostId && ids.includes(hostId) ? view.subscribe(notify) : () => {};
    },
    [online, view, hostId],
  );
  const { read, refresh } = view ?? quota;
  return { hosts: useSyncExternalStore(subscribe, read, read), refresh };
}

// The panels choose their colours before the rest of the data arrives.
export function useAppearance() {
  const prefs = useSettings(settings);
  return prefs.status === "ready" ? prefs.values.appearance : "auto";
}

// Terminals can also put a workspace in "running". Check only ambiguous
// workspaces and share in-flight reads across the sidebar, header and tower.
const checks = new Map<string, Promise<boolean>>();
function withoutTerminals(ref: W["ref"]) {
  const pending = checks.get(ref.key);
  if (pending) return pending;
  const check = Promise.resolve()
    .then(() =>
      getPaseoClient(ref.hostId).terminals.list({ workspaceId: ref.id }),
    )
    .then(({ entries }) => entries.length === 0)
    .catch(() => false)
    .finally(() => checks.delete(ref.key));
  checks.set(ref.key, check);
  return check;
}

function useRecoveredWork(ws: W[], sessions: A[]) {
  const parents = useMemo(() => loneIdleParents(ws, sessions), [ws, sessions]);
  const [checked, setChecked] = useState(() => new Map<W, boolean>());
  useEffect(() => {
    let current = true;
    // Keep independent results while a different workspace changes. Keys
    // are immutable snapshots, so a late reply cannot revive settled work.
    const needed = new Set(parents.values());
    if ([...checked.keys()].some((w) => !needed.has(w)))
      setChecked(new Map([...checked].filter(([w]) => needed.has(w))));
    for (const workspace of needed) {
      if (checked.has(workspace)) continue;
      void withoutTerminals(workspace.ref).then((empty) => {
        if (current)
          setChecked((previous) => new Map(previous).set(workspace, empty));
      });
    }
    return () => {
      current = false;
    };
  }, [parents, checked]);
  return useMemo(
    () =>
      checked.size
        ? sessions.map((a) => {
            const w = parents.get(a.ref.key);
            return w && checked.get(w) ? { ...a, childWorking: true } : a;
          })
        : sessions,
    [sessions, parents, checked],
  );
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
  const subscribe = useActivitySubscription(online);
  const turns = useSyncExternalStore(subscribe, activity.read, activity.read);
  const ws = useMemo<W[]>(() => w.map(workspaceSnapshot), [w]);
  const snapshots = useMemo<A[]>(
    () =>
      a.map((group) => {
        const ref = group.items[0];
        return sessionSnapshot(group, turns.get(ref.hostId)?.get(ref.id));
      }),
    [a, turns],
  );
  const agents = useRecoveredWork(ws, snapshots);
  // Check once per mismatch, even if a running session keeps updating its
  // timestamp. The activity store shares the read across mounted surfaces.
  const gaps = useMemo(
    () => JSON.stringify(activityGaps(ws, snapshots)),
    [ws, snapshots],
  );
  // A newly waiting workspace may be the only live signal on a remote host.
  // Only announce a confirmed request after a transition observed on this
  // connection. Reopening a surface with pending work stays quiet.
  const seen = useRef(new Map<string, boolean>());
  useEffect(() => {
    const previous = seen.current;
    let active = true;
    const current = () => active;
    const missing: ReturnType<typeof activityGaps> = JSON.parse(gaps);
    for (const [host, id, workspace, signal] of missing) {
      const announce =
        signal === "needs_input" &&
        previous.get(JSON.stringify([host, workspace])) === false;
      void activity.checkActivity(host, id, workspace, current, announce);
    }
    return () => {
      active = false;
    };
  }, [gaps, online]);
  useEffect(() => {
    const connected = new Set<string>(JSON.parse(online));
    seen.current = new Map(
      ws
        .filter((w) => connected.has(w.ref.hostId))
        .map((w) => [
          JSON.stringify([w.ref.hostId, w.ref.id]),
          w.status === "needs_input" || w.indicator === "needs_input",
        ]),
    );
  }, [ws, online]);
  const config = prefs.status === "ready" ? prefs.values : null;
  const order = config?.manual[hostListKey];
  const directory = useMemo(
    () => hostDirectory(hosts, config?.hostProfiles, order, config?.fleetTone),
    [hosts, config?.hostProfiles, order, config?.fleetTone],
  );
  const view = useMemo(
    () => config && fleetView(directory, ws, agents, config),
    [directory, ws, agents, config],
  );
  return { hosts: directory, ws, agents, prefs, view };
}
