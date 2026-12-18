import type { getPaseoClient } from "@getpaseo/plugin/client";
import type { Activity } from "./activity";
import { delegated, type Work } from "../shared/docking";

type Directory = ReturnType<typeof getPaseoClient>["agents"];
type Agent = Awaited<ReturnType<Directory["list"]>>["entries"][number]["agent"];
type Turn = {
  id?: string;
  completed?: string;
  ready?: boolean;
  finalizing?: boolean;
  stop?: () => void;
  timeout?: ReturnType<typeof setTimeout>;
};

// Idle alone can also mean a canceled turn. Follow only running sessions on
// other hosts and inspect terminal event types and IDs, never timeline items.
// The directory and terminal event can arrive in either order.
export function remoteTurns(
  directory: Directory,
  remote: () => Promise<boolean>,
  read: (id: string) => Activity | undefined,
  childRunning: (id: string) => boolean,
  docked: (id: string, event: string) => void,
) {
  const turns = new Map<string, Turn>();

  function remove(id: string) {
    const turn = turns.get(id);
    if (!turn) return;
    turns.delete(id);
    clearTimeout(turn.timeout);
    turn.stop?.();
  }

  function settle(id: string) {
    const turn = turns.get(id);
    if (!turn?.completed || childRunning(id)) return;
    const row = read(id);
    if (row?.status !== "idle" || row.working || row.request) return;
    remove(id);
    if (row.attentionReason !== "permission" && row.attentionReason !== "error")
      docked(id, turn.completed);
  }

  function finish(id: string, turn: Turn, key: string) {
    if (turns.get(id) !== turn) return;
    turn.completed = key;
    clearTimeout(turn.timeout);
    turn.timeout = undefined;
    turn.stop?.();
    turn.stop = undefined;
    settle(id);
  }

  async function follow(id: string, turn: Turn) {
    try {
      const enabled = await remote();
      if (turns.get(id) !== turn) return;
      if (!enabled) return remove(id);
      const stop = directory.ref(id).timeline.subscribe(({ event }) => {
        if (turns.get(id) !== turn) return;
        if (event.type === "error") {
          turn.ready = false;
          return;
        }
        if (
          event.type === "subscription_restored" ||
          event.type === "replacement"
        )
          return remove(id);
        if (
          event.type !== "turn_completed" &&
          event.type !== "turn_canceled" &&
          event.type !== "turn_failed"
        )
          return;
        if (turn.id && event.turnId && event.turnId !== turn.id) return;
        if (event.type !== "turn_completed" || (event as Work).nextTurnPending)
          return remove(id);
        turn.id ??= event.turnId;
        finish(id, turn, turn.id || read(id)?.updatedAt || "docked");
      });
      if (turns.get(id) !== turn || turn.completed) stop();
      else turn.stop = stop;
      await stop.ready;
      turn.ready = true;
    } catch {
      // Don't hang on to a failed subscription until the next turn.
      if (turns.get(id) === turn) {
        turn.stop?.();
        turn.stop = undefined;
      }
    }
  }

  function update(agent: Agent, live: boolean) {
    const { id } = agent;
    const turn = turns.get(id);
    // A delegated session reports its finish to its parent, like on the server.
    if (
      agent.background ||
      delegated(agent) ||
      agent.archivedAt ||
      agent.status === "closed" ||
      agent.status === "error" ||
      (agent as Work).nextTurnPending
    )
      return remove(id);
    if (agent.status === "running" || agent.activeTurn) {
      const key = agent.activeTurn?.turnId;
      if (turn && !turn.timeout && (!key || !turn.id || turn.id === key)) {
        // A fast completion can drop activeTurn while it is still finalizing
        // in running state. A straight jump to idle also occurs on cancel.
        turn.finalizing = !!turn.id && !agent.activeTurn;
        turn.id ??= key;
        return;
      }
      remove(id);
      const next: Turn = { id: key };
      turns.set(id, next);
      void follow(id, next);
      return;
    }
    if (!turn) return;
    if (agent.status !== "idle" || read(id)?.request) return remove(id);
    if (!turn.completed) {
      // A workspace refresh can beat the actual directory update. It can
      // supply state to a real terminal event, never a finish on its own.
      if (!live) return;
      // A very short turn can end before timeline membership is confirmed.
      // Require finalization and a live finish marker in that gap. Give
      // an in-flight cancellation or failure priority over the directory.
      const marker =
        !turn.ready &&
        turn.finalizing &&
        agent.attentionReason === "finished" &&
        turn.id;
      turn.timeout ??= setTimeout(
        () => {
          if (turns.get(id) !== turn) return;
          if (marker) finish(id, turn, marker);
          else remove(id);
        },
        marker ? 350 : 5000,
      );
      return;
    }
    settle(id);
  }

  return {
    update,
    settle,
    remove,
    clear() {
      for (const id of turns.keys()) remove(id);
    },
  };
}
