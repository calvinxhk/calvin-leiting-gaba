import React from "react";
import { Text, View } from "react-native";
import { z } from "zod";
import type {
  PluginClientContext,
  PluginTimelineItemProps,
} from "@getpaseo/plugin/client";
import { Icon, Markdown } from "@getpaseo/plugin/client/ui";
import { codexMessage } from "./codex-message";
import { mediaLinks } from "./media-links";
import { mediaCard } from "./media-player";
import { sizesFor } from "./design";

const citationKind = "codex-file-citation";
const browserKind = "browser-complete";
const mediaKindName = "local-media";
const version = 1;
const markdownSchema = z.object({ markdown: z.string() });
const browserSchema = z.object({ title: z.string() });
const mediaSchema = z.object({ source: z.string() });

function MessageBody({
  item,
}: PluginTimelineItemProps<z.infer<typeof markdownSchema>>) {
  return <Markdown>{item.data.markdown}</Markdown>;
}

function BrowserComplete({
  item,
  theme,
  layout,
}: PluginTimelineItemProps<z.infer<typeof browserSchema>>) {
  // The minimum supported SDK (0.20.2) predates host font size tokens.
  const {
    colors,
    fontSize,
  }: typeof theme & {
    fontSize?: { base: number; sm: number };
  } = theme;
  const sizes = sizesFor(layout);
  const size = fontSize?.base ?? sizes.title;
  const lineHeight = Math.ceil(size * 1.5);
  return (
    <View style={{ flexDirection: "row", gap: 8, paddingVertical: 3 }}>
      <View style={{ height: lineHeight, justifyContent: "center" }}>
        <Icon name="CircleCheck" size={size + 2} color={colors.statusSuccess} />
      </View>
      <View
        style={{
          flex: 1,
          minWidth: 0,
          flexDirection: layout.compact ? "column" : "row",
          gap: layout.compact ? 2 : 10,
        }}
      >
        <Text
          style={{
            color: colors.foregroundMuted,
            fontSize: fontSize?.sm ?? sizes.control,
            lineHeight,
            fontWeight: "500",
          }}
        >
          浏览器操作完成
        </Text>
        <Text
          selectable
          style={{
            color: colors.foreground,
            fontSize: size,
            lineHeight,
            flexShrink: 1,
            minWidth: 0,
          }}
        >
          {item.data.title}
        </Text>
      </View>
    </View>
  );
}

export function installCodexMessages(client: PluginClientContext) {
  const removeMarkdown = client.addTimelineRenderer({
    kind: citationKind,
    version,
    schema: markdownSchema,
    Component: MessageBody,
  });
  const removeBrowser = client.addTimelineRenderer({
    kind: browserKind,
    version,
    schema: browserSchema,
    Component: BrowserComplete,
  });
  const removeMedia = client.addTimelineRenderer({
    kind: mediaKindName,
    version,
    schema: mediaSchema,
    Component: mediaCard(client),
  });
  const removeTransformer = client.addTimelineTransformer({
    id: citationKind,
    query: { itemType: "assistant_message" },
    transform: ({ item, phase }) => {
      const parts = codexMessage(item.text, phase);
      // An address may still be arriving while the reply streams.
      const media =
        phase === "complete"
          ? mediaLinks(
              parts
                ? parts
                    .map((part) => ("markdown" in part ? part.markdown : ""))
                    .join("\n\n")
                : item.text,
            )
          : [];
      if (!parts && !media.length) return undefined;
      return {
        items: [
          ...(parts ?? [{ markdown: item.text }]).map((data) => ({
            type: "plugin" as const,
            kind: "title" in data ? browserKind : citationKind,
            version,
            data,
          })),
          ...media.map((source) => ({
            type: "plugin" as const,
            id: "media-" + source,
            kind: mediaKindName,
            version,
            data: { source },
          })),
        ],
      };
    },
  });
  return () => {
    removeTransformer();
    removeMedia();
    removeBrowser();
    removeMarkdown();
  };
}
