import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

// The formats browsers can usually play. Anything else keeps its plain link.
const types = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  wav: "audio/wav",
  flac: "audio/flac",
  ogg: "audio/ogg",
  opus: "audio/ogg",
} as const;
export const mediaExtensions = Object.keys(types);

export function mediaType(path: string) {
  const extension = /[^/\\]\.([a-z0-9]+)$/i.exec(path)?.[1].toLowerCase();
  return extension && Object.hasOwn(types, extension)
    ? types[extension as keyof typeof types]
    : undefined;
}
export const mediaKind = (type: string) =>
  type.startsWith("video/") ? "video" : "audio";

// The daemon only ever fetches from its own machine.
export function loopbackUrl(source: string) {
  if (!/^https?:\/\//i.test(source)) return;
  try {
    const url = new URL(source);
    return /^(localhost|127(\.\d{1,3}){3}|\[::1\]|0\.0\.0\.0)$/i.test(
      url.hostname,
    )
      ? url
      : undefined;
  } catch {
    return;
  }
}

export const mediaLimit = 200 * 1024 * 1024;
// One RPC value may hold 100 MiB. A page that ignores ranges arrives whole.
export const pageLimit = 95 * 1024 * 1024;
export const mediaChunk = 2 * 1024 * 1024;

const target = z.object({
  agentId: z.string().min(1).max(256),
  source: z.string().min(1).max(4096),
});
export const mediaInfo = defineRpc({
  name: "media.info",
  input: target,
  // Null when there is nothing to play at that address.
  output: z
    .object({
      name: z.string(),
      type: z.string(),
      // Unknown when a local page does not say.
      size: z.number().nullable(),
      stamp: z.string(),
    })
    .nullable(),
});
export type MediaInfo = NonNullable<z.infer<typeof mediaInfo.output>>;
export const mediaRead = defineRpc({
  name: "media.read",
  input: target.extend({ offset: z.number().int().min(0) }),
  output: z.instanceof(Uint8Array),
});
