import type { getPaseoClient } from "@getpaseo/plugin/client";
import type { A, Host, W } from "./model";
import { cleanTitle } from "./rename";
import { scratchSource, scratchTitle } from "../shared/scratch";

type ClientForHost = typeof getPaseoClient;
type Snapshot = Awaited<
  ReturnType<ReturnType<ClientForHost>["providers"]["snapshot"]>
>;
export type ProjectLocation = {
  ref: NonNullable<W["project"]>;
  name: string;
  root: string;
  // False only when the host says the project is not a git repository.
  worktrees: boolean;
};

// Resolve against live snapshots each time. Never choose a different host or
// checkout just because it has the same display name or directory.
export function resolveWorkspace(
  target: W,
  hosts: readonly Host[],
  workspaces: W[],
  // The hosts in view. None chosen means every host.
  scopes: readonly string[],
) {
  if (
    target.pending ||
    !target.directory ||
    (scopes.length && !scopes.includes(target.ref.hostId))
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
        name: workspace.projectDisplayName ?? "",
        root: workspace.projectRootPath ?? "",
        worktrees:
          workspace.projectKind !== "non_git" &&
          workspace.projectKind !== "directory",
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

export async function loadModels(
  hostId: string,
  // Absent before the session has a folder.
  directory: string | undefined,
  clientForHost: ClientForHost,
) {
  const providers = clientForHost(hostId).providers;
  const options = directory ? { cwd: directory } : {};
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

// What the host needs to start the draft, checked against what it offers.
function sessionRequest(catalog: Catalog, draft: Draft, requestKey: string) {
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
  return {
    idempotencyKey: requestKey,
    config: {
      provider: provider.id + "/" + model.id,
      ...(draft.modeId ? { modeId: draft.modeId } : {}),
      ...(draft.thinking ? { thinkingOptionId: draft.thinking } : {}),
    },
    ...(draft.title.trim() ? { title: draft.title.trim() } : {}),
    ...(draft.prompt.trim() ? { prompt: draft.prompt.trim() } : {}),
  };
}

export async function createSession(
  target: W,
  catalog: Catalog,
  draft: Draft,
  requestKey: string,
  clientForHost: ClientForHost,
) {
  const request = sessionRequest(catalog, draft, requestKey);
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
  return (await workspace.agents.create(request)).id;
}

// The hosts a session can start on with no project chosen.
export function scratchHosts(
  hosts: readonly Host[],
  scopes: readonly string[],
) {
  return hosts.filter(
    (host) =>
      host.status === "online" &&
      (!scopes.length || scopes.includes(host.serverId)),
  );
}

// Every workspace here was started from scratch, so there is no project to
// add another workspace to.
export function projectless(workspaces: readonly W[]) {
  return (
    workspaces.length > 0 &&
    workspaces.every((workspace) => workspace.project === null)
  );
}

export async function createScratchWorkspace(
  hostId: string,
  title: string,
  requestKey: string,
  clientForHost: ClientForHost,
) {
  type Source = Parameters<
    ReturnType<ClientForHost>["workspaces"]["create"]
  >[0]["source"];
  try {
    const workspace = await clientForHost(hostId).workspaces.create({
      idempotencyKey: requestKey,
      title: cleanTitle(title) || scratchTitle(),
      // The bundled SDK types predate Paseo 0.22.
      source: { kind: scratchSource } as unknown as Source,
    });
    return workspace.id;
  } catch (reason) {
    // The app refuses for an older host, or that host rejects the request.
    if (
      reason instanceof Error &&
      /projectless|managed_directory|discriminator/i.test(reason.message)
    )
      throw Error("这台主机需要 Paseo 0.22 或更高版本");
    throw reason;
  }
}

// The host has only just made the folder, so there is no earlier directory
// to hold it against.
export async function createScratchSession(
  hostId: string,
  workspaceId: string,
  catalog: Catalog,
  draft: Draft,
  requestKey: string,
  clientForHost: ClientForHost,
) {
  const request = sessionRequest(catalog, draft, requestKey);
  const workspace = clientForHost(hostId).workspaces.ref(workspaceId);
  await workspace.refresh();
  return (await workspace.agents.create(request)).id;
}

export function createdAgent(
  agents: A[],
  target: { ref: Pick<W["ref"], "hostId" | "id"> },
  id: string,
) {
  return agents.find(
    (agent) =>
      agent.ref.id === id &&
      agent.ref.hostId === target.ref.hostId &&
      agent.workspace.hostId === target.ref.hostId &&
      agent.workspace.id === target.ref.id,
  );
}

// A workspace is a line of work that outlives its first session, like a
// version, a module or a person's branch. The user names it here; the first
// message of a session only ever names that session.
export type WorkspaceDraft = {
  title: string;
  mode: "worktree" | "directory";
  branch: string;
  base: string;
};

// A branch name suggested from the workspace's name. Names with no Latin
// letters or digits suggest nothing, and the user types the branch.
export function branchFromTitle(title: string) {
  return title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9._/-]+/g, "-")
    .replace(/\/{2,}/g, "/")
    .replace(/\.{2,}/g, ".")
    .replace(/-{2,}/g, "-")
    .replace(/(^|\/)[-.]+/g, "$1")
    .replace(/[-./]+$/g, "")
    .replace(/\.lock$/g, "")
    .slice(0, 60)
    .replace(/[-./]+$/g, "");
}

// The rules git applies to a branch name, said in the words the form uses.
export function branchProblem(branch: string) {
  const name = branch.trim();
  if (!name) return "请填写新分支名";
  if (/[\s~^:?*[\\\u0000-\u001f\u007f]/.test(name) || name.includes("@{"))
    return "分支名不能含空格或 ~ ^ : ? * [ \\";
  if (name === "@" || /^[-/]|\/$|\.$|\.lock$|\.\.|\/\/|(^|\/)\./.test(name))
    return "分支名的开头、结尾或斜杠两侧不合规";
  return "";
}

export function workspaceProblem(
  location: ProjectLocation,
  draft: WorkspaceDraft,
) {
  if (!cleanTitle(draft.title)) return "请填写工作区名称";
  if (draft.mode === "directory") return location.root ? "" : "项目目录未知";
  if (!location.worktrees) return "该项目不是 Git 仓库，只能使用项目目录";
  return branchProblem(draft.branch);
}

// Creates the workspace on the project's own host. The explicit title and
// branch keep Paseo from renaming either after the first session's prompt.
export async function createWorkspace(
  location: ProjectLocation,
  draft: WorkspaceDraft,
  requestKey: string,
  clientForHost: ClientForHost,
) {
  const problem = workspaceProblem(location, draft);
  if (problem) throw Error(problem);
  const base = draft.base.trim();
  const source =
    draft.mode === "worktree"
      ? {
          kind: "worktree" as const,
          projectId: location.ref.id,
          ...(location.root ? { cwd: location.root } : {}),
          action: "branch-off" as const,
          branchName: draft.branch.trim(),
          ...(base ? { refName: base } : {}),
        }
      : {
          kind: "directory" as const,
          projectId: location.ref.id,
          path: location.root,
        };
  const workspace = await clientForHost(location.ref.hostId).workspaces.create({
    idempotencyKey: requestKey,
    title: cleanTitle(draft.title),
    source,
  });
  return workspace.id;
}

export function createdWorkspace(workspaces: W[], hostId: string, id: string) {
  return workspaces.find(
    (workspace) =>
      !workspace.pending &&
      workspace.ref.hostId === hostId &&
      workspace.ref.id === id,
  );
}
