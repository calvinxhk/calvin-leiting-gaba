import { useMemo } from "react";
import {
  defineSettings,
  type PluginAgentSnapshot,
  type PluginWorkspaceSnapshot,
} from "@getpaseo/plugin";
import {
  useAgents,
  useWorkspaces,
  useHosts,
  useSettings,
} from "@getpaseo/plugin/client";
import { schema, type W, type A } from "./model";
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
  }) => ({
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
    lastActivityAt,
    parentAgentId,
    background,
    currentModeId,
    backgroundWork,
    cwd,
  }),
);
export function useData() {
  const hosts = useHosts(),
    w = useWorkspaces(work),
    a = useAgents(sessions),
    prefs = useSettings(settings);
  const ws = useMemo<W[]>(
    () => w.map((g) => ({ ...JSON.parse(g.title!), ref: g.items[0] })),
    [w],
  );
  const agents = useMemo<A[]>(
    () => a.map((g) => ({ ...JSON.parse(g.title!), ref: g.items[0] })),
    [a],
  );
  return { hosts, ws, agents, prefs };
}
