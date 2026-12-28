import { type Chat, type Connection, type Profile, type Row, PAGE_SIZE, uniqueId } from "./model.ts";

const examples = [
  ["review", "星港移动端布局走查", "orbit-ui", "codex", "attention"],
  ["route", "优化地图离线路线", "atlas", "claude", "running"],
  ["theme", "整理深色主题色板", "orbit-ui", "claude", "done"],
  ["search", "搜索索引增量更新", "catalog", "codex", "running"],
  ["sync", "检查同步失败的重试策略", "atlas", "codex", "done"],
  ["scope", "确认导出的文件范围", "catalog", "opencode", "attention"],
  ["history", "回归长会话分页", "orbit-ui", "codex", "done"],
  ["snap", "更新组件快照", "orbit-ui", "claude", "done"],
  ["readme", "补充启动说明", "atlas", "codex", "done"],
  ["preview", "预览图加载优化", "catalog", "copilot", "done"],
  ["mobile", "检查横屏键盘遮挡", "orbit-ui", "claude", "done"],
  ["release", "准备发布说明", "atlas", "codex", "done"],
] as const;
export const sampleProfiles: Profile[] = [
  { id: "desk", title: "工作室 Mac", target: "", remember: false },
  { id: "mini", title: "构建机", target: "", remember: false },
];
export function demo(profile: Profile): Connection {
  const desk = profile.id === "desk";
  const at = (minutes: number) => new Date(Date.now() - minutes * 60000).toISOString();
  const chats: Chat[] = examples.flatMap(([id, name, project, provider, stage], index) => {
    if ((index % 3 !== 2) !== desk) return [];
    const pending: Chat["pending"] =
      id === "review"
        ? [
            {
              id: "permit",
              name: "运行命令",
              provider,
              kind: "tool",
              title: "运行移动端回归测试",
              description: "将在 orbit-ui 工作区执行下面的命令。",
              input: { command: "npm run test:mobile" },
            },
          ]
        : id === "scope"
          ? [
              {
                id: "choice",
                name: "导出范围",
                provider,
                kind: "question",
                title: "需要确认导出范围",
                input: {
                  questions: [
                    {
                      header: "内容",
                      question: "这次要导出哪些数据？",
                      options: [{ label: "只导出目录" }, { label: "目录与详情" }],
                      multiSelect: false,
                    },
                  ],
                },
              },
            ]
          : [];
    return [
      {
        id,
        name,
        project,
        provider,
        stage,
        updatedAt: at([1, 3, 7, 12, 25, 37, 57, 88, 147, 216, 900, 1600][index]),
        workspaceId: project,
        status: stage === "running" ? "running" : "idle",
        model: provider === "codex" ? "Codex" : provider === "claude" ? "Sonnet" : "",
        pending,
      },
    ];
  });
  const history = new Map<string, Row[]>(),
    watchers = new Map<string, Set<() => void>>();
  let changed = () => {},
    closed = false;
  const row = (role: Row["role"], text: string, minutes = 0): Row => ({
    key: uniqueId(),
    role,
    text,
    time: at(minutes),
  });
  for (const chat of chats) {
    const rows: Row[] =
      chat.id === "review"
        ? [
            row("user", "帮我看一下手机横屏时，输入框和返回按钮会不会被键盘挡住。", 9),
            row("tool", "检查了 3 个视口 · 已完成", 7),
            row(
              "assistant",
              "窄屏和横屏的初步检查都已完成。**输入框会跟随键盘上移**，返回按钮固定在顶部。\n\n- 320 px 竖屏能滚到最后一条消息\n- 667 px 横屏可切换会话并恢复草稿\n\n接下来需要跑一遍完整的移动端测试。",
              2,
            ),
          ]
        : chat.id === "history"
          ? Array.from({ length: 71 }, (_, i) =>
              row(
                i % 3 === 0 ? "user" : "assistant",
                "第 " +
                  (i + 1) +
                  " 条记录" +
                  (i === 70 ? "\n\n```ts\nconst limit = 24;\n```\n\n这条消息位于最新一页。" : ""),
                80 - i,
              ),
            )
          : [
              row("user", chat.name, 75),
              row(
                "assistant",
                chat.pending.length
                  ? "已整理可用的选项，等你确认后继续。"
                  : chat.stage === "running"
                    ? "已完成第一轮检查，正在核对边界情况。"
                    : "**已完成**\n\n涉及的文件和测试都已检查，可以继续下一步。",
                25,
              ),
            ];
    history.set(chat.id, rows);
  }
  function push(id: string, role: Row["role"], text: string, stage: Chat["stage"]) {
    if (closed) return;
    const i = chats.findIndex((a) => a.id === id);
    const chat = chats[i];
    chats[i] = {
      ...chat,
      updatedAt: at(0),
      status: stage === "running" ? "running" : "idle",
      stage,
      pending: [],
    };
    history.get(id)!.push(row(role, text));
    changed();
    watchers.get(id)?.forEach((fn) => fn());
  }
  function simulate(id: string) {
    setTimeout(() => {
      if (chats.find((c) => c.id === id)?.stage === "running")
        push(id, "assistant", "已在本地演示中收到。没有向主机或模型发送任何数据。", "done");
    }, 1250);
  }
  return {
    async start(state, update) {
      changed = update;
      state({ state: "online", serverId: profile.id, hostname: profile.title, version: "演示" });
    },
    close() {
      closed = true;
      watchers.clear();
    },
    resume() {},
    async list() {
      return { items: chats.slice() };
    },
    async options() {
      return {
        workspaces: [...new Set(chats.map((a) => a.project))].map((id) => ({
          id,
          name: id,
          cwd: "/samples/" + id,
        })),
        providers: ["codex", "claude", "opencode"],
      };
    },
    async usage() {
      return [
        { id: "codex", label: "Codex · 5 小时", percent: desk ? 82 : 56 },
        { id: "claude", label: "Claude Code · 本周", percent: desk ? 46 : 27 },
      ];
    },
    async create({ id: workspaceId }, provider, text, id) {
      const a: Chat = {
        id,
        name: text.slice(0, 45),
        provider,
        model: "",
        project: workspaceId,
        workspaceId,
        status: "running",
        stage: "running",
        pending: [],
        updatedAt: at(0),
      };
      chats.unshift(a);
      history.set(id, [row("user", text)]);
      simulate(id);
      changed();
      return a;
    },
    async page(agent, dir, cursor) {
      const rows = history.get(agent)!;
      const end =
        cursor && dir === "before"
          ? cursor.seq
          : cursor && dir === "after"
            ? Math.min(rows.length, cursor.seq + PAGE_SIZE)
            : rows.length;
      const start = Math.max(0, end - PAGE_SIZE);
      return {
        rows: rows.slice(start, end),
        before: start ? { epoch: agent, seq: start } : undefined,
        after: end < rows.length ? { epoch: agent, seq: end } : undefined,
      };
    },
    watch(id, fn) {
      let group = watchers.get(id);
      if (!group) watchers.set(id, (group = new Set()));
      group.add(fn);
      return () => {
        group.delete(fn);
      };
    },
    async send(id, text) {
      push(id, "user", text, "running");
      simulate(id);
      return "sent";
    },
    async respond(id, req, r) {
      if (!chats.find((a) => a.id === id)?.pending.some((p) => p.id === req))
        throw new Error("请求已过期");
      push(
        id,
        "note",
        r.behavior === "deny" ? "已拒绝" : r.updatedInput ? "已提交回答" : "已同意本次操作",
        "done",
      );
    },
    async stop(id) {
      push(id, "note", "已停止本轮任务", "done");
    },
  };
}
