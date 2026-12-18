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

// A session another agent delegated to. Directory entries carry the link as
// a label; snapshots and hooks also expose it as a field.
export function delegated(agent: object) {
  const { parentAgentId, labels } = agent as {
    parentAgentId?: string | null;
    labels?: Record<string, string>;
  };
  return !!(parentAgentId || labels?.["paseo.parent-agent-id"]?.trim());
}
