import { execCommand, type PluginServerContext } from "@getpaseo/plugin/server";
import { watchAttention } from "./server/attention";
import { createOutcomes } from "./server/outcomes";
import { serveMedia } from "./server/media";
import { watchNaming } from "./server/naming";
import { outcomes, timings } from "./shared/outcomes";

export default function contribute(server: PluginServerContext) {
  const github = createOutcomes((args) =>
    execCommand("gh", args, {
      shell: false,
      timeout: 12_000,
      maxBuffer: 128 * 1024,
    }),
  );
  server.handle(outcomes, github.read);
  server.handle(timings, github.timing);
  serveMedia(server);
  const stopNaming = watchNaming(server);
  const stopAttention = watchAttention(server);
  return async () => {
    stopNaming();
    await stopAttention();
  };
}
