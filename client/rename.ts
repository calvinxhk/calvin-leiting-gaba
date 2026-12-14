import type { W } from "./model";

type ClientForHost = (hostId: string) => {
  workspaces: {
    ref(id: string): {
      setTitle(title: string | null): Promise<{ title: string | null }>;
    };
  };
};

export const titleLimit = 80;

// One line, trimmed. A pasted prompt often carries line breaks.
export function cleanTitle(value: string) {
  return value.replace(/\s+/g, " ").trim().slice(0, titleLimit);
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
