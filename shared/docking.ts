import type { Job } from "./services";

// Both the live directory and the completion hook must wait for the same
// work. Some fields are optional on older Paseo hosts.
export type Work = {
  activeTurn?: unknown;
  nextTurnPending?: boolean;
  waitingOn?: number;
  backgroundWork?: { runningCount?: number; count?: number };
};

export function countedJobs(agent: Work) {
  return agent.backgroundWork?.runningCount ?? agent.backgroundWork?.count ?? 0;
}

// waitingOn includes counted background jobs AND agents awaited by this
// session. A service accounts for one in both, never for another wait.
export function hasWork(agent: Work, jobs?: readonly Job[] | null) {
  const counted = countedJobs(agent);
  const waiting = agent.waitingOn ?? 0;
  const services =
    jobs?.length === counted ? jobs.filter((job) => job.service).length : 0;
  return (
    !!agent.activeTurn ||
    !!agent.nextTurnPending ||
    (waiting > 0 && waiting !== services) ||
    counted > services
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
