import {
  classify,
  title,
  visibleSessions,
  type A,
  type State,
  type W,
} from "./model";
import type { Signal } from "./signals";
import { waiting } from "./workline-art";

const signalOf: Record<State, Signal> = {
  input: "待回答",
  permission: "待确认",
  error: "异常",
  running: "执行中",
  finished: "本轮结束",
  idle: "空闲 / 休眠",
  closed: "空闲 / 休眠",
};

export type Leg = {
  a: A;
  name: string;
  state: State;
  signal: Signal;
  created: number;
  last: number;
};

const stamp = (value: string | null | undefined) => {
  const time = Date.parse(value || "");
  return Number.isFinite(time) ? time : 0;
};

// One workspace on one host and the sessions flying under it. Helpers that
// Paseo hides from lists stay hidden here too.
export function workline(
  ws: readonly W[],
  agents: readonly A[],
  hostId: string,
  workspaceId: string,
) {
  const workspace = ws.find(
    (w) => !w.pending && w.ref.hostId === hostId && w.ref.id === workspaceId,
  );
  if (!workspace) return;
  const legs: Leg[] = visibleSessions(agents)
    .filter(
      (a) => a.workspace.hostId === hostId && a.workspace.id === workspaceId,
    )
    .map((a) => {
      const state = classify(a);
      return {
        a,
        name: title(a),
        state,
        signal: signalOf[state],
        created: stamp(a.createdAt),
        last:
          stamp(a.lastActivityAt) || stamp(a.updatedAt) || stamp(a.createdAt),
      };
    })
    // Whatever waits for the user first, then work in flight, then the
    // rest by their latest activity.
    .sort(
      (a, b) =>
        Number(waiting(b.signal)) - Number(waiting(a.signal)) ||
        Number(b.signal === "执行中") - Number(a.signal === "执行中") ||
        b.last - a.last,
    );
  const counts = {
    running: legs.filter((leg) => leg.signal === "执行中").length,
    need: legs.filter((leg) => waiting(leg.signal)).length,
    finished: 0,
    all: legs.length,
  };
  counts.finished = counts.all - counts.running - counts.need;
  const last = legs.reduce((latest, leg) => Math.max(latest, leg.last), 0);
  return { workspace, legs, counts, last };
}
export type Workline = NonNullable<ReturnType<typeof workline>>;
