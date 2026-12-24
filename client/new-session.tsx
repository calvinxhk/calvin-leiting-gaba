import React, { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { z } from "zod";
import { defineSettings } from "@getpaseo/plugin";
import { getPaseoClient, useSettings } from "@getpaseo/plugin/client";
import { ActionRow } from "./action-row";
import {
  createScratchSession,
  createScratchWorkspace,
  createSession,
  createdAgent,
  loadModels,
  type Catalog,
} from "./creation";
import type { Machine } from "./hosts";
import { Icon, Tool, tooltip } from "./icons";
import type { A, W } from "./model";
import { PlacePlate } from "./place";
import { placeLabel, type PlaceName } from "./places";
import {
  Button,
  Input,
  Panel,
  keyboardFocus,
  row,
  T,
  useColors,
  wrap,
  useSizes,
} from "./ui";

const permissions = defineSettings({
  id: "session-permissions",
  scope: "device",
  version: 1,
  schema: z.object({ defaults: z.record(z.string(), z.string()).default({}) }),
});

// What the last session on each host was started with. Sessions come and go
// many times a day, mostly with the same setup.
const setups = defineSettings({
  id: "session-setup",
  scope: "device",
  version: 1,
  schema: z.object({
    last: z
      .record(
        z.string(),
        z.object({
          provider: z.string(),
          model: z.string(),
          thinking: z.string(),
        }),
      )
      .default({}),
  }),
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
type Setting = {
  label: string;
  // Shorter wording for the chip. The full one is read out.
  text?: string;
  options: Option[];
  value: string;
  onSelect: (id: string) => void;
  disabled: boolean;
  warn?: boolean;
};

function Chip({
  setting,
  open,
  on,
}: {
  setting: Setting;
  open: boolean;
  on: () => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [hover, setHover] = useState(false);
  const [focused, focus] = useState(false);
  const { label, options, value, disabled, warn } = setting;
  const chosen = options.find((option) => option.id === value)?.label ?? "";
  const full = label + " · " + chosen;
  const ink = warn ? colors.statusWarning : colors.foreground;
  return (
    <Pressable
      ref={tooltip(full)}
      accessibilityRole="button"
      accessibilityLabel={full}
      accessibilityState={{ expanded: open, disabled }}
      aria-expanded={open}
      disabled={disabled}
      onPress={on}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      onFocus={() => focus(keyboardFocus())}
      onBlur={() => focus(false)}
      style={({ pressed }) => ({
        ...row,
        gap: 4,
        maxWidth: "100%",
        minHeight: sizes.hit,
        paddingLeft: 10,
        paddingRight: 7,
        borderRadius: sizes.hit / 2,
        borderWidth: 1,
        borderColor: focused
          ? colors.accentText
          : warn
            ? colors.statusWarning
            : open
              ? colors.accentText
              : colors.border,
        backgroundColor: open
          ? colors.selection
          : hover
            ? colors.surface2
            : colors.surface1,
        cursor: disabled ? "auto" : "pointer",
        opacity: disabled ? 0.5 : pressed ? 0.7 : 1,
      })}
    >
      {warn && <Icon name="warn" role="secondary" color={ink} />}
      <T size={sizes.control} medium color={ink}>
        {setting.text ?? chosen}
      </T>
      <Icon
        name="down"
        role="secondary"
        color={warn ? ink : colors.foregroundMuted}
      />
    </Pressable>
  );
}

function Options({ setting, done }: { setting: Setting; done: () => void }) {
  const colors = useColors();
  const sizes = useSizes();
  return setting.options.map((option) => (
    <ActionRow
      key={option.id}
      label={"选择 " + option.label}
      selected={option.id === setting.value}
      disabled={setting.disabled}
      on={() => {
        setting.onSelect(option.id);
        done();
      }}
    >
      <T flex size={sizes.control} lines={2}>
        {option.label}
      </T>
      {option.id === setting.value && (
        <Icon name="check" color={colors.accentText} />
      )}
    </ActionRow>
  ));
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
    !!effective &&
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

  return {
    status: prefs.status,
    modes,
    modeId,
    hostMode,
    saved,
    unavailable: !!requested && !mode,
    waiting,
    unrestricted,
    saveError,
    reload: () => {
      setSaveError(false);
      void prefs.reload().catch(() => setSaveError(true));
    },
    selectMode,
    saveDefault,
  };
}

// What the chosen permission allows, and whether it outlives this session.
function PermissionNote({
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
  const { status, modeId, saved, waiting, unrestricted, saveDefault } =
    permission;
  return (
    <View style={{ gap: 6, padding: 5 }}>
      {unrestricted && (
        <View style={{ ...row, gap: 6 }}>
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
  hostId,
  name,
  machine,
  change,
  available,
  agents,
  open,
  openWorkspace,
  close,
}: {
  // Absent when the session starts from scratch, in a folder the host sets
  // aside once the draft is submitted.
  target?: W;
  hostId: string;
  name: PlaceName;
  machine?: Machine;
  // Picks another place. The draft stays as it is.
  change?: () => void;
  available: boolean;
  agents: A[];
  open: (agent: A) => void;
  openWorkspace: (workspaceId: string) => void;
  close: () => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [catalog, setCatalog] = useState<Catalog>();
  const [reload, retry] = useState(0);
  const [error, fail] = useState("");
  const setup = useSettings(setups);
  // Only what the user picked here. Everything else follows the host's last
  // session, then the host's own defaults.
  const [picked, choose] = useState<{
    provider?: string;
    model?: string;
    thinking?: string;
  }>({});
  const [shown, show] = useState("");
  const [title, rename] = useState("");
  const [prompt, typePrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState("");
  // The folder made for this draft. A retry reuses it.
  const [scratch, setScratch] = useState<{ hostId: string; id: string }>();
  const place =
    target?.ref.id ?? (scratch?.hostId === hostId ? scratch.id : undefined);
  const folderKey = useRef<{ hostId: string; key: string } | null>(null);
  const sending = useRef(false);
  const previous = useRef<{ fingerprint: string; key: string } | null>(null);
  const routed = useRef(false);
  const last = setup.status === "ready" ? setup.values.last[hostId] : undefined;
  const provider =
    catalog?.find((item) => item.id === picked.provider) ??
    catalog?.find((item) => item.id === last?.provider) ??
    catalog?.[0];
  const recent = provider && provider.id === last?.provider ? last : undefined;
  const model =
    provider?.models.find((item) => item.id === picked.model) ??
    provider?.models.find((item) => item.id === recent?.model) ??
    provider?.models.find((item) => item.isDefault) ??
    provider?.models[0];
  const options = model?.thinkingOptions;
  const thinking =
    [
      picked.thinking,
      model && model.id === recent?.model ? recent.thinking : undefined,
    ].find(
      (id) => id === "" || (id && options?.some((option) => option.id === id)),
    ) ?? "";
  const permission = usePermission(hostId, provider);
  const { modeId, hostMode, waiting } = permission;
  const targetKey = target?.ref.key;
  useEffect(() => {
    if (!available || created) return;
    let disposed = false;
    setCatalog(undefined);
    fail("");
    void loadModels(hostId, target?.directory, getPaseoClient)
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
  }, [targetKey, target?.directory, hostId, available, reload, created]);
  useEffect(() => {
    if (!created || !place || routed.current) return;
    // Use the app's real ref when replication catches up, including on another host.
    const agent = createdAgent(agents, { ref: { hostId, id: place } }, created);
    if (agent) {
      routed.current = true;
      open(agent);
    }
  }, [agents, created, hostId, place, open]);

  const ready =
    available &&
    !!provider &&
    !!model &&
    !waiting &&
    setup.status !== "loading" &&
    !busy &&
    !created;

  async function submit() {
    if (!ready || !catalog || !provider || !model || sending.current) return;
    sending.current = true;
    setBusy(true);
    show("");
    fail("");
    const draft = {
      provider: provider.id,
      model: model.id,
      thinking,
      modeId,
      title,
      prompt,
    };
    const fingerprint = JSON.stringify([hostId, targetKey ?? null, draft]);
    // A retry after a connection loss should not launch the same work twice.
    if (previous.current?.fingerprint !== fingerprint)
      previous.current = {
        fingerprint,
        key:
          "sidebar-" + Date.now() + "-" + Math.random().toString(36).slice(2),
      };
    try {
      const { key } = previous.current;
      if (target)
        setCreated(
          await createSession(target, catalog, draft, key, getPaseoClient),
        );
      else {
        let folder = scratch?.hostId === hostId ? scratch.id : undefined;
        if (!folder) {
          if (folderKey.current?.hostId !== hostId)
            folderKey.current = { hostId, key: "scratch-" + key };
          folder = await createScratchWorkspace(
            hostId,
            title,
            folderKey.current.key,
            getPaseoClient,
          );
          setScratch({ hostId, id: folder });
        }
        setCreated(
          await createScratchSession(
            hostId,
            folder,
            catalog,
            draft,
            key,
            getPaseoClient,
          ),
        );
      }
      if (setup.status === "ready")
        void setup
          .save(
            {
              last: {
                ...setup.values.last,
                [hostId]: { provider: provider.id, model: model.id, thinking },
              },
            },
            setup.revision,
          )
          // The session is running. Only the next draft's defaults are lost.
          .catch(() => {});
    } catch (reason) {
      sending.current = false;
      fail("创建失败" + (reason instanceof Error ? "：" + reason.message : ""));
    } finally {
      setBusy(false);
    }
  }

  const settings: Setting[] =
    catalog && provider && model
      ? [
          {
            label: "提供方",
            options: catalog,
            value: provider.id,
            disabled: busy || waiting,
            onSelect: (id) => {
              if (id === provider.id) return;
              choose({ provider: id });
              permission.selectMode();
            },
          },
          {
            label: "模型",
            options: provider.models,
            value: model.id,
            disabled: busy,
            onSelect: (id) => choose({ provider: provider.id, model: id }),
          },
          ...(options?.length
            ? [
                {
                  label: "思考强度",
                  text:
                    "思考 " +
                    (options.find((option) => option.id === thinking)?.label ??
                      "默认"),
                  options: [{ id: "", label: "默认" }, ...options],
                  value: thinking,
                  disabled: busy,
                  onSelect: (id: string) =>
                    choose({
                      provider: provider.id,
                      model: model.id,
                      thinking: id,
                    }),
                },
              ]
            : []),
          ...(permission.modes.length
            ? [
                {
                  label: "权限",
                  text:
                    !modeId && hostMode
                      ? modeLabel(provider.id, hostMode)
                      : undefined,
                  options: [
                    {
                      id: "",
                      label: hostMode
                        ? "跟随主机 · " + modeLabel(provider.id, hostMode)
                        : "跟随主机",
                    },
                    ...permission.modes.map((item) => ({
                      id: item.id,
                      label: modeLabel(provider.id, item),
                    })),
                  ],
                  value: modeId,
                  disabled: busy || waiting,
                  warn: permission.unrestricted,
                  onSelect: permission.selectMode,
                },
              ]
            : []),
        ]
      : [];
  const current = settings.find(({ label }) => label === shown);
  const branch = target?.branch;

  return (
    <View style={{ flex: 1, gap: 8 }}>
      <View style={{ ...row, paddingLeft: 6 }}>
        <T flex bold>
          新建会话
        </T>
        <Tool icon="close" disabled={busy} label="关闭新建会话" on={close} />
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 10, paddingBottom: 10 }}
      >
        {machine ? (
          <PlacePlate
            name={name}
            branch={
              branch &&
              branch !== name.detail &&
              branch !== name.title &&
              !/^(main|master)$/.test(branch)
                ? branch
                : undefined
            }
            machine={machine}
            change={created ? undefined : change}
            disabled={busy}
          />
        ) : (
          <T bold lines={2}>
            {placeLabel(name)}
          </T>
        )}
        {created ? (
          <Panel>
            <T lines={3}>已创建 · 等待主机同步</T>
            <Button
              small
              disabled={!available}
              label="打开所在工作区"
              on={() => place && openWorkspace(place)}
            />
          </Panel>
        ) : (
          <>
            {!available && (
              <Panel>
                <T lines={4} color={colors.statusWarning}>
                  {target ? "工作区" : "主机"}不可用 · 已保留草稿
                </T>
              </Panel>
            )}
            <Input
              multiline
              focus={!sizes.finger}
              label="首条消息（选填）"
              placeholder="想让它做什么？"
              value={prompt}
              set={typePrompt}
              disabled={busy}
              height={sizes.finger ? 132 : 124}
              send={() => void submit()}
            />
            {!prompt && (
              <View style={{ ...wrap, gap: 0, marginTop: -6 }}>
                {templates.map(([name, text]) => (
                  <Button
                    small
                    quiet
                    label={name}
                    help={"模板 " + name}
                    key={name}
                    disabled={busy}
                    on={() => typePrompt(text)}
                  />
                ))}
              </View>
            )}
            {settings.length > 0 ? (
              <View style={{ gap: 6 }}>
                <View style={wrap}>
                  {settings.map((setting) => (
                    <Chip
                      key={setting.label}
                      setting={setting}
                      open={setting === current}
                      on={() => show(setting === current ? "" : setting.label)}
                    />
                  ))}
                </View>
                {current && provider && (
                  <View
                    style={{
                      padding: 4,
                      borderRadius: sizes.radius + 3,
                      borderWidth: 1,
                      borderColor: colors.border,
                      backgroundColor: colors.surface1,
                    }}
                  >
                    <Options
                      setting={current}
                      // A permission shows what it allows once it is chosen.
                      done={() => current.label !== "权限" && show("")}
                    />
                    {current.label === "权限" && (
                      <PermissionNote
                        permission={permission}
                        provider={provider}
                        machine={machine?.label ?? hostId}
                        busy={busy}
                      />
                    )}
                  </View>
                )}
              </View>
            ) : (
              available &&
              !error && (
                <View style={{ ...row, minHeight: sizes.hit, paddingLeft: 6 }}>
                  <T muted size={sizes.control}>
                    正在读取模型…
                  </T>
                </View>
              )
            )}
            {permission.unavailable && (
              <T size={sizes.secondary} lines={3} color={colors.statusWarning}>
                原权限不可用 · 已跟随主机
              </T>
            )}
            {!!permission.modes.length &&
              (permission.saveError ||
                permission.status === "invalid" ||
                permission.status === "error") && (
                <View style={wrap}>
                  <T
                    size={sizes.secondary}
                    color={colors.statusDanger}
                    lines={3}
                  >
                    默认权限同步失败
                  </T>
                  <Button
                    small
                    label="重新读取权限"
                    disabled={busy || waiting}
                    on={permission.reload}
                  />
                </View>
              )}
            <Input
              placeholder="会话名称（选填）"
              value={title}
              set={rename}
              disabled={busy}
              submit={() => void submit()}
            />
            {!!error && (
              <Panel>
                <T lines={5} size={sizes.control} color={colors.statusDanger}>
                  {error}
                </T>
                {!settings.length && (
                  <Button
                    small
                    label="重新读取模型"
                    on={() => retry(reload + 1)}
                  />
                )}
              </Panel>
            )}
          </>
        )}
      </ScrollView>
      {!created && (
        <Button
          selected
          label={busy ? "正在创建…" : prompt.trim() ? "创建并发送" : "创建会话"}
          on={() => void submit()}
          disabled={!ready}
        />
      )}
    </View>
  );
}
