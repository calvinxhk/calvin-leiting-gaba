import React from "react";
import { Markdown } from "./icons";

// Offline counterpart of Paseo's first-match transform and schema check.
const transformers = new Map();
const renderers = new Map();
export const timelineHost = {
  addTimelineRenderer(renderer) {
    renderers.set(renderer.kind, renderer);
    return () => renderers.delete(renderer.kind);
  },
  addTimelineTransformer(transformer) {
    transformers.set(transformer.id, transformer);
    return () => transformers.delete(transformer.id);
  },
};

function Reply({ text, phase = "complete", ...props }) {
  const item = { type: "assistant_message", text };
  for (const transformer of transformers.values()) {
    if (transformer.query.itemType !== item.type) continue;
    const result = transformer.transform({ item, phase });
    if (!result) continue;
    return result.items.map((row, index) => {
      const { Component, schema } = renderers.get(row.kind);
      return (
        <Component
          key={index}
          {...props}
          item={{ ...row, data: schema.parse(row.data) }}
        />
      );
    });
  }
  return <Markdown>{text}</Markdown>;
}

export function Timeline({ params, ...props }) {
  const event = '::browser-complete{title="已核对手机横屏下的预览效果"}';
  return (
    <section
      aria-label="会话时间线"
      style={{ overflowY: "auto", padding: "24px 18px", lineHeight: 1.6 }}
    >
      <div
        style={{
          maxWidth: 720,
          margin: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 16,
          fontSize: 15,
        }}
      >
        <Reply
          {...props}
          text="我会上传预览图，再检查桌面和手机上的显示效果。"
        />
        <Reply
          {...props}
          text={
            '::browser-complete{title="Uploaded and verified preview images"}'
          }
        />
        <Reply
          {...props}
          text={
            '桌面预览已更新。\n::browser-complete{title="已检查窄屏下的图片说明、文件名换行和页面底部的返回按钮"}\n图片说明和返回按钮都能完整显示。'
          }
        />
        <Reply
          {...props}
          text={
            "片头在 [片头.webm](</demo/成片/片头.webm>)，配乐是 http://127.0.0.1:4173/bgm.wav 。\n旧文件 `/demo/损坏.mp3` 打不开，`/demo/已删除.mp4` 已经删掉。"
          }
        />
        <Reply
          {...props}
          phase={params.complete ? "complete" : "streaming"}
          text={
            "最后再检查横屏布局。\n" +
            (params.complete ? event : event.slice(0, -5))
          }
        />
      </div>
    </section>
  );
}
