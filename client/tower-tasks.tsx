import React, { useMemo, useState } from "react";
import { View } from "react-native";
import type { Nav } from "./list";
import { Tool } from "./icons";
import { tasks, type NodeRow } from "./model";
import { elapsed } from "./time";
import { taskLabel, titleLimit, updateItem, type Task } from "./tower-data";
import { Card, Heading, OpenIssue, Paginator, usePage } from "./tower-ui";
import { useDraft, type TaskBoard } from "./use-board";
import {
  Button,
  Input,
  Segmented,
  T,
  row,
  useColors,
  useInk,
  useSizes,
  wrap,
} from "./ui";

const filters = [
  { label: "待办", value: "open" },
  { label: "已完成", value: "done" },
  { label: "全部任务", value: "all" },
] as const;

function Item({
  task,
  store,
  session,
  nav,
  selected,
}: {
  task: Task;
  store: TaskBoard;
  session?: NodeRow;
  nav: Nav;
  selected: boolean;
}) {
  const [edit, change] = useState<"title" | "remove" | "">("");
  const [draft, set] = useState(task.title);
  const { board, save, busy } = store;
  const sizes = useSizes(),
    ink = useInk(),
    colors = useColors();
  const { source, done, title } = task;
  const origin =
    source.kind === "issue"
      ? source.repo + "#" + source.number
      : source.kind === "session"
        ? session
          ? "会话 · " + (session.w?.projectDisplayName || "未分组")
          : "关联会话暂不可用"
        : "手动添加";
  const current = !done && board.active === task.id;
  function update(patch: Pick<Partial<Task>, "title" | "done"> | null) {
    return save(updateItem(board, task.id, patch));
  }
  const next = taskLabel(draft);
  const canSave = !!next && next !== title && !busy;
  async function rename() {
    if (canSave && (await update({ title: next }))) change("");
  }
  return (
    <Card inset accent={current || selected ? ink.trace : undefined}>
      <View style={{ ...row, alignItems: "flex-start" }}>
        <Tool
          icon={done ? "checked" : "unchecked"}
          label={(done ? "恢复任务 " : "完成任务 ") + title}
          selected={done}
          disabled={busy || !!edit}
          on={() => void update({ done: !done })}
        />
        <View
          style={{
            flex: 1,
            minWidth: 0,
            gap: 3,
            paddingTop: sizes.finger ? 4 : 1,
          }}
        >
          <T lines={4} bold={!done} color={done ? ink.soft : ink.paper}>
            {title}
          </T>
          <T lines={2} muted size={sizes.secondary}>
            {current ? "当前任务 · " : done ? "已完成 · " : ""}
            {origin} · {elapsed(new Date(task.created).toISOString())}
          </T>
        </View>
      </View>
      {edit === "title" ? (
        <>
          <Input
            focus
            value={draft}
            set={set}
            placeholder="任务标题"
            maxLength={titleLimit}
            disabled={busy}
            submit={() => void rename()}
            escape={() => change("")}
          />
          <View style={{ ...row, justifyContent: "flex-end", gap: 8 }}>
            <Button small label="取消" on={() => change("")} disabled={busy} />
            <Button
              small
              label="保存"
              selected
              on={() => void rename()}
              disabled={!canSave}
            />
          </View>
        </>
      ) : edit === "remove" ? (
        <>
          <T lines={3} size={sizes.control} color={colors.statusDanger}>
            从此设备删除这条任务？关联的会话和 Issue 会保留。
          </T>
          <View style={{ ...row, justifyContent: "flex-end", gap: 8 }}>
            <Button small label="取消" on={() => change("")} disabled={busy} />
            <Button
              small
              destructive
              label="确认删除"
              disabled={busy}
              on={() => void update(null)}
            />
          </View>
        </>
      ) : (
        <View style={{ ...wrap, gap: 8 }}>
          {source.kind === "issue" && <OpenIssue issue={source} />}
          {session?.a && (
            <Button
              small
              label="回到会话"
              help={"回到会话 " + session.name}
              on={() => nav.agent(session.a!)}
            />
          )}
          <View style={{ flex: 1 }} />
          {!done && (
            <Tool
              icon="pin"
              label={(current ? "取消当前任务 " : "设为当前任务 ") + title}
              selected={current}
              disabled={busy}
              on={() => void save({ ...board, active: current ? "" : task.id })}
            />
          )}
          <Tool
            icon="edit"
            label={"编辑任务 " + title}
            disabled={busy}
            on={() => {
              set(title);
              change("title");
            }}
          />
          <Tool
            icon="remove"
            label={"删除任务 " + title}
            disabled={busy}
            on={() => change("remove")}
          />
        </View>
      )}
    </Card>
  );
}

