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
const periodInput = z.object({ days: z.enum(periods) });
const flow = z.object({
  previous: count.nullable(),
  trend: z.array(count).nullable(),
  cohort: z.object({ merged: count, open: count, closed: count }).nullable(),
  waiting: z.object({ recent: count, week: count, older: count }).nullable(),
});
export type Flow = z.infer<typeof flow>;
export const outcomes = defineRpc({
  name: "github.outcomes",
  input: periodInput.extend({ refresh: z.boolean().optional() }),
  output: z.discriminatedUnion("status", [
    z.object({
      status: z.literal("ready"),
      login: z.string().min(1),
      asOf: z.number(),
      commits: activity.nullable(),
      opened: activity,
      merged: activity,
      issues: activity,
      flow,
    }),
    z.object({ status: z.enum(["missing", "login", "failed"]) }),
  ]),
});
export type Outcomes = RpcOutput<typeof outcomes>;
export type Report = Extract<Outcomes, { status: "ready" }>;

// Only aggregate timings leave the server. A second call keeps the main
// report usable while GitHub pages through the time stamps of merged PRs.
export const timings = defineRpc({
  name: "github.timings",
  input: periodInput.extend({ asOf: z.number() }),
  output: z
    .object({
      medianSeconds: z.number().nonnegative(),
      underHour: count,
      oneTo24Hours: count,
      longer: count,
    })
    .nullable(),
});
export type Timings = RpcOutput<typeof timings>;
