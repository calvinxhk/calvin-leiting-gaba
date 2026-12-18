import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

// How a workspace gets its name when whoever creates it gives none.
// "own": the first message names only the session; the workspace keeps
// Paseo's plain name (its branch or folder) until the user renames it.
// "paseo": Paseo's default, which names the workspace and its branch after
// the first message.
export const namingModes = ["own", "paseo"] as const;
export type NamingMode = (typeof namingModes)[number];

export const namingSettings = defineSettings({
  id: "naming",
  scope: "host",
  version: 1,
  schema: z.object({ workspace: z.enum(namingModes).default("own") }),
});
