import type { getPaseoClient } from "@getpaseo/plugin/client";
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

type ClientForHost = typeof getPaseoClient;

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

type ArchiveResult = Awaited<
  ReturnType<ReturnType<ClientForHost>["workspaces"]["archive"]>
>;
type Warning = NonNullable<ArchiveResult["warnings"]>[number];

function warningText({ message, code, params, plugin }: Warning) {
  if (plugin) return plugin.name + " · " + message;
  if (code === "agents.running" && typeof params?.count === "number")
    return "仍有 " + params.count + " 个会话在运行，归档会中断它们。";
  if (code === "directory.not_empty" && typeof params?.entries === "number")
    return "托管目录中有 " + params.entries + " 项内容，归档会永久删除它们。";
  return message;
}

// Never forced: a worktree with uncommitted changes stays on disk.
export async function archiveWorkspace(
  ref: W["ref"],
  clientForHost: ClientForHost,
) {
  if (pending.has(ref.key)) return false;
  setPending(ref.key, true);
  try {
    const result = await clientForHost(ref.hostId)
      .workspaces.ref(ref.id)
      .archive();
    if (result.warnings?.length)
      throw Error(result.warnings.map(warningText).join("\n"));
    if (result.error || !result.archivedAt)
      throw Error(result.error || "主机未确认归档");
    return true;
  } finally {
    setPending(ref.key, false);
  }
}
