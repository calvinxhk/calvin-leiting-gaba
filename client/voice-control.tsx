import React, { useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { useSettings } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import {
  alertSettings,
  type AlertPreferences,
  type Cue,
} from "../shared/attention";
import { playCue } from "./alerts";
import { Tool } from "./icons";
import { row, T, useSizes } from "./ui";

const channels = [
  { label: "待应答", cue: "question", voice: "voice", notify: "notify" },
  { label: "靠港", cue: "docked", voice: "dockVoice", notify: "dockNotify" },
] as const;

export function VoiceControl() {
  const prefs = useSettings(alertSettings);
  const sizes = useSizes();
  const toast = useToast();
  const { fontScale } = useWindowDimensions();
  const [width, measure] = useState(0);
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState<Cue>();
  const values = prefs.status === "ready" ? prefs.values : undefined;
  const captions = width >= (sizes.finger ? 260 : 205) * fontScale;
  async function toggle(field: keyof AlertPreferences) {
    if (prefs.status !== "ready" || busy || prefs.saving) return;
    setBusy(true);
    try {
      const next = { ...prefs.values, [field]: !prefs.values[field] };
      if (!(await prefs.save(next, prefs.revision))) {
        await prefs.reload();
        toast.error("提醒设置未保存");
      }
    } catch {
      toast.error("提醒设置保存失败");
    } finally {
      setBusy(false);
    }
  }

  if (prefs.status === "error" || prefs.status === "invalid")
    return (
      <View style={row}>
        <T size={sizes.control} flex lines={2}>
          无法读取提醒设置
        </T>
        <Tool
          icon="rotateRight"
          caption="重试"
          label="重试提醒设置"
          on={() => void prefs.reload()}
        />
      </View>
    );
  return (
    <View
      style={{ gap: 4 }}
      onLayout={(e) => measure(e.nativeEvent.layout.width)}
    >
      {channels.map(({ label, cue, voice, notify }) => (
        <View key={cue} style={row}>
          <T size={sizes.control} flex lines={2}>
            {label}
          </T>
          <Tool
            icon="play"
            caption={
              captions ? (playing === cue ? "播放中" : "试听") : undefined
            }
            label={"试听" + label + "语音"}
            disabled={!!playing}
            on={() => {
              setPlaying(cue);
              void playCue(cue)
                .catch(() => toast.error("语音播放失败"))
                .finally(() => setPlaying(undefined));
            }}
          />
          {([notify, voice] as const).map((field) => {
            const enabled = !!values?.[field];
            const name = field === voice ? "语音" : "通知";
            return (
              <Tool
                key={field}
                icon={
                  field === voice
                    ? enabled
                      ? "sound"
                      : "mute"
                    : enabled
                      ? "bell"
                      : "bellOff"
                }
                caption={captions ? name : undefined}
                label={
                  !values
                    ? "正在读取" + label + name
                    : (enabled ? "关闭" : "开启") + label + name
                }
                selected={enabled}
                disabled={busy || prefs.saving || !values}
                on={() => void toggle(field)}
              />
            );
          })}
        </View>
      ))}
    </View>
  );
}
