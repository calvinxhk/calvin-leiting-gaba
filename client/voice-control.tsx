import React, { useState } from "react";
import { View } from "react-native";
import { useSettings } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import { alertSettings } from "../shared/attention";
import { playCue } from "./alerts";
import { Tool } from "./icons";
import { row, T, useSizes } from "./ui";

export function VoiceControl() {
  const prefs = useSettings(alertSettings);
  const sizes = useSizes();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState(false);
  const enabled = prefs.status === "ready" && prefs.values.voice;
  async function toggle() {
    if (prefs.status !== "ready" || busy) return;
    setBusy(true);
    try {
      const saved = await prefs.save({ voice: !enabled }, prefs.revision);
      if (!saved) {
        await prefs.reload();
        toast.error("语音设置未保存");
      }
    } catch {
      toast.error("语音设置保存失败");
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={row}>
      <T size={sizes.control} flex lines={2}>
        待应答语音
      </T>
      <Tool
        icon="play"
        caption={playing ? "播放中" : "试听"}
        label="试听待应答语音"
        disabled={playing}
        on={() => {
          setPlaying(true);
          void playCue("question")
            .catch(() => toast.error("语音播放失败"))
            .finally(() => setPlaying(false));
        }}
      />
      {prefs.status === "error" || prefs.status === "invalid" ? (
        <Tool
          icon="rotateRight"
          label="重试语音设置"
          on={() => void prefs.reload()}
        />
      ) : (
        <Tool
          icon={enabled ? "sound" : "mute"}
          label={
            prefs.status !== "ready"
              ? "正在读取语音设置"
              : enabled
                ? "关闭待应答语音"
                : "开启待应答语音"
          }
          selected={enabled}
          disabled={busy || prefs.status !== "ready"}
          on={() => void toggle()}
        />
      )}
    </View>
  );
}
