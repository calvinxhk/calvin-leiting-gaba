import { execCommand, type PluginServerContext } from "@getpaseo/plugin/server";
import { watchAttention } from "./server/attention";
import { createOutcomes } from "./server/outcomes";
import { watchNaming } from "./server/naming";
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
  const stopNaming = watchNaming(server);
  const stopAttention = watchAttention(server);
  return async () => {
    stopNaming();
    await stopAttention();
  };
}
