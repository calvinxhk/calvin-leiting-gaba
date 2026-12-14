import React, { useState } from "react";
import { View, Pressable } from "react-native";
import {
  fields,
  levels,
  states,
  sorts,
  blank,
  folderTitle,
  product,
  includes,
  type Filter,
  type Config,
  type W,
  type Host,
} from "./model";
import { Button, Input, T, Panel, entries, row, wrap, useColors } from "./ui";
export const tabs = ["筛选", "排序", "字段", "归组"] as const;
export type Tab = (typeof tabs)[number];
function toggle<T>(arr: T[], item: T) {
  return arr.includes(item) ? arr.filter((v) => v !== item) : [...arr, item];
}
export function Settings({
  tab,
  c,
  save,
  f,
  filter,
  hosts,
  ws,
  close,
}: {
  tab: Tab;
  c: Config;
  save: (next: Config) => void;
  f: Filter;
  filter: (f: Filter) => void;
  hosts: readonly Host[];
  ws: W[];
  close: () => void;
}) {
  const [preset, setPreset] = useState(""),
    [name, setName] = useState(""),
    [search, setSearch] = useState(""),
    [selected, select] = useState<string[]>([]);
  const colors = useColors();
  const [group, mode] = useState(false);
  const key = group ? "collections" : "mapping";
  const options = group
    ? Object.values(c.collections)
    : ws.map((w) => product(w, c));
  const [limit, more] = useState(40);
  const list = ws.filter((w) =>
    includes(
      [
        w.directory,
        folderTitle(w),
        product(w, c),
        c.collections[w.ref.key],
        hosts.find((h) => h.serverId === w.ref.hostId)?.label,
      ].join(" "),
      search,
    ),
  );
  function assign(reset = false) {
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
            ? "产品与文件夹"
            : tab === "字段"
              ? "条目展示字段"
              : tab === "排序"
                ? "各层排序"
                : "组合筛选"}
        </T>
        <Button small label="收起" on={close} />
      </View>
      {tab === "归组" ? (
        <>
          <View style={row}>
            {["产品", "工作区集合"].map((s, i) => (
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
                  setSearch("");
                }}
              />
            ))}
          </View>
          {group ? (
            <T muted size={12} lines={6}>
              把多个目录合成一个工作区。集合按产品和主机隔离，即使名称相同也不会跨主机混合。点
              ▤ 查看原始目录。
            </T>
          ) : (
            <T muted size={12} lines={4}>
              默认按项目显示名合并。勾选任意主机上的工作区，指定同一产品名即可合并，使用不同名称可拆分。不会移动文件。
            </T>
          )}
          <Input
            placeholder={group ? "输入工作区集合名" : "输入产品名"}
            value={name}
            set={setName}
          />
          <View style={wrap}>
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
          </View>
          <Input
            placeholder="查找主机或文件夹"
            value={search}
            set={setSearch}
          />
          <View style={wrap}>
            <Button
              small
              label={"全选匹配项 · " + list.length}
              help="全选匹配项"
              on={() =>
                select(
                  Array.from(
                    new Set([...selected, ...list.map((w) => w.ref.key)]),
                  ),
                )
              }
            />
            <Button small label="取消选择" on={() => select([])} />
          </View>
          <View style={wrap}>
            <Button
              small
              label={(group ? "归入集合 · " : "归入产品 · ") + selected.length}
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
          {list.slice(0, limit).map((w) => {
            const active = selected.includes(w.ref.key),
              h = hosts.find((h) => h.serverId === w.ref.hostId);
            return (
              <Pressable
                key={w.ref.key}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: active }}
                onPress={() => select(toggle(selected, w.ref.key))}
                style={{
                  backgroundColor: active ? colors.surface2 : undefined,
                  padding: 6,
                  borderRadius: 6,
                }}
              >
                <T bold size={12}>
                  {active ? "▣" : "□"} {folderTitle(w)} · {product(w, c)}
                  {c.collections[w.ref.key]
                    ? " / " + c.collections[w.ref.key]
                    : ""}
                </T>
                <T size={11} muted lines={3}>
                  {h?.label} · {w.ref.hostId} · {w.directory}
                </T>
              </Pressable>
            );
          })}
          {list.length > limit && (
            <Button
              label={"显示更多目录 · 剩余 " + (list.length - limit)}
              on={() => more(limit + 40)}
            />
          )}
        </>
      ) : tab === "筛选" ? (
        <>
          {c.presets.map((p) => (
            <View key={p.name} style={row}>
              <Button fill small label={p.name} on={() => filter(p.filter)} />
              <Button
                small
                label="移除"
                help={"移除筛选 " + p.name}
                on={() =>
                  save({ ...c, presets: c.presets.filter((x) => x !== p) })
                }
              />
            </View>
          ))}
          <T muted size={12}>
            会话状态 · 可多选
          </T>
          <View style={wrap}>
            {entries(states).map((k) => (
              <Button
                small
                key={k}
                label={states[k]}
                selected={f.states.includes(k)}
                on={() => filter({ ...f, states: toggle(f.states, k) })}
              />
            ))}
          </View>
          <T muted size={12}>
            主机 · 不选即全部在线主机
          </T>
          <View style={wrap}>
            {hosts.map((h) => (
              <Button
                small
                key={h.serverId}
                label={
                  h.label +
                  (h.status === "online" ? "" : " · 未连接") +
                  (hosts.filter((x) => x.label === h.label).length > 1
                    ? " · " + h.serverId.slice(-6)
                    : "")
                }
                selected={f.hosts.includes(h.serverId)}
                on={() => filter({ ...f, hosts: toggle(f.hosts, h.serverId) })}
              />
            ))}
          </View>
          <Input
            placeholder="工作区标签包含…"
            value={f.tag}
            set={(tag) => filter({ ...f, tag })}
          />
          <Input
            placeholder="提供方包含…"
            value={f.provider}
            set={(provider) => filter({ ...f, provider })}
          />
          <View style={wrap}>
            {(["roots", "pinned", "background"] as const).map((k, i) => (
              <Button
                small
                key={k}
                label={["仅主会话", "仅置顶工作区", "含后台助手"][i]}
                selected={f[k]}
                on={() => filter({ ...f, [k]: !f[k] })}
              />
            ))}
          </View>
          <Input placeholder="给这组筛选命名" value={preset} set={setPreset} />
          <View style={row}>
            <Button
              small
              label={
                c.presets.some((x) => x.name === preset.trim())
                  ? "更新筛选"
                  : "保存筛选"
              }
              disabled={!preset.trim()}
              selected
              on={() => {
                save({
                  ...c,
                  presets: [
                    ...c.presets.filter((p) => p.name !== preset.trim()),
                    { name: preset.trim(), filter: f },
                  ],
                });
                setPreset("");
              }}
            />
            <Button small label="清除条件" on={() => filter(blank)} />
          </View>
        </>
      ) : (
        <>
          <T muted size={12} lines={3}>
            {tab === "字段"
              ? "名称始终显示。按点选顺序排列附加字段。"
              : "按层级独立设置。使用「调整顺序」上下移动条目后，该层切换为自定义。"}
          </T>
          {entries(levels).map((k) => (
            <View key={k} style={{ gap: 5 }}>
              <T bold size={12}>
                {levels[k]}
              </T>
              <View style={wrap}>
                {tab === "字段"
                  ? fields[k].map((s) => (
                      <Button
                        key={s}
                        small
                        label={s}
                        selected={c.fields[k].includes(s)}
                        on={() =>
                          save({
                            ...c,
                            fields: {
                              ...c.fields,
                              [k]: toggle(c.fields[k], s),
                            },
                          })
                        }
                      />
                    ))
                  : sorts.map((s) => (
                      <Button
                        key={s}
                        small
                        label={s}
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
