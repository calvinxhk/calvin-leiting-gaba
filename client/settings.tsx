import React from "react";
import { View } from "react-native";
import {
  levels,
  sessionSorts,
  sorts,
  type Config,
  type W,
  type Host,
} from "./model";
import { Icon } from "./icons";
import { FieldSettings } from "./field-options";
import { Grouping } from "./grouping";
import { Button, T, Panel, row, wrap, useColors, useSizes } from "./ui";
export const tabs = ["项目", "排序", "字段", "归组"] as const;
export type Tab = (typeof tabs)[number];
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
  const colors = useColors();
  const sizes = useSizes();
  return (
    <Panel>
      {tab !== "归组" && (
        <View style={row}>
          <T flex bold>
            {tab === "字段" ? "条目展示字段" : "各层排序"}
          </T>
          <Button small label="返回" on={close} />
        </View>
      )}
      {tab === "归组" ? (
        <Grouping c={c} save={save} hosts={hosts} ws={ws} close={close} />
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
