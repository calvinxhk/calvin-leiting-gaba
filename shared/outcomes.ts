import { defineRpc, type RpcOutput } from "@getpaseo/plugin";
import { z } from "zod";

export const periods = ["7", "30", "90"] as const;
export type Period = (typeof periods)[number];
const count = z.number().int().nonnegative();
const activity = z.object({
  total: count,
  breakdown: z.object({ public: count, private: count }).nullable(),
});
export type ActivityCount = z.infer<typeof activity>;
export const outcomes = defineRpc({
  name: "github.outcomes",
  input: z.object({ days: z.enum(periods), refresh: z.boolean().optional() }),
  output: z.discriminatedUnion("status", [
    z.object({
      status: z.literal("ready"),
      login: z.string().min(1),
      asOf: z.number(),
      commits: activity.nullable(),
      opened: activity,
      merged: activity,
      issues: activity,
    }),
    z.object({ status: z.enum(["missing", "login", "failed"]) }),
  ]),
});
export type Outcomes = RpcOutput<typeof outcomes>;
