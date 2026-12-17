import { execCommand, type PluginServerContext } from "@getpaseo/plugin/server";
import { watchAttention } from "./server/attention";
import { createOutcomes } from "./server/outcomes";
import { outcomes } from "./shared/outcomes";

export default function contribute(server: PluginServerContext) {
  server.handle(
    outcomes,
    createOutcomes((args) =>
      execCommand("gh", args, {
        shell: false,
        timeout: 12_000,
        maxBuffer: 64 * 1024,
      }),
    ),
  );
  return watchAttention(server);
}
