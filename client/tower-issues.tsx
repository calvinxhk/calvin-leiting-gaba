import React, { useState } from "react";
import { View } from "react-native";
import { Tool } from "./icons";
import {
  issueUrl,
  repoName,
  type issueMentions,
  type rankIssues,
} from "./issues";
import type { Nav } from "./list";
import type { NodeRow } from "./model";
import { connectRepo } from "./tower-data";
import { elapsed } from "./time";
import {
  AddTask,
  Card,
  Heading,
  OpenIssue,
  Paginator,
  usePage,
  type Go,
} from "./tower-ui";
import { Button, Input, T, row, wrap, useInk, useSizes } from "./ui";
import { useDraft, type Feed, type TaskBoard } from "./use-board";

type Props = {
  feed: Feed;
  ranked: ReturnType<typeof rankIssues>;
  store: TaskBoard;
  nav: Nav;
  go: Go;
};

function Connection({
  feed,
  store,
  project,
}: Pick<Props, "feed" | "store"> & { project?: NodeRow }) {
  const { repo, loading, error, updated } = feed;
  const { busy, board, save } = store;
  const key = "repo:" + (project?.key ?? "") + "|" + repo;
  const [edit, show] = useState(() => store.drafts.has(key));
  const [value, set] = useDraft(store, key, repo);
  const ink = useInk(),
    sizes = useSizes();
  const next = repoName(value);
  async function connect(name: string) {
    if (busy || name === repo) return;
    if (await save(connectRepo(board, project?.key ?? "", name))) {
      show(false);
      set(repo);
    }
  }
  return (
    <>
      {repo && !edit ? (
        <>
          <View style={{ ...row, gap: 8 }}>
            <T flex bold lines={2} color={ink.trace}>
              {repo}
            </T>
            <Tool
              icon="rotateRight"
              label="刷新 Issue"
              disabled={loading}
              on={feed.refresh}
            />
            <Button
              small
              label="管理"
              help="管理公开仓库"
              on={() => {
                set(repo);
                show(true);
              }}
            />
          </View>
          {loading && <T muted>正在读取公开 Issue…</T>}
          {!!error && (
            <T color={ink.fuel.danger} lines={4}>
              {error}
              {updated ? " 以下保留上次读取结果。" : ""}
            </T>
          )}
          {!!updated && (
            <T size={sizes.secondary} muted lines={3}>
              {elapsed(new Date(updated).toISOString())}更新 · 从最近更新的 50
              条开放记录中排除 PR，优先推荐会话提及和高优先级标签。
            </T>
          )}
        </>
      ) : (
        <>
          <T size={sizes.control} muted lines={4}>
            关联一个公开仓库后，打开驾驶舱或 Issue 时自动读取。仅向 GitHub
            请求这个仓库的公开列表，匹配会话在本机完成。
          </T>
          <Input
            value={value}
            set={set}
            placeholder="所有者/仓库名"
            maxLength={190}
            submit={() => next && void connect(next)}
            disabled={busy}
            escape={() => {
              set(repo);
              show(false);
            }}
          />
          {!!value.trim() && !next && (
            <T lines={2} color={ink.fuel.warning}>
              请输入「所有者/仓库名」或 GitHub 仓库网址。
            </T>
          )}
          <View style={{ ...wrap, gap: 8, justifyContent: "flex-end" }}>
            {!!repo && (
              <>
                <Button
                  small
                  destructive
                  label="断开"
                  help="断开公开仓库"
                  disabled={busy}
                  on={() => void connect("")}
                />
                <View style={{ flex: 1 }} />
                <Button
                  small
                  label="取消"
                  on={() => {
                    set(repo);
                    show(false);
                  }}
                  disabled={busy}
                />
              </>
            )}
            <Button
              small
              selected
              label={repo ? "更换仓库" : "关联公开仓库"}
              disabled={busy || !next || next === repo}
              on={() => void connect(next)}
            />
          </View>
        </>
      )}
    </>
  );
}

function IssueRow({
  item,
  store,
  nav,
  go,
}: Pick<Props, "store" | "nav" | "go"> & { item: Props["ranked"][number] }) {
  const { issue, reason, session } = item;
  const ink = useInk(),
    sizes = useSizes();
  const time = elapsed(issue.updated);
  return (
    <Card inset>
      <View style={row}>
        <T flex bold lines={2} size={sizes.control} color={ink.trace}>
          #{issue.number} · {reason}
        </T>
        {!!time && (
          <T muted size={sizes.secondary}>
            {time}
          </T>
        )}
      </View>
      <T bold lines={4}>
        {issue.title}
      </T>
      <View style={{ ...wrap, gap: 8 }}>
        <OpenIssue issue={issue} />
        <AddTask
          store={store}
          title={issue.title}
          source={{ kind: "issue", repo: issue.repo, number: issue.number }}
          go={go}
        />
        {session?.a && (
          <Button
            small
            label="关联会话"
            help={"打开关联会话 " + session.name}
            on={() => nav.agent(session.a!)}
          />
        )}
      </View>
    </Card>
  );
}

