import React, { useState } from "react";
import { View, Pressable, ScrollView } from "react-native";
import {
  levels,
  sessionSorts,
  sorts,
  folderTitle,
  product,
  type Config,
  type W,
  type Host,
} from "./model";
import { Icon } from "./icons";
import { FieldSettings } from "./field-options";
import {
  Button,
  keyboardFocus,
  Input,
  T,
  Panel,
  row,
  wrap,
  useColors,
  useSizes,
} from "./ui";
export const tabs = ["项目", "排序", "字段", "归组"] as const;
export type Tab = (typeof tabs)[number];
function toggle<T>(arr: T[], item: T) {
  return arr.includes(item) ? arr.filter((v) => v !== item) : [...arr, item];
}
export function Settings({
  tab,
  c,
  save,
  hosts,
  ws,
  close,
}: {
  tab: Exclude<Tab, "项目">;
  c: Config;
  save: (next: Config) => void;
  hosts: readonly Host[];
  ws: W[];
  close: () => void;
}) {
  const [name, setName] = useState(""),
    [selected, select] = useState<string[]>([]);
  const colors = useColors();
  const sizes = useSizes();
  const [group, mode] = useState(false);
  const [hovered, setHovered] = useState("");
  const [focused, focus] = useState("");
  const key = group ? "collections" : "mapping";
  const options = group
    ? Object.values(c.collections)
    : ws.map((w) => product(w, c));
  const [limit, more] = useState(40);
  function assign(reset = false) {
    if (!selected.length || (!reset && !name.trim())) return;
    const mapping = { ...c[key] };
    for (const key of selected) {
      if (reset) delete mapping[key];
      else mapping[key] = name.trim();
    }
    save({ ...c, [key]: mapping });
    select([]);
    setName("");
  }
  return (
    <Panel>
      <View style={row}>
        <T flex bold>
          {tab === "归组"
            ? "项目与文件夹"
            : tab === "字段"
              ? "条目展示字段"
              : "各层排序"}
        </T>
        <Button small label="返回" on={close} />
      </View>
      {tab === "归组" ? (
        <>
          <View style={row}>
            {["项目", "工作区集合"].map((s, i) => (
              <Button
                small
                fill
                key={s}
                label={s}
                selected={group === !!i}
                on={() => {
                  mode(!!i);
                  select([]);
                  setName("");
                }}
              />
            ))}
          </View>
          <View style={{ ...row, gap: 6 }}>
            <Icon
              name={group ? "folder" : "product"}
              color={colors.accentText}
            />
            <T flex bold size={sizes.control}>
              {group ? "目标集合" : "目标项目"}
            </T>
            <T muted size={sizes.secondary}>
              已选 {selected.length} / {ws.length}
            </T>
          </View>
          <Input
            placeholder={group ? "输入工作区集合名" : "输入项目名"}
            value={name}
            set={setName}
            escape={close}
            submit={() => assign()}
          />
          {!!options.length && (
            <ScrollView
              horizontal
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 5, paddingBottom: 3 }}
              style={{ flexGrow: 0, flexShrink: 0 }}
            >
              {Array.from(new Set(options))
                .sort()
                .map((p) => (
                  <Button
                    key={p}
                    label={p}
                    selected={name === p}
                    small
                    on={() => setName(p)}
                  />
                ))}
            </ScrollView>
          )}
          <View style={wrap}>
            <Button
              small
              label={(group ? "归入集合 · " : "归入项目 · ") + selected.length}
              selected
              disabled={!selected.length || !name.trim()}
              on={() => assign()}
            />
            <Button
              small
              label={group ? "移出集合" : "恢复默认归组"}
              disabled={!selected.length}
              on={() => assign(true)}
            />
          </View>
          <View
            style={{
              ...wrap,
              borderTopWidth: 1,
              borderColor: colors.border,
              paddingTop: 6,
            }}
          >
            <Button
              small
              quiet
              label={"全选工作区 · " + ws.length}
              help="全选工作区"
              on={() =>
                select(
                  Array.from(
                    new Set([...selected, ...ws.map((w) => w.ref.key)]),
                  ),
                )
              }
            />
            <Button
              small
              quiet
              label="取消选择"
              disabled={!selected.length}
              on={() => select([])}
            />
          </View>
          {ws.slice(0, limit).map((w) => {
            const active = selected.includes(w.ref.key),
              h = hosts.find((h) => h.serverId === w.ref.hostId);
            return (
              <Pressable
                key={w.ref.key}
                accessibilityRole="checkbox"
                aria-checked={active}
                onFocus={() => keyboardFocus() && focus(w.ref.key)}
                onBlur={() => focus("")}
                onHoverIn={() => setHovered(w.ref.key)}
                onHoverOut={() => setHovered("")}
                onPress={() => select(toggle(selected, w.ref.key))}
                style={{
                  cursor: "pointer",
                  minHeight: sizes.hit,
                  justifyContent: "center",
                  borderWidth: 1,
                  borderColor:
                    focused === w.ref.key ? colors.accentText : "transparent",
                  backgroundColor: active
                    ? colors.selection
                    : hovered === w.ref.key
                      ? colors.surface0
                      : undefined,
                  opacity: hovered === w.ref.key && active ? 0.8 : 1,
                  padding: 6,
                  borderRadius: 6,
                }}
              >
                <View style={row}>
                  <Icon
                    name={active ? "checked" : "unchecked"}
                    color={active ? colors.accent : colors.foregroundMuted}
                    role="symbol"
                  />
                  <T bold size={sizes.control} flex lines={2}>
                    {folderTitle(w)} · {product(w, c)}
                    {c.collections[w.ref.key]
                      ? " / " + c.collections[w.ref.key]
                      : ""}
                  </T>
                </View>
                <T size={sizes.secondary} muted lines={3}>
                  {h?.label || w.ref.hostId} · {w.directory}
                </T>
              </Pressable>
            );
          })}
          {ws.length > limit && (
            <Button
              label={"显示更多目录 · 剩余 " + (ws.length - limit)}
              on={() => more(limit + 40)}
            />
          )}
        </>
      ) : tab === "字段" ? (
        <FieldSettings config={c} save={save} />
      ) : (
        <>
          {(
            [
              "product",
              ...(c.workspaceView === "auto" ? ["folder" as const] : []),
              "agent",
            ] as const
          ).map((k) => (
            <View key={k} style={{ gap: 6, paddingVertical: 6 }}>
              <View style={{ ...row, gap: 6 }}>
                <Icon name={k} color={colors.accentText} />
                <T flex bold size={sizes.control}>
                  {levels[k]}
                </T>
                <Icon
                  name={
                    c.sort[k] === "自定义"
                      ? "grip"
                      : c.sort[k] === "名称"
                        ? "up"
                        : "lower"
                  }
                  color={colors.foregroundMuted}
                />
                <T size={sizes.secondary} muted>
                  {c.sort[k] === "创建时间" ? "新建在前" : c.sort[k]}
                </T>
              </View>
              <View style={wrap}>
                {(k === "agent" ? sessionSorts : sorts).map((s) => (
                  <Button
                    key={s}
                    small
                    label={s === "名称" ? "名称升序" : s}
                    selected={c.sort[k] === s}
                    on={() => save({ ...c, sort: { ...c.sort, [k]: s } })}
                  />
                ))}
              </View>
            </View>
          ))}
        </>
      )}
    </Panel>
  );
}
