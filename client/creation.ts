import type { getPaseoClient } from "@getpaseo/plugin/client";
import type { A, Host, W } from "./model";

type ClientForHost = typeof getPaseoClient;
type Snapshot = Awaited<
  ReturnType<ReturnType<ClientForHost>["providers"]["snapshot"]>
>;
export type ProjectLocation = {
  ref: NonNullable<W["project"]>;
  name: string;
  root: string;
};

// Resolve against live snapshots each time. Never choose a different host or
// checkout just because it has the same display name or directory.
export function resolveWorkspace(
  target: W,
  hosts: readonly Host[],
  workspaces: W[],
  scope: string,
) {
  if (
    target.pending ||
    !target.directory ||
    (scope && target.ref.hostId !== scope)
  )
    return;
  if (
    !hosts.some(
      (host) => host.serverId === target.ref.hostId && host.status === "online",
    )
  )
    return;
  return workspaces.find(
    (workspace) =>
      !workspace.pending &&
      !workspace.background &&
      workspace.ref.hostId === target.ref.hostId &&
      workspace.ref.id === target.ref.id &&
      workspace.ref.key === target.ref.key &&
      workspace.directory === target.directory &&
      workspace.project?.id === target.project?.id,
  );
}

// Paseo's app respells a Windows path for its lists ("D:/work"), while a host
// asked directly answers in its own spelling ("d:\work\"). Read both the way
// the app does before comparing them.
export function workspacePath(path: string | null | undefined) {
  if (typeof path !== "string" || !path.trim()) return "";
  if (
    /^[A-Za-z]:[\\/]/.test(path) ||
    /^[\\/]{2}\?[\\/]/.test(path) ||
    /^[\\/]{2}[^\\/]+[\\/][^\\/]+/.test(path)
  ) {
    let text = path.replace(/\\/g, "/");
    const long = /^\/\/\?\/UNC\/([^/]+)\/([^/]+)(?:\/(.*))?$/i.exec(text);
    if (long)
      text =
        "//" +
        long[1] +
        "/" +
        long[2] +
        (long[3] === undefined ? "" : "/" + long[3]);
    else if (/^\/\/\?\/[A-Za-z]:\//.test(text)) text = text.slice(4);
    const drive = /^([A-Za-z]):\/(.*)$/.exec(text);
    if (drive)
      return drive[1]!.toUpperCase() + ":/" + drive[2]!.replace(/\/+$/, "");
    const share = /^\/\/([^/]+)\/([^/]+)(?:\/(.*))?$/.exec(text);
    if (share) {
      const rest = (share[3] ?? "").replace(/\/+$/, "");
      return "//" + share[1] + "/" + share[2] + (rest ? "/" + rest : "");
    }
  }
  return path === "/" ? path : path.replace(/\/+$/, "") || "/";
}

export function projectLocations(workspaces: W[]) {
  const locations = new Map<string, ProjectLocation>();
  for (const workspace of workspaces) {
    const ref = workspace.project;
    if (workspace.pending || !ref?.id || ref.hostId !== workspace.ref.hostId)
      continue;
    const key = JSON.stringify([ref.hostId, ref.id]);
    if (!locations.has(key))
      locations.set(key, {
        ref,
        name: workspace.projectDisplayName,
        root: workspace.projectRootPath,
      });
  }
  return [...locations.values()];
}

export function selectableModels(snapshot: Snapshot) {
  return snapshot.entries.flatMap((entry) => {
    if (entry.status !== "ready" || entry.enabled === false) return [];
    const models = (entry.models ?? []).filter(
      (model) =>
        model.id &&
        model.isSelectable !== false &&
        (!entry.shownModels?.length || entry.shownModels.includes(model.id)),
    );
    if (!models.length) return [];
    return [
      {
        id: entry.provider,
        label: entry.label || entry.provider,
        models,
        modes: (entry.modes ?? []).filter((mode) => mode.id),
        defaultModeId: entry.defaultModeId,
      },
    ];
  });
}
export type Catalog = ReturnType<typeof selectableModels>;

export async function loadModels(workspace: W, clientForHost: ClientForHost) {
  const providers = clientForHost(workspace.ref.hostId).providers;
  const options = { cwd: workspace.directory };
  let snapshot = await providers.snapshot(options);
  if (
    !snapshot.entries.length ||
    snapshot.entries.some((entry) => entry.status === "loading")
  )
    snapshot = await providers.waitForReady({ ...options, timeoutMs: 20000 });
  return selectableModels(snapshot);
}

export type Draft = {
  provider: string;
  model: string;
  thinking: string;
  modeId?: string;
  title: string;
  prompt: string;
};

export async function createSession(
  target: W,
  catalog: Catalog,
  draft: Draft,
  requestKey: string,
  clientForHost: ClientForHost,
) {
  const provider = catalog.find((option) => option.id === draft.provider);
  const model = provider?.models.find((option) => option.id === draft.model);
  if (
    !provider ||
    !model ||
    (draft.thinking &&
      !model.thinkingOptions?.some((option) => option.id === draft.thinking))
  )
    throw Error("模型或思考强度已不可用，请重新选择。");
  if (draft.modeId && !provider.modes.some((mode) => mode.id === draft.modeId))
    throw Error("权限模式已不可用，请重新选择。");
  const workspace = clientForHost(target.ref.hostId).workspaces.ref(
    target.ref.id,
  );
  const current = await workspace.refresh();
  if (
    target.pending ||
    !current?.workspaceDirectory ||
    workspacePath(current.workspaceDirectory) !==
      workspacePath(target.directory)
  )
    throw Error("工作区目录已变化，请重新打开。");
  const agent = await workspace.agents.create({
    idempotencyKey: requestKey,
    config: {
      provider: provider.id + "/" + model.id,
      ...(draft.modeId ? { modeId: draft.modeId } : {}),
      ...(draft.thinking ? { thinkingOptionId: draft.thinking } : {}),
    },
    ...(draft.title.trim() ? { title: draft.title.trim() } : {}),
    ...(draft.prompt.trim() ? { prompt: draft.prompt.trim() } : {}),
  });
  return agent.id;
}

export function createdAgent(agents: A[], target: W, id: string) {
  return agents.find(
    (agent) =>
      agent.ref.id === id &&
      agent.ref.hostId === target.ref.hostId &&
      agent.workspace.hostId === target.ref.hostId &&
      agent.workspace.id === target.ref.id,
  );
}
