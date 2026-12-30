import type { getPaseoClient, ProjectRef } from "@getpaseo/plugin/client";
import type { A, Config, W } from "./model";

type ClientForHost = typeof getPaseoClient;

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

export const sessionTitleLimit = 200;

// Use the signed-in client's permissions on the target host. Never retry a
// rejected rename through a terminal, which may run under a different account.
export async function renameSession(
  ref: A["ref"],
  title: string,
  clientForHost: ClientForHost,
) {
  const next = cleanTitle(title, sessionTitleLimit);
  if (!next) throw Error("名称不能为空");
  const agent = clientForHost(ref.hostId).agents.ref(ref.id);
  if (!agent.update) throw Error("会话改名需要 Paseo 客户端 0.23 或以上版本");
  await agent.update({ title: next });
  return next;
}

// A project row can stand for same-named projects on several hosts, and for
// workspaces grouped by hand. Each host renames its own project, and hand-made
// groups live in this device's settings.
export function projectRename(workspaces: readonly W[], config: Config) {
  const grouped: W[] = [];
  const projects = new Map<string, ProjectRef>();
  for (const w of workspaces) {
    if (config.mapping[w.ref.key]?.trim()) grouped.push(w);
    else if (!w.pending && w.project?.id && w.project.hostId === w.ref.hostId)
      projects.set(w.project.key, w.project);
  }
  return { grouped, projects: [...projects.values()] };
}

export async function renameProject(
  ref: ProjectRef,
  title: string,
  clientForHost: ClientForHost,
) {
  const next = cleanTitle(title);
  if (!next) throw Error("名称不能为空");
  const { projects } = clientForHost(ref.hostId);
  if (!projects?.rename)
    throw Error("项目改名需要 Paseo 客户端 0.23 或以上版本");
  const { customName } = await projects.rename(ref.id, next);
  if (customName !== next) throw Error("主机没有确认新名称");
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
