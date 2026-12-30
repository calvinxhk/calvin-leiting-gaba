import React, { createElement, useEffect, useRef, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import type {
  PluginClientContext,
  PluginFilePanelProps,
  PluginTimelineItemProps,
} from "@getpaseo/plugin/client";
import {
  HtmlFrame,
  Icon,
  type HtmlFrameHandle,
} from "@getpaseo/plugin/client/ui";
import {
  mediaExtensions,
  mediaInfo,
  mediaKind,
  mediaLimit,
  mediaRead,
  mediaType,
  type MediaInfo,
} from "../shared/media";
import { panelPalette } from "./contrast";
import { sizesFor } from "./design";
import { base64, playerPage } from "./media-frame";

const MB = 1024 * 1024;
// A phone holds the file twice while handing it to the player.
const phoneLimit = 40 * MB;
// Small files are ready on sight. Larger ones wait to be asked for.
const eager = { video: 40 * MB, audio: 15 * MB };
const kept = 160 * MB;

export function fileSize(bytes: number) {
  return bytes < MB
    ? Math.max(1, Math.round(bytes / 1024)) + " KB"
    : (bytes / MB).toFixed(bytes < 10 * MB ? 1 : 0) + " MB";
}

// The chat unmounts rows that scroll away. Keep recent files so coming back
// does not fetch them again.
const recent = new Map<string, Uint8Array>();
function remember(key: string, bytes: Uint8Array) {
  recent.delete(key);
  recent.set(key, bytes);
  let total = 0;
  for (const value of recent.values()) total += value.byteLength;
  for (const [old, value] of recent) {
    if (total <= kept || old === key) break;
    recent.delete(old);
    total -= value.byteLength;
  }
}

export async function download(
  read: (offset: number) => Promise<Uint8Array>,
  size: number | null,
  current: () => boolean,
  progress: (done: number) => void,
) {
  const parts: Uint8Array[] = [];
  let offset = 0;
  while (size === null ? !parts.length : offset < size) {
    const part = await read(offset);
    if (!current()) return;
    if (!part.byteLength) break;
    parts.push(part);
    offset += part.byteLength;
    progress(offset);
  }
  if (!offset) throw Error("读取失败");
  const bytes = new Uint8Array(offset);
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.byteLength;
  }
  return bytes;
}

function PhonePlayer({ bytes, type, dark, fail }: PlayerProps) {
  const frame = useRef<HtmlFrameHandle>(null);
  const kind = mediaKind(type);
  return (
    <HtmlFrame
      ref={frame}
      html={playerPage(kind, dark)}
      autoHeight={{ min: kind === "video" ? 180 : 54, max: 420 }}
      onMessage={(message) => {
        if (message === "error") fail();
        if (message !== "ready") return;
        // Each message may carry 4 MB.
        for (let at = 0; at < bytes.length; at += 2 * MB)
          frame.current?.postMessage({
            part: base64(bytes.subarray(at, at + 2 * MB)),
          });
        frame.current?.postMessage({ type });
      }}
    />
  );
}

type PlayerProps = {
  bytes: Uint8Array;
  type: string;
  name: string;
  dark: boolean;
  fail: () => void;
  fill?: boolean;
};
function WebPlayer({ bytes, type, name, dark, fail, fill }: PlayerProps) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    // Chromium refuses the QuickTime label but plays most of its files.
    const label = type === "video/quicktime" ? "video/mp4" : type;
    const url = URL.createObjectURL(
      new Blob([bytes as unknown as Blob], { type: label, lastModified: 0 }),
    );
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [bytes, type]);
  if (!src) return null;
  const video = mediaKind(type) === "video";
  return createElement(video ? "video" : "audio", {
    key: src,
    src,
    controls: true,
    playsInline: true,
    preload: "metadata",
    "aria-label": name,
    onError: fail,
    style: {
      display: "block",
      width: "100%",
      colorScheme: dark ? "dark" : "light",
      ...(video && {
        maxHeight: fill ? "100%" : 420,
        borderRadius: 8,
        background: "#000",
      }),
    },
  });
}
const Player = (props: PlayerProps) =>
  Platform.OS === "web" ? <WebPlayer {...props} /> : <PhonePlayer {...props} />;

export type MediaData = { source: string };

