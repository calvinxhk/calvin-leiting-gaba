import { openExternalUrl } from "@getpaseo/plugin/client";
import type { ProjectRef } from "@getpaseo/plugin/client";

// Paseo keeps a project's name, icon and worktree scripts on its own settings
// page. A sidebar view replaces the project menu that leads there, and plugins
// get no route to it: paseo:// links reach only the top settings sections.
export function projectSettingsPath(ref: Pick<ProjectRef, "hostId" | "id">) {
  return (
    "/settings/hosts/" +
    encodeURIComponent(ref.hostId) +
    "/projects/" +
    encodeURIComponent(ref.id)
  );
}

// Only the parts of a browser window this needs. A phone app has neither.
type BrowserWindow = {
  history?: { pushState(state: null, unused: string, url: string): void };
  dispatchEvent?(event: unknown): boolean;
  PopStateEvent?: new (type: "popstate", init: { state: null }) => unknown;
};

// The desktop and web app route by the browser history, so the page opens
// from its path. A phone app has no history, and a page loaded from a file
// cannot change its path. Both open Settings → Hosts, a step above the page.
export function openProjectSettings(ref: Pick<ProjectRef, "hostId" | "id">) {
  const { history, dispatchEvent, PopStateEvent } = globalThis as BrowserWindow;
  if (history?.pushState && dispatchEvent && PopStateEvent)
    try {
      history.pushState(null, "", projectSettingsPath(ref));
      dispatchEvent.call(
        globalThis,
        new PopStateEvent("popstate", { state: null }),
      );
      return;
    } catch {
      // Fall through to the settings link.
    }
  void openExternalUrl("paseo://settings/hosts");
}
