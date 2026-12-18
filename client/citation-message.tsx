import React from "react";
import { z } from "zod";
import type {
  PluginClientContext,
  PluginTimelineItemProps,
} from "@getpaseo/plugin/client";
import { Markdown } from "@getpaseo/plugin/client/ui";
import { hasCitation, renderCitations } from "./citations";

const kind = "codex-file-citation";
const version = 1;
const schema = z.object({ markdown: z.string() });

function CitedMessage({
  item,
}: PluginTimelineItemProps<z.infer<typeof schema>>) {
  return <Markdown>{item.data.markdown}</Markdown>;
}

// Only assistant replies that carry a Codex file citation are redrawn. Every
// other message keeps Paseo's own renderer.
export function installCitations(client: PluginClientContext) {
  const removeRenderer = client.addTimelineRenderer({
    kind,
    version,
    schema,
    Component: CitedMessage,
  });
  const removeTransformer = client.addTimelineTransformer({
    id: kind,
    query: { itemType: "assistant_message" },
    transform: ({ item, phase }) =>
      hasCitation(item.text)
        ? {
            items: [
              {
                type: "plugin",
                kind,
                version,
                data: { markdown: renderCitations(item.text, phase) },
              },
            ],
          }
        : undefined,
  });
  return () => {
    removeTransformer();
    removeRenderer();
  };
}