export function IssueHighlights({ feed, ranked, store, nav, go }: Props) {
  const first = ranked.find(({ issue }) => !store.sources.has(issueUrl(issue)));
  const ink = useInk();
  return (
    <Card>
      <Heading
        name="Issue 推荐"
        note={feed.repo || "关联公开仓库后，按会话提及、标签和更新时间推荐。"}
      >
        <Button
          small
          label={feed.repo ? "查看全部" : "关联仓库"}
          on={() => go("issues")}
        />
      </Heading>
      {!!feed.error && (
        <T lines={3} color={ink.fuel.warning}>
          {feed.error}
          {feed.updated ? " 以下为上次结果。" : ""}
        </T>
      )}
      {first ? (
        <IssueRow item={first} store={store} nav={nav} go={go} />
      ) : feed.repo && !feed.error ? (
        <T muted lines={2}>
          {feed.loading
            ? "正在读取…"
            : ranked.length
              ? "本次推荐均已加入任务。"
              : "本次没有可推荐的开放 Issue。"}
        </T>
      ) : null}
    </Card>
  );
}

export function IssueList({
  feed,
  ranked,
  store,
  nav,
  go,
  mentions,
  errors,
  project,
  names,
}: Props & {
  mentions: ReturnType<typeof issueMentions>;
  errors: NodeRow[];
  project?: NodeRow;
  names: ReadonlyMap<string, string>;
}) {
  const matching = new Set(ranked.map(({ issue }) => issueUrl(issue)));
  const refs = [...mentions.values()].filter(
    (ref) => !matching.has(issueUrl(ref)),
  );
  const pages = usePage(ranked.length, 5);
  const links = usePage(refs.length, 4);
  const sizes = useSizes(),
    ink = useInk();
  return (
    <>
      <Card>
        <Heading
          name="GitHub Issue"
          note={
            project
              ? "项目仓库 · " + project.name + "。切换项目时自动切换推荐。"
              : "全部项目 · 可在星图中选中项目，再为它单独关联仓库。"
          }
        />
        <Connection store={store} feed={feed} project={project} />
        {!!feed.updated && !ranked.length && !feed.loading && (
          <T muted lines={3}>
            这批记录中没有开放的 Issue。
          </T>
        )}
        {ranked.slice(pages.offset, pages.offset + 5).map((item) => (
          <IssueRow
            key={issueUrl(item.issue)}
            item={item}
            store={store}
            nav={nav}
            go={go}
          />
        ))}
        <Paginator {...pages} />
      </Card>
      {!!refs.length && (
        <Card>
          <Heading
            name="会话中的引用"
            note="来自当前范围内的会话标题，未核实这些编号在 GitHub 上的状态。"
          />
          {refs.slice(links.offset, links.offset + 4).map((ref) => (
            <Card inset key={issueUrl(ref)}>
              <T bold color={ink.trace} lines={2}>
                {ref.repo}#{ref.number}
              </T>
              <T lines={2} size={sizes.control}>
                {ref.session.name}
              </T>
              <View style={{ ...wrap, gap: 8 }}>
                <OpenIssue issue={ref} />
                <Button
                  small
                  label="关联会话"
                  help={"打开关联会话 " + ref.session.name}
                  on={() => nav.agent(ref.session.a!)}
                />
                <AddTask
                  store={store}
                  title={ref.repo + "#" + ref.number}
                  source={{ kind: "issue", repo: ref.repo, number: ref.number }}
                  go={go}
                />
              </View>
            </Card>
          ))}
          <Paginator {...links} />
        </Card>
      )}
      {!!errors.length && (
        <Card>
          <Heading
            name="本地待排查"
            note={
              errors.length +
              " 个会话报告异常。以下建议仅来自当前范围内的会话。"
            }
          >
            <Button small label="去驾驶舱" on={() => go("cockpit")} />
          </Heading>
          {errors.slice(0, 2).map((item) => (
            <Card key={item.key} inset>
              <T size={sizes.secondary} lines={2} color={ink.fuel.danger}>
                {item.w?.projectDisplayName || "未分组"} ·{" "}
                {names.get(item.a!.ref.hostId) ?? item.a!.ref.hostId} ·{" "}
                {elapsed(item.a!.lastActivityAt)}
              </T>
              <T bold lines={2}>
                {item.name}
              </T>
              <View style={{ ...wrap, gap: 8 }}>
                <Button
                  small
                  label="查看异常"
                  help={"查看异常 " + item.name}
                  on={() => nav.agent(item.a!)}
                />
                <AddTask
                  store={store}
                  title={"排查 · " + item.name}
                  source={{ kind: "session", key: item.key }}
                  go={go}
                />
              </View>
            </Card>
          ))}
        </Card>
      )}
    </>
  );
}
