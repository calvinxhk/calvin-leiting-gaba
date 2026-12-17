// Both the live directory and the completion hook must wait for the same
// work. Some fields are optional on older Paseo hosts.
export type Work = {
  activeTurn?: unknown;
  nextTurnPending?: boolean;
  waitingOn?: number;
  backgroundWork?: { runningCount?: number; count?: number };
};

export function hasWork(agent: Work) {
  return (
    !!agent.activeTurn ||
    !!agent.nextTurnPending ||
    (agent.waitingOn ?? 0) > 0 ||
    (agent.backgroundWork?.runningCount ?? agent.backgroundWork?.count ?? 0) > 0
  );
}
