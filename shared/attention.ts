import {
  defineRpc,
  defineSettings,
  defineSubscription,
} from "@getpaseo/plugin";
import { z } from "zod";

const cue = z.enum(["question", "confirm", "error", "docked"]);
export type Cue = z.infer<typeof cue>;

export const phrases: Record<Cue, string> = {
  question: "有个问题，等你回答。",
  confirm: "有个操作，需要你确认。",
  error: "有个任务出错了。",
  docked: "有个会话已靠港。",
};

// How long a raised request must stay outstanding before it is announced.
// A delegated session's request goes to its waiting parent first, and Paseo
// holds it back for 20 seconds. Kept in sync with PERMISSION_NOTICE_GRACE_MS.
export const noticeDelay = { request: 4000, child: 20000 };

// The previous document had a single voice switch. Respect a saved mute
// until the first edit, then keep the two rows independent.
const preferences = z
  .object({
    voice: z.boolean().default(true),
    notify: z.boolean().default(true),
    dockVoice: z.boolean().optional(),
    dockNotify: z.boolean().default(true),
  })
  .transform(({ voice, dockVoice = voice, ...rest }) => ({
    ...rest,
    voice,
    dockVoice,
  }));
export type AlertPreferences = z.infer<typeof preferences>;

export const alertSettings = defineSettings({
  id: "attention",
  scope: "host",
  version: 1,
  schema: preferences,
});

// Live only. No history, chat text, tool arguments, or audio crosses this channel.
const liveAlert = z.object({
  cue,
  // The host the session runs on. Absent for the installation's own sessions.
  hostId: z.string().optional(),
  speak: z.boolean().default(true),
  hint: z.boolean().default(false),
});
export type LiveAlert = z.infer<typeof liveAlert>;
export const voiceEvents = defineSubscription({
  name: "attention.voice",
  input: z.object({}),
  event: liveAlert,
});

export const remoteAlert = defineRpc({
  name: "attention.remote",
  input: z.object({
    hostId: z.string().min(1).max(256),
    agentId: z.string().min(1).max(256),
    eventId: z.string().min(1).max(512),
    cue,
  }),
  output: z.object({}),
});
