import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: ["client/archive.ts"],
  write: false,
  bundle: true,
  platform: "node",
  format: "esm",
});
const { archiveSession, archiveWorkspace, subscribe, isPending } = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);
const ref = { key: "mini:one", hostId: "mini", id: "one" };
const clientFor = (archive) => (hostId) => ({
  agents: { ref: (id) => ({ archive: () => archive(hostId, id) }) },
});

test("同 ID 的会话按主机归档，侧栏和主区域不能重复提交", async () => {
  const calls = [];
  const gate = Promise.withResolvers();
  const client = clientFor((hostId, id) => {
    calls.push([hostId, id]);
    return gate.promise;
  });
  const first = archiveSession(ref, client);
  assert.equal(isPending(ref.key), true);
  assert.equal(await archiveSession(ref, client), false);
  const other = archiveSession(
    { ...ref, key: "studio:one", hostId: "studio" },
    client,
  );
  assert.deepEqual(calls, [
    ["mini", "one"],
    ["studio", "one"],
  ]);
  gate.resolve({ archivedAt: "2026-12-14" });
  assert.equal(await first, true);
  assert.equal(await other, true);
  assert.equal(isPending(ref.key), false);
});

test("主机连接失败后解除锁定，允许重试", async () => {
  const states = [];
  const unsubscribe = subscribe(() => states.push(isPending(ref.key)));
  await assert.rejects(
    archiveSession(ref, () => {
      throw Error("offline");
    }),
    /offline/,
  );
  await assert.rejects(
    archiveSession(
      ref,
      clientFor(async () => {
        throw Error("rejected");
      }),
    ),
    /rejected/,
  );
  unsubscribe();
  assert.deepEqual(states, [true, false, true, false]);
  assert.equal(
    await archiveSession(
      ref,
      clientFor(async () => ({ archivedAt: "2026-12-14" })),
    ),
    true,
  );
});

test("工作区归档被阻止时展示所有警告，没有归档时间也不能报成功", async () => {
  const archive = (result) =>
    archiveWorkspace(ref, () => ({
      workspaces: {
        ref: () => ({
          archive(...args) {
            assert.deepEqual(args, []);
            return Promise.resolve(result);
          },
        }),
      },
    }));
  await assert.rejects(
    archive({
      archivedAt: null,
      error: "only a summary",
      warnings: [
        {
          code: "agents.running",
          params: { count: 2 },
          message: "Running agents",
        },
        {
          code: "directory.not_empty",
          params: { entries: 3 },
          message: "Files",
        },
        { message: "还有部署任务", plugin: { id: "demo", name: "示例" } },
        { code: "unknown", message: "自定义警告" },
      ],
    }),
    /2 个会话.*\n.*3 项.*\n.*示例.*还有部署任务\n.*自定义警告/,
  );
  await assert.rejects(
    archive({ archivedAt: null, error: null }),
    /未确认归档/,
  );
  assert.equal(isPending(ref.key), false);
});
