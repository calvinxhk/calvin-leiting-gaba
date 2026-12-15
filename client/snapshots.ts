import type { Group } from "@getpaseo/plugin/client";
import type { Activity } from "./activity";
import type { A, W } from "./model";

// Paseo reuses an immutable group while its projected fields and refs match.
// Key by group, not ID, so a rename or reconnect can't reuse stale fields.
const workspaces = new WeakMap<Group<W["ref"]>, W>();
const sessions = new WeakMap<Group<A["ref"]>, A>();

export function workspaceSnapshot(group: Group<W["ref"]>): W {
  const cached = workspaces.get(group);
  if (cached) return cached;
  const value: W = { ...JSON.parse(group.title!), ref: group.items[0] };
  workspaces.set(group, value);
  return value;
}

export function sessionSnapshot(
  group: Group<A["ref"]>,
  activity?: Activity,
): A {
  const cached = sessions.get(group);
  if (cached && cached.activity === activity) return cached;
  // Live requests can change independently of the compact snapshot. Keep
  // earlier renders intact, including when the last request disappears.
  const value: A = {
    ...(cached ?? JSON.parse(group.title!)),
    ref: group.items[0],
    activity,
  };
  sessions.set(group, value);
  return value;
}
