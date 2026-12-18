import type { PluginClientContext } from "@getpaseo/plugin/client";

type Registration = { remove(): void };
type Update =
  | { type: string; payload?: unknown }
  | { type: "workspace_update"; payload: WorkspaceChange };
type WorkspaceChange =
  | { kind: "upsert"; workspace: { id: string; archivedAt?: string | null } }
  | { kind: "remove"; id: string };
type Page = {
  entries: readonly { id: string; archivedAt?: string | null }[];
};
type Directory = {
  list(options: {
    page: { limit: number };
    sort: { key: "activity_at"; direction: "desc" }[];
    subscribe: {};
  }): Promise<{
    entries: Page["entries"];
    subscription?: {
      subscribe(observer: {
        snapshot(page: Page): void;
        update(message: Update): void;
        error?(error: unknown): void;
      }): () => void;
      release(): Promise<void>;
    };
  }>;
};

// Header buttons belong to one workspace each. Keep one on every active
// workspace of the plugin's host: add it when a workspace appears and take it
// away when the workspace is archived or removed.
export function workspaceButtons(
  directory: Directory,
  add: (workspaceId: string) => Registration,
) {
  const buttons = new Map<string, Registration>();
  let closed = false;
  let release: (() => Promise<void>) | undefined;
  let unsubscribe: (() => void) | undefined;
  const put = (id: string) => {
    if (closed || buttons.has(id)) return;
    try {
      buttons.set(id, add(id));
    } catch {
      // An older app without header buttons: the rest of the plugin works.
    }
  };
  const drop = (id: string) => {
    buttons.get(id)?.remove();
    buttons.delete(id);
  };
  const sync = (entries: Page["entries"]) => {
    const live = new Set(
      entries.filter((entry) => !entry.archivedAt).map((entry) => entry.id),
    );
    for (const id of [...buttons.keys()]) if (!live.has(id)) drop(id);
    for (const id of live) put(id);
  };
  const ready = directory
    .list({
      page: { limit: 200 },
      sort: [{ key: "activity_at", direction: "desc" }],
      subscribe: {},
    })
    .then(({ entries, subscription }) => {
      if (closed) return subscription?.release();
      sync(entries);
      if (!subscription) return;
      release = () => subscription.release();
      unsubscribe = subscription.subscribe({
        snapshot: (page) => sync(page.entries),
        update(message) {
          if (message.type !== "workspace_update") return;
          const change = message.payload as WorkspaceChange;
          if (change.kind === "remove") drop(change.id);
          else if (change.workspace.archivedAt) drop(change.workspace.id);
          else put(change.workspace.id);
        },
      });
    })
    .catch(() => {});
  return {
    ready,
    ids: () => [...buttons.keys()],
    stop() {
      closed = true;
      unsubscribe?.();
      void release?.().catch(() => {});
      for (const id of [...buttons.keys()]) drop(id);
    },
  };
}

export const worklineIcon = {
  svg:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M12 8.6 14.9 10.3V13.7L12 15.4 9.1 13.7V10.3Z"/>' +
    '<ellipse cx="12" cy="12" rx="10" ry="4.6" transform="rotate(-24 12 12)"/>' +
    '<circle cx="20.2" cy="8.4" r="1.4" fill="currentColor" stroke="none"/>' +
    "</svg>",
};

// Opens the workline beside whatever the workspace shows.
export function openWorkline(client: PluginClientContext, workspaceId: string) {
  client.workspaceLayout(workspaceId).open({ panelId: "workline" });
}
