import React, { useState } from "react";
import { View, Pressable } from "react-native";
import { folderTitle, product, type Config, type W, type Host } from "./model";
import { projectTone } from "./design";
import { Icon } from "./icons";
import {
  Button,
  Input,
  Segmented,
  T,
  keyboardFocus,
  row,
  useColors,
  useSizes,
} from "./ui";

type Mode = "mapping" | "collections";
const modes = [
  { value: "mapping", label: "归入项目" },
  { value: "collections", label: "合并工作区" },
] as const;

// The list is laid out the way the tree is: one section per project, or per
// merged folder. Pick workspaces, then pick the section they should land in.
// Each section header doubles as that destination.
export function Grouping({
  c,
  save,
  hosts,
  ws,
  close,
}: {
  c: Config;
  save: (next: Config) => void;
  hosts: readonly Host[];
  ws: W[];
  close: () => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [mode, setMode] = useState<Mode>("mapping");
  const [selected, select] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [limit, more] = useState(40);
  const merging = mode === "collections";
  const sectionOf = (w: W) =>
    merging ? c.collections[w.ref.key] || "" : product(w, c);

  const sections = new Map<string, W[]>();
  for (const w of ws) {
    const s = sectionOf(w);
    sections.set(s, [...(sections.get(s) || []), w]);
  }
  // Loose workspaces close the list when merging; they are not a folder.
  const names = [...sections.keys()].sort((a, b) =>
    !a ? 1 : !b ? -1 : a.localeCompare(b, "zh"),
  );
  const chosen = ws.filter((w) => selected.includes(w.ref.key));
  const moved = chosen.filter((w) => c[mode][w.ref.key]);

  function assign(target: string | null, keys = selected) {
    if (!keys.length || (target !== null && !target.trim())) return;
    const next = { ...c[mode] };
    for (const key of keys) {
      if (target === null) delete next[key];
      else next[key] = target.trim();
    }
    save({ ...c, [mode]: next });
    select([]);
    setName("");
  }

  let budget = limit;
  return (
    <>
      <View style={row}>
        <View style={{ flex: 1 }}>
          <Segmented
            label="归组方式"
            options={modes}
            value={mode}
            change={(next) => {
              setMode(next);
              select([]);
              setName("");
            }}
          />
        </View>
        <Button small label="返回" on={close} />
      </View>

      <View style={{ ...row, minHeight: sizes.hit }}>
        <T flex muted size={sizes.secondary} tabular>
          已选 {selected.length} / {ws.length}
        </T>
        {!!moved.length && (
          <Button
            small
            quiet
            label={(merging ? "拆开 · " : "恢复默认 · ") + moved.length}
            on={() =>
              assign(
                null,
                moved.map((w) => w.ref.key),
              )
            }
          />
        )}
        {!!selected.length && (
          <Button small quiet label="取消选择" on={() => select([])} />
        )}
      </View>

      <View
        style={{
          ...row,
          minHeight: sizes.hit + 6,
          paddingLeft: 8,
          borderRadius: sizes.radius,
          borderWidth: 1,
          borderStyle: "dashed",
          borderColor: name.trim() ? colors.accentText : colors.border,
        }}
      >
        <Icon name="add" color={colors.foregroundMuted} role="symbol" />
        <Input
          bare
          placeholder={merging ? "新文件夹名" : "新项目名"}
          value={name}
          set={setName}
          escape={close}
          submit={() => assign(name)}
        />
        {!!selected.length && !!name.trim() && (
          <Button
            small
            selected
            label={"移入 · " + selected.length}
            help={"移入 " + name.trim()}
            on={() => assign(name)}
          />
        )}
      </View>

      {names.map((section) => {
        const members = sections.get(section)!;
        if (budget <= 0) return null;
        const shown = members.slice(0, budget);
        budget -= shown.length;
        const keys = members.map((w) => w.ref.key);
        const picked = keys.filter((k) => selected.includes(k)).length;
        const incoming = selected.length - picked;
        const all = picked === keys.length;
        const label = section || "未合并";
        return (
          <View key={section} style={{ gap: 2 }}>
            <SectionHead
              label={label}
              icon={merging ? "folder" : "product"}
              tone={!merging || !!section}
              count={members.length}
              state={all ? true : picked ? "mixed" : false}
              toggle={() =>
                select(
                  all
                    ? selected.filter((k) => !keys.includes(k))
                    : Array.from(new Set([...selected, ...keys])),
                )
              }
              // Loose workspaces are a remainder, not a place to send others.
              target={
                incoming > 0 && !!section
                  ? () =>
                      assign(
                        section,
                        selected.filter((k) => !keys.includes(k)),
                      )
                  : undefined
              }
              incoming={incoming}
            />
            {shown.map((w) => (
              <Entry
                key={w.ref.key}
                w={w}
                host={hosts.find((h) => h.serverId === w.ref.hostId)}
                active={selected.includes(w.ref.key)}
                moved={!!c[mode][w.ref.key]}
                context={merging ? product(w, c) : undefined}
                toggle={() =>
                  select(
                    selected.includes(w.ref.key)
                      ? selected.filter((k) => k !== w.ref.key)
                      : [...selected, w.ref.key],
                  )
                }
                origin={
                  !merging && c.mapping[w.ref.key]
                    ? w.projectDisplayName?.trim() || "未分组"
                    : undefined
                }
                restore={() => assign(null, [w.ref.key])}
              />
            ))}
          </View>
        );
      })}
      {ws.length > limit && (
        <Button
          label={"显示更多工作区 · 剩余 " + (ws.length - limit)}
          on={() => more(limit + 40)}
        />
      )}
    </>
  );
}

function SectionHead({
  label,
  icon,
  tone,
  count,
  state,
  toggle,
  target,
  incoming,
}: {
  label: string;
  icon: "folder" | "product";
  tone: boolean;
  count: number;
  state: boolean | "mixed";
  toggle: () => void;
  target?: () => void;
  incoming: number;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [hover, setHover] = useState(false);
  const [focused, focus] = useState(false);
  const mark = projectTone(label, colors.dark);
  return (
    <View
      style={{
        ...row,
        minHeight: sizes.hit + 4,
        marginTop: 6,
        paddingRight: 4,
        borderRadius: sizes.radius,
        backgroundColor: target ? colors.surface0 : undefined,
        borderWidth: 1,
        borderColor: target ? mark.ring : "transparent",
      }}
    >
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={"全选 " + label}
        aria-checked={state}
        onPress={toggle}
        onHoverIn={() => setHover(true)}
        onHoverOut={() => setHover(false)}
        onFocus={() => focus(keyboardFocus())}
        onBlur={() => focus(false)}
        style={{
          ...row,
          flex: 1,
          minHeight: sizes.hit,
          paddingHorizontal: 6,
          borderRadius: sizes.radius,
          borderWidth: 1,
          borderColor: focused ? colors.accentText : "transparent",
          backgroundColor: hover ? colors.surface2 : undefined,
          cursor: "pointer",
        }}
      >
        <Icon
          name={state === "mixed" ? "partial" : state ? "checked" : "unchecked"}
          color={state ? colors.accent : colors.foregroundMuted}
          role="symbol"
        />
        <View
          style={{
            width: sizes.avatar,
            height: sizes.avatar,
            borderRadius: sizes.avatar / 2,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: tone ? mark.background : colors.surface2,
          }}
        >
          <Icon
            name={icon}
            color={tone ? mark.foreground : colors.foregroundMuted}
            role="symbol"
          />
        </View>
        <T bold flex size={sizes.control} muted={!tone}>
          {label}
        </T>
        <T muted size={sizes.secondary} tabular>
          {count}
        </T>
      </Pressable>
      {target && (
        <Button
          small
          selected
          label={"移入 · " + incoming}
          help={"移入 " + label}
          on={target}
        />
      )}
    </View>
  );
}

function Entry({
  w,
  host,
  active,
  moved,
  context,
  origin,
  toggle,
  restore,
}: {
  w: W;
  host?: Host;
  active: boolean;
  moved: boolean;
  context?: string;
  origin?: string;
  toggle: () => void;
  restore: () => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [hover, setHover] = useState(false);
  const [focused, focus] = useState(false);
  const where = [context, host?.label || w.ref.hostId, w.directory]
    .filter(Boolean)
    .join(" · ");
  return (
    <View
      style={{
        ...row,
        marginLeft: sizes.indent,
        paddingLeft: 6,
        borderLeftWidth: 2,
        // A workspace moved by hand keeps an accent rail, so overrides stand
        // out from what the host reported.
        borderLeftColor: moved ? colors.accentText : colors.border,
      }}
    >
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={folderTitle(w)}
        aria-checked={active}
        onPress={toggle}
        onHoverIn={() => setHover(true)}
        onHoverOut={() => setHover(false)}
        onFocus={() => focus(keyboardFocus())}
        onBlur={() => focus(false)}
        style={{
          ...row,
          flex: 1,
          alignItems: "flex-start",
          minHeight: sizes.hit,
          padding: 6,
          borderRadius: sizes.radius,
          borderWidth: 1,
          borderColor: focused ? colors.accentText : "transparent",
          backgroundColor: active
            ? colors.selection
            : hover
              ? colors.surface0
              : undefined,
          cursor: "pointer",
        }}
      >
        <View style={{ paddingTop: 1 }}>
          <Icon
            name={active ? "checked" : "unchecked"}
            color={active ? colors.accent : colors.foregroundMuted}
            role="symbol"
          />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T bold size={sizes.control} lines={2}>
            {folderTitle(w)}
          </T>
          <T muted size={sizes.secondary} lines={2}>
            {where}
          </T>
        </View>
      </Pressable>
      {origin && <Origin name={origin} restore={restore} />}
    </View>
  );
}

// Where the workspace came from, as a way back.
function Origin({ name, restore }: { name: string; restore: () => void }) {
  const colors = useColors();
  const sizes = useSizes();
  const [hover, setHover] = useState(false);
  const [focused, focus] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={"恢复到 " + name}
      onPress={restore}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      onFocus={() => focus(keyboardFocus())}
      onBlur={() => focus(false)}
      style={{
        ...row,
        gap: 3,
        maxWidth: "38%",
        minHeight: sizes.hit,
        minWidth: sizes.hit,
        justifyContent: "center",
        paddingHorizontal: 6,
        borderRadius: sizes.radius,
        borderWidth: 1,
        borderColor: focused ? colors.accentText : "transparent",
        backgroundColor: hover ? colors.surface2 : undefined,
        cursor: "pointer",
      }}
    >
      <Icon name="undo" color={colors.foregroundMuted} role="symbol" />
      <T muted size={sizes.secondary}>
        {name}
      </T>
    </Pressable>
  );
}