export function mediaCard(client: PluginClientContext) {
  return function MediaCard({
    agentId,
    item,
    theme,
    layout,
    host,
  }: PluginTimelineItemProps<MediaData>) {
    const { source } = item.data;
    const { colors } = theme;
    const sizes = sizesFor(layout);
    const [info, setInfo] = useState<MediaInfo | null>();
    const [bytes, setBytes] = useState<Uint8Array>();
    const [done, setDone] = useState<number>();
    const [error, setError] = useState("");
    const mounted = useRef(true);
    const loading = done !== undefined && !bytes && !error;
    const limit = Platform.OS === "web" ? mediaLimit : phoneLimit;
    const large = (info?.size ?? 0) > limit;

    async function load(found: MediaInfo) {
      const key = JSON.stringify([host.id, agentId, source, found.stamp]);
      setError("");
      const saved = recent.get(key);
      if (saved) {
        remember(key, saved);
        return setBytes(saved);
      }
      setDone(0);
      try {
        const result = await download(
          (offset) => client.rpc(mediaRead, { agentId, source, offset }),
          found.size,
          () => mounted.current,
          setDone,
        );
        if (!result) return;
        // Without a version, the next visit must look again.
        if (found.stamp) remember(key, result);
        setBytes(result);
      } catch (reason) {
        if (mounted.current)
          setError(
            reason instanceof Error && /过大/.test(reason.message)
              ? "文件过大"
              : "读取失败",
          );
      }
    }

    useEffect(() => {
      mounted.current = true;
      void client
        .rpc(mediaInfo, { agentId, source })
        .then((found) => {
          if (!mounted.current) return;
          setInfo(found);
          if (
            found?.size &&
            !layout.compact &&
            found.size <= eager[mediaKind(found.type)]
          )
            void load(found);
        })
        // An older host cannot answer. The message still has its link.
        .catch(() => mounted.current && setInfo(null));
      return () => {
        mounted.current = false;
      };
    }, [agentId, source]);

    if (!info) return null;
    const kind = mediaKind(info.type);
    const action = error
      ? "重试"
      : loading
        ? info.size
          ? Math.min(99, Math.floor((done! / info.size) * 100)) + "%"
          : "读取中"
        : "播放";
    return (
      <View
        role="group"
        aria-label={(kind === "video" ? "视频 " : "音频 ") + info.name}
        style={{
          gap: 8,
          padding: 8,
          marginVertical: 4,
          maxWidth: 640,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface1,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingHorizontal: 4,
          }}
        >
          <Icon
            name={kind === "video" ? "Film" : "Music"}
            size={sizes.symbol}
            color={colors.accent}
          />
          <Text
            numberOfLines={2}
            style={{
              flex: 1,
              minWidth: 0,
              color: colors.foreground,
              fontSize: sizes.control,
              fontWeight: "600",
            }}
          >
            {info.name}
          </Text>
          <Text
            style={{
              color: error ? colors.statusDanger : colors.foregroundMuted,
              fontSize: sizes.secondary,
            }}
          >
            {error || (large ? "文件过大" : info.size && fileSize(info.size))}
          </Text>
          {!bytes && !large && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={action + " " + info.name}
              disabled={loading}
              onPress={() => void load(info)}
              style={({ pressed }) => ({
                minWidth: Math.max(56, sizes.hit),
                minHeight: sizes.hit,
                paddingHorizontal: 10,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: sizes.radius,
                backgroundColor: colors.surface2,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Text
                style={{ color: colors.foreground, fontSize: sizes.control }}
              >
                {action}
              </Text>
            </Pressable>
          )}
        </View>
        {bytes && !error && (
          <Player
            bytes={bytes}
            type={info.type}
            name={info.name}
            dark={panelPalette(colors, theme.appearance).dark}
            fail={() => setError("此格式无法播放")}
          />
        )}
      </View>
    );
  };
}

// The tab a link to the same file opens.
function MediaPanel({ file, theme }: PluginFilePanelProps) {
  const [bytes, setBytes] = useState<Uint8Array>();
  const [error, setError] = useState("");
  const type = mediaType(file.path) ?? file.mimeType;
  const large = file.size > (Platform.OS === "web" ? mediaLimit : phoneLimit);
  useEffect(() => {
    if (large) return;
    let current = true;
    const read = () =>
      void file.readBytes().then(
        (next) => {
          if (!current) return;
          setError("");
          setBytes(next);
        },
        () => current && setError("读取失败"),
      );
    read();
    const stop = file.watch((event) => {
      if (event.type === "changed") read();
    });
    return () => {
      current = false;
      stop();
    };
  }, [file, large]);
  const note = large ? "文件过大" : error || (bytes ? "" : "读取中…");
  return (
    <View
      style={{
        flex: 1,
        minHeight: 0,
        justifyContent: "center",
        padding: 16,
        backgroundColor: theme.colors.surface0,
      }}
    >
      {note ? (
        <Text
          style={{ color: theme.colors.foregroundMuted, textAlign: "center" }}
        >
          {note}
        </Text>
      ) : (
        <Player
          fill
          bytes={bytes!}
          type={type}
          name={file.name}
          dark={panelPalette(theme.colors, theme.appearance).dark}
          fail={() => setError("此格式无法播放")}
        />
      )}
    </View>
  );
}

export function installMediaPanel(client: PluginClientContext) {
  return client.addFilePanel({
    id: "media",
    title: "星港播放器",
    icon: "Play",
    files: { extensions: mediaExtensions },
    Component: MediaPanel,
  });
}
