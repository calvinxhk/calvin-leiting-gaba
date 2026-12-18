import React, { useState } from "react";
import { useSettings } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import { namingSettings, type NamingMode } from "../shared/naming";
import { Segmented } from "./ui";

// Whether a new workspace on this host may be named after the first message
// of its first session. Saved on the host, where the naming hook reads it.
export function NamingControl() {
  const prefs = useSettings(namingSettings);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const ready = prefs.status === "ready";
  async function change(workspace: NamingMode) {
    if (!ready || busy || prefs.saving) return;
    setBusy(true);
    try {
      if (!(await prefs.save({ ...prefs.values, workspace }, prefs.revision))) {
        await prefs.reload();
        toast.error("命名设置未保存");
      }
    } catch {
      toast.error("命名设置保存失败");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Segmented
      label="工作区命名"
      mode="buttons"
      disabled={!ready || busy}
      value={ready ? prefs.values.workspace : undefined}
      change={(next) => void change(next)}
      options={[
        { value: "own", label: "我来命名" },
        { value: "paseo", label: "按首条消息" },
      ]}
    />
  );
}
