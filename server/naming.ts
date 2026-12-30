import type {
  PluginHookRequests,
  PluginServerContext,
} from "@getpaseo/plugin/server";
import { scratchSource, scratchTitle } from "../shared/scratch";
import { namingSettings, type NamingMode } from "../shared/naming";

type CreateRequest = PluginHookRequests["workspace.create.before"];

// Paseo names a new workspace, and a placeholder worktree branch, after the
// first message it is given. A workspace is a line of work that outlives
// that message, so unless the caller named it, the message is kept for the
// session only. A title the caller chose is never touched.
export function namedRequest(
  request: CreateRequest,
  mode: NamingMode,
): CreateRequest | undefined {
  if (mode === "paseo") return;
  if (request.title?.trim()) return;
  if (request.firstAgentContext === undefined) return;
  const { firstAgentContext: _, ...rest } = request;
  // There is no branch or folder of the user's own to fall back on.
  return request.source?.kind === scratchSource
    ? { ...rest, title: scratchTitle() }
    : rest;
}

export function watchNaming(server: PluginServerContext) {
  const settings = server.registerSettings(namingSettings);
  return server.addHook("workspace.create.before", async ({ request }) => {
    const state = await settings.read().catch(() => null);
    const mode = state?.status === "ready" ? state.values.workspace : "own";
    return namedRequest(request, mode);
  });
}
