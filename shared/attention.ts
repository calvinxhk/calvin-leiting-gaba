import {
  defineRpc,
  defineSettings,
  defineSubscription,
} from "@getpaseo/plugin";
import { z } from "zod";

const cue = z.enum(["question", "confirm", "error"]);
export type Cue = z.infer<typeof cue>;

export const phrases: Record<Cue, string> = {
  question: "有个问题，等你回答。",
  confirm: "有个操作，需要你确认。",
  error: "有个任务出错了。",
};

export const alertSettings = defineSettings({
  id: "attention",
  scope: "host",
  version: 1,
  schema: z.object({ voice: z.boolean().default(true) }),
});

// Live only. No history, chat text, tool arguments, or audio crosses this channel.
export const voiceEvents = defineSubscription({
  name: "attention.voice",
  input: z.object({}),
  event: z.object({ cue }),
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
