import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { fields, levels, type Level, type Config } from "./model";
import { Icon } from "./icons";
import { Button, row, wrap, T, useColors, useSizes, keyboardFocus } from "./ui";

const editableLevels = ["product", "agent", "folder"] as const;
const fieldHints = {
  product: "项目名始终显示。创建者在项目设置中标注。",
  agent: "标题始终显示。跨主机项目会自动标出主机。",
  folder: "多个工作区时默认分层。点击项目旁的文件夹可查看完整目录与主机。",
};

export function FieldOptions({
  level,
  selected,
  change,
  disabled = false,
}: {
  level: Level;
  selected: string[];
  change: (next: string[]) => void;
  disabled?: boolean;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [hovered, hover] = useState("");
  const [focused, focus] = useState("");
  const available = fields[level];
  return (
    <>
      <T muted size={sizes.secondary}>
        已选 {available.filter((field) => selected.includes(field)).length} /{" "}
        {available.length} 项
      </T>
      <View style={{ ...wrap, gap: 4 }}>
        {available.map((field) => {
          const checked = selected.includes(field);
          const active = hovered === field || focused === field;
          return (
            <Pressable
              key={field}
              accessibilityRole="checkbox"
              accessibilityLabel={field}
              aria-checked={checked}
              disabled={disabled}
              onHoverIn={() => hover(field)}
              onHoverOut={() => hover("")}
              onFocus={() => keyboardFocus() && focus(field)}
              onBlur={() => focus("")}
              onPress={() =>
                change(
                  checked
                    ? selected.filter((value) => value !== field)
                    : [...selected, field],
                )
              }
              style={({ pressed }) => ({
                ...row,
                flexBasis: "48%",
                flexGrow: 1,
                gap: 5,
                paddingHorizontal: 6,
                minHeight: sizes.hit,
                borderRadius: 6,
                borderWidth: 1,
                borderColor: active ? colors.accent : colors.border,
                backgroundColor: active
                  ? colors.surface2
                  : checked
                    ? colors.selection
                    : colors.surface0,
                cursor: disabled ? "auto" : "pointer",
                opacity: pressed || disabled ? 0.65 : 1,
              })}
            >
              <Icon
                name={checked ? "checked" : "unchecked"}
                color={checked ? colors.accentText : colors.foregroundMuted}
                role="symbol"
              />
              <T
                size={sizes.control}
                lines={2}
                bold={checked}
                color={checked ? colors.accentText : colors.foreground}
              >
                {field}
              </T>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

export function FieldSettings({
  config,
  save,
}: {
  config: Config;
  save: (next: Config) => void;
}) {
  const sizes = useSizes();
  const [level, setLevel] = useState<(typeof editableLevels)[number]>("agent");
  return (
    <>
      <View style={row}>
        {editableLevels.map((key) => (
          <Button
            key={key}
            small
            fill
            label={levels[key]}
            help={levels[key] + "字段"}
            selected={key === level}
            on={() => setLevel(key)}
          />
        ))}
      </View>
      <T muted size={sizes.secondary} lines={3}>
        {fieldHints[level]}
      </T>
      <FieldOptions
        level={level}
        selected={config.fields[level]}
        change={(next) =>
          save({ ...config, fields: { ...config.fields, [level]: next } })
        }
      />
    </>
  );
}
