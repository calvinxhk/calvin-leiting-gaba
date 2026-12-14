import type { A, W } from "./model";

// The same agent can be visible in the sidebar and the main screen.
const pending = new Set<string>();
const listeners = new Set<() => void>();
export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function setPending(key: string, busy: boolean) {
  if (busy) pending.add(key);
  else pending.delete(key);
  listeners.forEach((listener) => listener());
}

export function isPending(key: string) {
  return pending.has(key);
}

type ClientForHost = (hostId: string) => {
  agents: { ref(id: string): { archive(): Promise<{ archivedAt: string }> } };
};

export async function archiveSession(
  ref: A["ref"],
  clientForHost: ClientForHost,
) {
  if (pending.has(ref.key)) return false;
  setPending(ref.key, true);
  try {
    await clientForHost(ref.hostId).agents.ref(ref.id).archive();
    return true;
  } finally {
    setPending(ref.key, false);
  }
}

type WorkspaceClient = (hostId: string) => {
  workspaces: {
    ref(id: string): {
      archive(): Promise<{ archivedAt: string | null; error: string | null }>;
    };
  };
};

// Never forced: a worktree with uncommitted changes stays on disk.
export async function archiveWorkspace(
  ref: W["ref"],
  clientForHost: WorkspaceClient,
) {
  if (pending.has(ref.key)) return false;
  setPending(ref.key, true);
  try {
    const result = await clientForHost(ref.hostId)
      .workspaces.ref(ref.id)
      .archive();
    if (result.error) throw new Error(result.error);
    return true;
  } finally {
    setPending(ref.key, false);
  }
}
