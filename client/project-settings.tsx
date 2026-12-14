import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { FlatList, TextInput } from "@getpaseo/plugin/client/ui";
import { projectVisible, type Config, type NodeRow } from "./model";
import {
  setProjectCreator,
  setProjectVisible,
  showAllProjects,
  toggleEmptyProjects,
} from "./project-preferences";
import { Icon, Tool, tooltip } from "./icons";
import { overviewName } from "./design";
import { Button, T, Panel, useColors, row, wrap, useSizes } from "./ui";

type Editor = { key: string; name: string };
export function ProjectSettings({
  projects,
  config,
  saving,
  save,
  close,
}: {
  projects: NodeRow[];
  config: Config;
  saving: boolean;
  save: (next: Config) => Promise<boolean>;
  close: () => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [editor, edit] = useState<Editor>();
  const [hovered, hover] = useState("");
  const visibleCount = projects.filter((project) =>
    projectVisible(project, config),
  ).length;
  const canReset =
    config.hideEmptyProjects ||
    Object.keys(config.projectVisibility).length > 0;
  async function submit(next: Editor) {
    if (await save(setProjectCreator(config, next.key, next.name)))
      edit(undefined);
  }

  return (
    <View style={{ flex: 1, minHeight: 0, gap: 6 }}>
      <View style={row}>
        <T flex bold>
          {sizes.finger ? "已显示" : "项目显示 ·"} {visibleCount}/
          {projects.length}
        </T>
        <Button small label="完成" disabled={saving} on={close} />
      </View>
      <View style={wrap}>
        <Button
          small
          label="隐藏空项目"
          selected={config.hideEmptyProjects}
          disabled={saving}
          on={() => void save(toggleEmptyProjects(config))}
        />
        <Button
          small
          label="全部显示"
          disabled={saving || !canReset}
          on={() => void save(showAllProjects(config))}
        />
      </View>
      <T muted size={sizes.secondary} lines={3}>
        点眼睛显示或隐藏，点人像填写创建者。仅影响本机侧栏和{overviewName}。
      </T>
      <FlatList
        data={projects}
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        keyExtractor={(project) => project.key}
        ListEmptyComponent={<T muted>暂无在线项目</T>}
        renderItem={({ item: project }) => {
          const { key, name, total } = project;
          const visible = projectVisible(project, config);
          const creator = config.projectCreators[key];
          const editing = editor?.key === key;
          const label = (visible ? "隐藏项目 " : "显示项目 ") + name;
          return (
            <View style={{ paddingVertical: 2 }}>
              <View style={{ ...row, gap: 2 }}>
                <Pressable
                  ref={tooltip(label)}
                  accessibilityRole="switch"
                  accessibilityLabel={"显示项目 " + name}
                  aria-checked={visible}
                  disabled={saving}
                  onHoverIn={() => hover(key)}
                  onHoverOut={() => hover("")}
                  onPress={() =>
                    void save(setProjectVisible(config, project, !visible))
                  }
                  style={({ pressed }) => ({
                    ...row,
                    flex: 1,
                    gap: 8,
                    minHeight: Math.max(36, sizes.hit),
                    paddingHorizontal: 6,
                    paddingVertical: 4,
                    borderRadius: 7,
                    cursor: saving ? "auto" : "pointer",
                    backgroundColor:
                      hovered === key ? colors.surface2 : undefined,
                    opacity: pressed ? 0.65 : 1,
                  })}
                >
                  <Icon
                    name={visible ? "visible" : "hidden"}
                    role="symbol"
                    color={visible ? colors.accent : colors.foregroundMuted}
                  />
                  <View style={{ flex: 1 }}>
                    <T muted={!visible} lines={2}>
                      {name}
                    </T>
                    {creator && (
                      <T size={sizes.secondary} muted>
                        创建者 · {creator}
                      </T>
                    )}
                  </View>
                  <T size={sizes.secondary} muted>
                    {visible ? String(total) : "已隐藏"}
                  </T>
                </Pressable>
                <Tool
                  icon="person"
                  label={"编辑创建者 " + name}
                  selected={editing}
                  disabled={saving}
                  on={() =>
                    edit(editing ? undefined : { key, name: creator || "" })
                  }
                />
              </View>
              {editing && (
                <Panel>
                  <T size={sizes.control} lines={2}>
                    创建者 · {name}
                  </T>
                  <TextInput
                    accessibilityLabel={"创建者姓名 " + name}
                    placeholder="输入姓名或昵称"
                    placeholderTextColor={colors.foregroundMuted}
                    value={editor.name}
                    maxLength={64}
                    autoFocus
                    editable={!saving}
                    autoCorrect={false}
                    onChangeText={(value) => edit({ key, name: value })}
                    onSubmitEditing={() => {
                      if (editor.name.trim()) void submit(editor);
                    }}
                    style={{
                      backgroundColor: colors.surface0,
                      color: colors.foreground,
                      borderColor: colors.border,
                      borderWidth: 1,
                      borderRadius: 7,
                      paddingHorizontal: 8,
                      height: Math.max(34, sizes.hit),
                      fontSize: sizes.input,
                    }}
                  />
                  <View style={wrap}>
                    <Button
                      small
                      label="保存"
                      selected
                      disabled={saving || !editor.name.trim()}
                      on={() => void submit(editor)}
                    />
                    <Button
                      small
                      label="取消"
                      disabled={saving}
                      on={() => edit(undefined)}
                    />
                    {creator && (
                      <Button
                        small
                        label="移除标注"
                        disabled={saving}
                        on={() => void submit({ key, name: "" })}
                      />
                    )}
                  </View>
                </Panel>
              )}
            </View>
          );
        }}
      />
    </View>
  );
}
