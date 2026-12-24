import type { A, Config, W } from "./model";

type ClientForHost = (hostId: string) => {
  workspaces: {
    ref(id: string): {
      setTitle(title: string | null): Promise<{ title: string | null }>;
    };
  };
};

export const titleLimit = 80;

// One line, trimmed. A pasted prompt often carries line breaks.
export function cleanTitle(value: string, limit = titleLimit) {
  return value.replace(/\s+/g, " ").trim().slice(0, limit);
}

// Renames on the workspace's own host, so every client sees the new title.
// An empty title hands the name back to Paseo's default.
export async function renameWorkspace(
  ref: W["ref"],
  title: string,
  clientForHost: ClientForHost,
) {
  const next = cleanTitle(title) || null;
  const result = await clientForHost(ref.hostId)
    .workspaces.ref(ref.id)
    .setTitle(next);
  return result.title;
}

type HostCommands = (hostId: string) => {
  terminals: {
    create(options: {
      workspaceId: string;
      name: string;
      command: string;
      args: string[];
    }): Promise<{ kill(): Promise<void> }>;
  };
  agents: {
    ref(id: string): {
      refresh(): Promise<{ agent: { title?: string | null } } | null>;
    };
  };
  workspaces: {
    ref(id: string): {
      refresh(): Promise<{ projectDisplayName?: string | null } | null>;
    };
  };
};

export const sessionTitleLimit = 200;
const patience = 10_000;
const step = 200;

// The plugin API can rename a workspace, but not a session or a project.
// Paseo puts its own CLI on the PATH of every terminal, so a short-lived one
// on the owning host does it, remote hosts included. The arguments never pass
// through a shell, and only the host's own answer counts as success.
async function runOnHost(
  client: ReturnType<HostCommands>,
  workspaceId: string,
  args: string[],
  done: () => Promise<boolean>,
) {
  const terminal = await client.terminals.create({
    workspaceId,
    name: "重命名",
    command: "paseo",
    args,
  });
  const deadline = Date.now() + patience;
  let applied = false;
  while (!applied && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, step));
    applied = await done().catch(() => false);
  }
  if (applied) return;
  // It closes by itself once the command ends. This one is stuck.
  await terminal.kill().catch(() => {});
  throw Error("主机没有确认新名称");
}

export async function renameSession(
  ref: A["ref"],
  workspaceId: string,
  title: string,
  clientForHost: HostCommands,
) {
  const next = cleanTitle(title, sessionTitleLimit);
  if (!next) throw Error("名称不能为空");
  const client = clientForHost(ref.hostId);
  await runOnHost(
    client,
    workspaceId,
    ["agent", "update", ref.id, "--name=" + next],
    async () =>
      (await client.agents.ref(ref.id).refresh())?.agent.title === next,
  );
  return next;
}

// A project row can stand for same-named projects on several hosts, and for
// workspaces grouped by hand. Each host renames its own project, and hand-made
// groups live in this device's settings.
export function projectRename(workspaces: readonly W[], config: Config) {
  const grouped = workspaces.filter((w) => config.mapping[w.ref.key]?.trim());
  const projects = new Map<string, { projectId: string; ref: W["ref"] }>();
  for (const w of workspaces) {
    if (grouped.includes(w) || w.pending || !w.project?.id) continue;
    projects.set(JSON.stringify([w.ref.hostId, w.project.id]), {
      projectId: w.project.id,
      ref: w.ref,
    });
  }
  return { grouped, projects: [...projects.values()] };
}

export async function renameProject(
  { projectId, ref }: { projectId: string; ref: W["ref"] },
  title: string,
  clientForHost: HostCommands,
) {
  const client = clientForHost(ref.hostId);
  await runOnHost(
    client,
    ref.id,
    ["project", "rename", projectId, "--", title],
    async () =>
      (await client.workspaces.ref(ref.id).refresh())?.projectDisplayName ===
      title,
  );
}

// Order, folds, visibility and creators are saved under the project's name.
// Copy them to the new name, so the row stays as it was. The old entries stay
// for a host that is offline or outside this rename.
export function carryProject(
  config: Config,
  from: string,
  to: string,
  grouped: readonly W[] = [],
): Config {
  const quoted = JSON.stringify(from);
  const heads = ["[" + quoted, '["collection",' + quoted];
  const moved = (key: string) => {
    for (const head of heads) {
      const at = key.indexOf(head);
      const end = at + head.length;
      if (
        (at === 0 ||
          (at > 0 && /^(sessions|workspaces|t):$/.test(key.slice(0, at)))) &&
        (key[end] === "]" || key[end] === ",")
      )
        return (
          key.slice(0, end - quoted.length) +
          JSON.stringify(to) +
          key.slice(end)
        );
    }
  };
  function copy<T>(record: Record<string, T>) {
    const next = { ...record };
    for (const [key, value] of Object.entries(record)) {
      const target = moved(key);
      if (target && !(target in record)) next[target] = value;
    }
    return next;
  }
  const manual = Object.fromEntries(
    Object.entries(copy(config.manual)).map(([key, list]) => [
      key,
      list.flatMap((item) => {
        const target = moved(item);
        return target && !list.includes(target) ? [target, item] : [item];
      }),
    ]),
  );
  const mapping = { ...config.mapping };
  for (const w of grouped) mapping[w.ref.key] = to;
  return {
    ...config,
    mapping,
    manual,
    fold: copy(config.fold),
    rowFields: copy(config.rowFields),
    projectVisibility: copy(config.projectVisibility),
    projectCreators: copy(config.projectCreators),
  };
}
