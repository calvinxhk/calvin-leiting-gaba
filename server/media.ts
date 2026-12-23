import { open, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  loopbackUrl,
  mediaChunk,
  mediaInfo,
  mediaLimit,
  mediaRead,
  mediaType,
  pageLimit,
} from "../shared/media";

// React Native's global types hide this Node method.
const timeout = (ms: number) =>
  (AbortSignal as unknown as { timeout(ms: number): AbortSignal }).timeout(ms);

type Folder = () => Promise<string | null | undefined>;

// A message can write a path raw or percent-encoded, so try both. The real
// file must be media too: a link named clip.mp4 cannot expose anything else.
export async function mediaFile(source: string, folder: Folder) {
  const names = new Set<string>();
  if (/^file:/i.test(source)) {
    try {
      names.add(fileURLToPath(source));
    } catch {
      // Not a local file URL. The raw spelling below may still exist.
    }
    names.add(source.replace(/^file:\/\/(localhost)?/i, ""));
  } else {
    names.add(source);
    try {
      names.add(decodeURIComponent(source));
    } catch {
      // A plain percent sign in the name.
    }
  }
  for (const name of names) {
    let path = name.replace(/^~(?=[\\/])/, homedir());
    if (!isAbsolute(path)) {
      const base = await folder();
      if (!base) continue;
      path = resolve(base, path);
    }
    try {
      const real = await realpath(path);
      const type = mediaType(real);
      const info = await stat(real);
      if (type && info.isFile() && info.size > 0)
        return { path: real, name: basename(path), type, info };
    } catch {
      // Missing or unreadable under this spelling.
    }
  }
}

async function page(url: URL, method: "HEAD" | "GET") {
  // A redirect could lead off this machine.
  const response = await fetch(url, {
    method,
    redirect: "error",
    signal: timeout(method === "HEAD" ? 4000 : 60_000),
  });
  const declared = response.headers.get("content-type")?.split(";")[0].trim();
  const type = /^(video|audio)\//i.test(declared ?? "")
    ? declared!
    : !declared || /octet-stream|application\/(ogg|mp4)/i.test(declared)
      ? mediaType(url.pathname)
      : undefined;
  if (!response.ok || !type) {
    await response.body?.cancel();
    return;
  }
  return { response, type };
}

export async function describeMedia(source: string, folder: Folder) {
  const url = loopbackUrl(source);
  if (url) {
    // Small dev servers may not answer HEAD.
    const found =
      (await page(url, "HEAD").catch(() => undefined)) ??
      (await page(url, "GET").catch(() => undefined));
    if (!found) return null;
    const { headers, body } = found.response;
    await body?.cancel();
    const size = Number(headers.get("content-length"));
    let name = url.pathname.split("/").pop() ?? "";
    try {
      name = decodeURIComponent(name);
    } catch {
      // Keep the address as written.
    }
    return {
      name,
      type: found.type,
      size: size > 0 ? size : null,
      stamp: headers.get("etag") ?? headers.get("last-modified") ?? "",
    };
  }
  if (/^https?:/i.test(source)) return null;
  const file = await mediaFile(source, folder);
  return file
    ? {
        name: file.name,
        type: file.type,
        size: file.info.size,
        stamp: String(file.info.mtimeMs),
      }
    : null;
}

export async function readMedia(
  source: string,
  offset: number,
  folder: Folder,
): Promise<Uint8Array> {
  const url = loopbackUrl(source);
  if (url) {
    if (offset) return new Uint8Array();
    const found = await page(url, "GET");
    if (!found?.response.body) throw Error("读取失败");
    const parts: Uint8Array[] = [];
    let size = 0;
    for await (const part of found.response.body) {
      size += part.byteLength;
      // Leaving the loop cancels the download.
      if (size > pageLimit) throw Error("文件过大");
      parts.push(part);
    }
    return Buffer.concat(parts);
  }
  const file = /^https?:/i.test(source)
    ? undefined
    : await mediaFile(source, folder);
  if (!file) throw Error("文件不存在");
  if (file.info.size > mediaLimit) throw Error("文件过大");
  const handle = await open(file.path, "r");
  try {
    const buffer = Buffer.alloc(
      Math.max(0, Math.min(mediaChunk, file.info.size - offset)),
    );
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, offset);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

export function serveMedia(server: PluginServerContext) {
  type Context = Parameters<Parameters<typeof server.handle>[1]>[1];
  // Relative paths start from the session's own folder.
  const folder =
    (agentId: string, { paseo }: Context): Folder =>
    async () =>
      (await paseo.agents.ref(agentId).refresh())?.agent.cwd;
  server.handle(mediaInfo, ({ agentId, source }, context) =>
    describeMedia(source, folder(agentId, context)),
  );
  server.handle(mediaRead, ({ agentId, source, offset }, context) =>
    readMedia(source, offset, folder(agentId, context)),
  );
}