export function TaskList({
  store,
  root,
  nav,
  focus,
  jump,
}: {
  store: TaskBoard;
  root: NodeRow;
  nav: Nav;
  focus?: string;
  jump?: () => void;
}) {
  const { board, busy } = store;
  const [draft, set] = useDraft(store, "new-task");
  const [filter, choose] = useState<(typeof filters)[number]["value"]>(
    board.items.find((item) => item.id === focus)?.done ? "done" : "open",
  );
  const [pinned, pin] = useState(focus);
  const sessions = useMemo(
    () => new Map(tasks(root).map((item) => [item.key, item])),
    [root],
  );
  const items = board.items.filter(
    (item) => filter === "all" || item.done === (filter === "done"),
  );
  const first = items.findIndex((item) => item.id === (pinned || board.active));
  if (first > 0) items.unshift(...items.splice(first, 1));
  const pages = usePage(items.length, 6);
  const done = board.items.filter((item) => item.done).length;
  const ink = useInk();
  async function add() {
    if (!taskLabel(draft) || busy) return;
    if (await store.add(draft, { kind: "manual" })) {
      set("");
      choose("open");
      pin(undefined);
      pages.select(0);
    }
  }
  return (
    <Card>
      <Heading
        name={"任务 · " + (board.items.length - done) + " 项待办"}
        note="此设备的全部项目。勾选只更新本地清单。"
      >
        <T muted tabular>
          {done} / {board.items.length} 已完成
        </T>
      </Heading>
      <View
        style={{
          height: 4,
          borderRadius: 2,
          overflow: "hidden",
          backgroundColor: ink.cell,
        }}
      >
        <View
          style={{
            height: 4,
            backgroundColor: ink.fuel.ok,
            width: ((100 * done) / Math.max(1, board.items.length) +
              "%") as `${number}%`,
          }}
        />
      </View>
      <View style={{ ...row, gap: 8 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Input
            value={draft}
            set={set}
            placeholder="添加一条任务"
            maxLength={titleLimit}
            disabled={busy}
            submit={() => void add()}
            escape={() => set("")}
          />
        </View>
        <Button
          label="添加"
          selected
          disabled={busy || !taskLabel(draft)}
          on={() => void add()}
        />
      </View>
      {jump && <Button small label="从会话加入任务" on={jump} />}
      <Segmented
        label="任务状态"
        value={filter}
        options={filters}
        change={(value) => {
          choose(value);
          pin(undefined);
          pages.select(0);
        }}
      />
      {!items.length && (
        <View style={{ paddingVertical: 18, alignItems: "center" }}>
          <T lines={3} muted>
            {filter === "done"
              ? "完成的任务会出现在这里。"
              : board.items.length
                ? "待办已清空，可以在「已完成」里恢复任务。"
                : "可以直接添加，也可以从会话、驾驶舱或 Issue 加入任务。"}
          </T>
        </View>
      )}
      {items.slice(pages.offset, pages.offset + 6).map((task) => (
        <Item
          key={task.id}
          task={task}
          store={store}
          selected={task.id === pinned}
          session={
            task.source.kind === "session"
              ? sessions.get(task.source.key)
              : undefined
          }
          nav={nav}
        />
      ))}
      <Paginator {...pages} />
    </Card>
  );
}
