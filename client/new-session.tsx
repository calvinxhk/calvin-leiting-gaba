import React, { useEffect, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { z } from "zod";
import { defineSettings } from "@getpaseo/plugin";
import { getPaseoClient, useSettings } from "@getpaseo/plugin/client";
import { ActionRow } from "./action-row";
import {
  createSession,
  createdAgent,
  loadModels,
  type Catalog,
} from "./creation";
import { Icon, Tool } from "./icons";
import { shortWorkspaceId, type A, type W } from "./model";
import { Button, Input, Panel, row, T, useColors, wrap, useSizes } from "./ui";

const permissions = defineSettings({
  id: "session-permissions",
  scope: "device",
  version: 1,
  schema: z.object({ defaults: z.record(z.string(), z.string()).default({}) }),
});

function modeLabel(provider: string, mode: Option) {
  if (provider === "codex") {
    if (mode.id === "full-access") return "完全访问";
    if (mode.id === "auto-review") return "自动审查";
    if (mode.id === "auto") return "默认权限";
  }
  if (provider === "claude" && mode.id === "bypassPermissions")
    return "跳过权限确认";
  return mode.label || mode.id;
}

type Option = { id: string; label: string };
function Choice({
  label,
  options,
  value,
  onSelect,
  disabled,
}: {
  label: string;
  options: Option[];
  value: string;
  onSelect: (id: string) => void;
  disabled: boolean;
}) {
  const [expanded, toggle] = useState(false);
  const colors = useColors();
  const sizes = useSizes();
  const chosen = options.find((option) => option.id === value);
  return (
    <View style={{ borderBottomWidth: 1, borderColor: colors.border }}>
      <ActionRow
        label={label + " · " + chosen?.label}
        expanded={expanded}
        disabled={disabled}
        on={() => toggle(!expanded)}
      >
        <T muted size={sizes.control}>
          {label}
        </T>
        <T bold flex size={sizes.control} lines={2}>
          {chosen?.label}
        </T>
        <Icon
          name={expanded ? "down" : "right"}
          color={colors.foregroundMuted}
        />
      </ActionRow>
      {expanded &&
        options.map((option) => (
          <ActionRow
            key={option.id}
            label={"选择 " + option.label}
            selected={option.id === value}
            disabled={disabled}
            on={() => {
              onSelect(option.id);
              toggle(false);
            }}
          >
            <T flex size={sizes.control} lines={2}>
              {option.label}
            </T>
            {option.id === value && (
              <Icon name="check" color={colors.accentText} />
            )}
          </ActionRow>
        ))}
    </View>
  );
}

function usePermission(hostId: string, provider?: Catalog[number]) {
  const prefs = useSettings(permissions);
  const [override, setOverride] = useState<{ scope: string; id: string }>();
  const [saveError, setSaveError] = useState(false);
  const scope = JSON.stringify([hostId, provider?.id]);
  const saved =
    prefs.status === "ready" ? (prefs.values.defaults[scope] ?? "") : "";
  const modes = provider?.modes ?? [];
  const requested = override?.scope === scope ? override.id : saved;
  const mode = modes.find((item) => item.id === requested);
  const modeId = mode?.id ?? "";
  const hostMode = modes.find((item) => item.id === provider?.defaultModeId);
  const effective = mode ?? hostMode;
  const unrestricted =
    effective &&
    (effective.isUnattended ||
      effective.colorTier === "dangerous" ||
      effective.id === "full-access" ||
      effective.id === "bypassPermissions");
  const waiting =
    !!modes.length && (prefs.status === "loading" || prefs.saving);

  function selectMode(id?: string) {
    setOverride(id === undefined ? undefined : { scope, id });
    setSaveError(false);
  }

  async function saveDefault() {
    if (prefs.status !== "ready" || prefs.saving) return;
    const defaults = { ...prefs.values.defaults };
    if (modeId) defaults[scope] = modeId;
    else delete defaults[scope];
    setSaveError(false);
    try {
      if (await prefs.save({ defaults }, prefs.revision)) return;
    } catch {
      // The current selection still applies to this draft.
    }
    setSaveError(true);
  }

  const warning = unrestricted
    ? effective.id === "full-access"
      ? "完全访问"
      : "高权限"
    : null;
  return {
    status: prefs.status,
    modes,
    modeId,
    hostMode,
    saved,
    unavailable: !!requested && !mode,
    waiting,
    warning,
    saveError,
    reload: () => {
      setSaveError(false);
      void prefs.reload().catch(() => setSaveError(true));
    },
    selectMode,
    saveDefault,
  };
}

function PermissionChoice({
  permission,
  provider,
  machine,
  busy,
}: {
  permission: ReturnType<typeof usePermission>;
  provider: Catalog[number];
  machine: string;
  busy: boolean;
}) {
  const sizes = useSizes();
  const colors = useColors();
  const {
    status,
    modes,
    modeId,
    hostMode,
    saved,
    unavailable,
    waiting,
    warning,
    saveError,
    reload,
    selectMode,
    saveDefault,
  } = permission;
  if (!modes.length) return null;
  return (
    <View style={{ gap: 5 }}>
      <Choice
        key={"permissions/" + provider.id}
        label="权限"
        options={[
          {
            id: "",
            label: hostMode
              ? "跟随主机 · " + modeLabel(provider.id, hostMode)
              : "跟随主机",
          },
          ...modes.map((item) => ({
            id: item.id,
            label: modeLabel(provider.id, item),
          })),
        ]}
        value={modeId}
        disabled={busy || waiting}
        onSelect={selectMode}
      />
      {warning && (
        <View
          style={{
            ...row,
            gap: 6,
            padding: 8,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: colors.statusWarning,
          }}
        >
          <Icon name="warn" color={colors.statusWarning} />
          <T
            flex
            bold
            size={sizes.control}
            lines={0}
            color={colors.statusWarning}
          >
            无需确认 · 修改文件、执行命令、联网
          </T>
        </View>
      )}
      {unavailable && (
        <T size={sizes.secondary} lines={3} color={colors.statusWarning}>
          原权限不可用 · 已跟随主机
        </T>
      )}
      {status === "ready" && (!!modeId || !!saved) && (
        <View style={wrap}>
          <T size={sizes.secondary} muted lines={2}>
            {modeId === saved ? "本设备默认" : "仅本次"} · {machine} /{" "}
            {provider.label}
          </T>
          {modeId !== saved && (
            <Button
              small
              label={modeId ? "设为默认权限" : "恢复主机默认"}
              disabled={busy || waiting}
              on={() => void saveDefault()}
            />
          )}
        </View>
      )}
      {(saveError || status === "invalid" || status === "error") && (
        <View style={wrap}>
          <T size={sizes.secondary} color={colors.statusDanger} lines={3}>
            默认权限同步失败
          </T>
          <Button
            small
            label="重新读取权限"
            disabled={busy || waiting}
            on={reload}
          />
        </View>
      )}
    </View>
  );
}

const templates = [
  ["开发", "请先阅读项目约定，梳理实现方案，再完成开发和验证。\n需求："],
  ["审查", "请只读审查当前改动，按影响程度列出问题、文件位置和验证建议。"],
  ["调研", "请先只读调研，列出依据、可选方案和建议。\n问题："],
];

export function NewSession({
  target,
  label,
  machine,
  available,
  agents,
  open,
  openWorkspace,
  close,
}: {
  target: W;
  label: string;
  machine: string;
  available: boolean;
  agents: A[];
  open: (agent: A) => void;
  openWorkspace: () => void;
  close: () => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [catalog, setCatalog] = useState<Catalog>();
  const [reload, retry] = useState(0);
  const [error, fail] = useState("");
  const [providerId, chooseProvider] = useState("");
  const [modelId, chooseModel] = useState("");
  const [thinking, setThinking] = useState("");
  const [title, rename] = useState("");
  const [prompt, typePrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState("");
  const sending = useRef(false);
  const previous = useRef<{ fingerprint: string; key: string } | null>(null);
  const routed = useRef(false);
  const provider =
    catalog?.find((item) => item.id === providerId) ?? catalog?.[0];
  const model =
    provider?.models.find((item) => item.id === modelId) ??
    provider?.models.find((item) => item.isDefault) ??
    provider?.models[0];
  const options = model?.thinkingOptions;
  const permission = usePermission(target.ref.hostId, provider);
  const { modeId, waiting, warning } = permission;
  const suffix = " · #" + shortWorkspaceId(target.ref.id);
  useEffect(() => {
    if (!available || created) return;
    let disposed = false;
    setCatalog(undefined);
    fail("");
    void loadModels(target, getPaseoClient)
      .then((result) => {
        if (disposed) return;
        setCatalog(result);
        if (!result.length) fail("当前主机暂无可用模型");
      })
      .catch(() => {
        if (!disposed) fail("主机模型读取失败");
      });
    return () => {
      disposed = true;
    };
  }, [target, available, reload, created]);
  useEffect(() => {
    if (!created || routed.current) return;
    // Use the app's real ref when replication catches up, including on another host.
    const agent = createdAgent(agents, target, created);
    if (agent) {
      routed.current = true;
      open(agent);
    }
  }, [agents, created, target, open]);

  async function submit() {
    if (
      !available ||
      !catalog ||
      !provider ||
      !model ||
      waiting ||
      sending.current ||
      created
    )
      return;
    sending.current = true;
    setBusy(true);
    fail("");
    const draft = {
      provider: provider.id,
      model: model.id,
      thinking,
      modeId,
      title,
      prompt,
    };
    const fingerprint = JSON.stringify(draft);
    // A retry after a connection loss should not launch the same work twice.
    if (previous.current?.fingerprint !== fingerprint)
      previous.current = {
        fingerprint,
        key:
          "sidebar-" + Date.now() + "-" + Math.random().toString(36).slice(2),
      };
    try {
      const id = await createSession(
        target,
        catalog,
        draft,
        previous.current.key,
        getPaseoClient,
      );
      setCreated(id);
    } catch (reason) {
      sending.current = false;
      fail("创建失败" + (reason instanceof Error ? reason.message : ""));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, gap: 6 }}>
      <View style={{ ...row, paddingLeft: 6 }}>
        <T flex bold>
          新建会话
        </T>
        {warning && !created && available && (
          <T bold color={colors.statusWarning} size={sizes.control}>
            {warning}
          </T>
        )}
        <Tool icon="close" disabled={busy} label="关闭新建会话" on={close} />
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 9, paddingBottom: 10 }}
      >
        <Panel>
          <View style={row}>
            <Icon name="host" role="symbol" color={colors.accentText} />
            <T bold flex color={colors.accentText} lines={2}>
              {machine}
            </T>
          </View>
          <T bold lines={2} size={sizes.control}>
            {label.endsWith(suffix) ? label : label + suffix}
          </T>
          <T muted selectable lines={5} size={sizes.secondary}>
            {[target.branch, target.directory].filter(Boolean).join(" · ")}
          </T>
        </Panel>
        {created ? (
          <Panel>
            <T lines={3}>已创建 · 等待主机同步</T>
            <Button
              small
              disabled={!available}
              label="打开所在工作区"
              on={openWorkspace}
            />
          </Panel>
        ) : !available ? (
          <Panel>
            <T lines={4} color={colors.statusWarning}>
              工作区不可用 · 已保留草稿
            </T>
          </Panel>
        ) : (
          <>
            {catalog && provider && model ? (
              <>
                <Choice
                  label="提供方"
                  options={catalog}
                  value={provider.id}
                  disabled={busy || waiting}
                  onSelect={(id) => {
                    chooseProvider(id);
                    permission.selectMode();
                    chooseModel("");
                    setThinking("");
                  }}
                />
                <Choice
                  key={provider.id}
                  label="模型"
                  options={provider.models}
                  value={model.id}
                  disabled={busy}
                  onSelect={(id) => {
                    chooseModel(id);
                    setThinking("");
                  }}
                />
                {!!options?.length && (
                  <Choice
                    key={provider.id + "/" + model.id}
                    label="思考强度"
                    options={[{ id: "", label: "默认" }, ...options]}
                    value={thinking}
                    disabled={busy}
                    onSelect={setThinking}
                  />
                )}
                <PermissionChoice
                  permission={permission}
                  provider={provider}
                  machine={machine}
                  busy={busy}
                />
                <Input
                  placeholder="会话名称（选填）"
                  value={title}
                  set={rename}
                  disabled={busy}
                />
                <Input
                  multiline
                  placeholder="首条消息（选填）"
                  value={prompt}
                  set={typePrompt}
                  disabled={busy}
                />
                {!prompt && (
                  <View style={wrap}>
                    <T muted size={sizes.secondary}>
                      模板
                    </T>
                    {templates.map(([name, text]) => (
                      <Button
                        small
                        label={name}
                        key={name}
                        disabled={busy}
                        on={() => typePrompt(text)}
                      />
                    ))}
                  </View>
                )}
              </>
            ) : (
              !error && <T muted>正在读取目标主机的模型…</T>
            )}
            {!!error && (
              <Panel>
                <T lines={5} size={sizes.control} color={colors.statusDanger}>
                  {error}
                </T>
                <Button
                  small
                  label="重新读取模型"
                  on={() => {
                    setThinking("");
                    retry(reload + 1);
                  }}
                />
              </Panel>
            )}
          </>
        )}
      </ScrollView>
      {!created && (
        <View style={row}>
          <Button small label="取消" disabled={busy} on={close} />
          <Button
            fill
            selected
            label={
              busy ? "正在创建…" : prompt.trim() ? "创建并发送" : "创建会话"
            }
            on={() => void submit()}
            disabled={!available || !model || busy || waiting}
          />
        </View>
      )}
    </View>
  );
}
