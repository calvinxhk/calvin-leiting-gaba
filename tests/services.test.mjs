import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents: [
      'export * from "./shared/services";',
      'export { hasWork } from "./shared/docking";',
      'export { markService } from "./client/background";',
    ].join("\n"),
    resolveDir: process.cwd(),
  },
  platform: "node",
  bundle: true,
  format: "esm",
  write: false,
});
const {
  inventory,
  resolveJobs,
  serviceKey,
  serviceLabel,
  markService,
  hasWork,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

const shell = (command, description = null) => ({
  id: "shell-a",
  kind: "shell",
  startedAt: "2026-01-10T08:00:00Z",
  command,
  description,
});
const preview = shell(
  'cd "/sample site" && python3 scripts/preview_gallery.py demo --output out --port 8080 --no-open',
  "Launch preview server",
);
const buildJob = { ...shell("npm run build"), id: "shell-b" };

test("只识别直接启动的预览或开发服务，不靠端口、时长或描述猜测", () => {
  for (const item of [
    preview,
    shell(
      "/demo/Python scripts/preview_gallery.py demo --port 8080 --no-open",
      "Launch preview server",
    ),
    shell("python -m http.server 8080"),
    shell("/usr/bin/python3.12 -m http.server --bind 127.0.0.1"),
    shell("/bin/zsh -lc 'cd /demo && npx vite preview --port 9090'"),
    shell("npm run preview -- --port=6060"),
    shell("pnpm preview", "预览服务"),
  ])
    assert.equal(
      serviceLabel(inventory([item]).jobs),
      "预览运行中",
      item.command,
    );
  for (const command of [
    "npm run dev",
    "pnpm dev",
    "yarn dev",
    "bun run dev",
    "npx -y next dev",
    "env PORT=3000 vite --host",
    "./node_modules/.bin/vite",
  ])
    assert.equal(
      serviceLabel(inventory([shell(command)]).jobs),
      "开发服务运行中",
      command,
    );
  for (const item of [
    buildJob,
    shell("npm run preview"),
    shell("vite build"),
    shell("npx vite build --watch"),
    shell("npm run dev:build"),
    shell("npm run dev && npm test"),
    shell("npm test || vite"),
    shell("vite --mode production build"),
    shell("npx vite optimize"),
    shell("pnpm dev -- --once"),
    shell("python3 -m http.server --help"),
    shell("python3 preview_gallery.py --port 9090"),
    shell("node render.js --port 9000", "preview server"),
    shell("sleep 99999", "启动预览服务"),
    shell("echo 'npm run dev'"),
    shell("tail -f dev.log"),
    shell("curl localhost:3000"),
    shell(undefined, "preview server"),
    { ...preview, kind: "monitor" },
  ])
    assert.equal(serviceLabel(inventory([item]).jobs), "", item.command);
});

test("预览只能抵消自己占用的等待数，不覆盖活跃回合、排队、其他作业或等候的 Agent", () => {
  const work = { backgroundWork: { count: 1 }, waitingOn: 1 };
  const jobs = resolveJobs(work.backgroundWork, inventory([preview]));
  assert.equal(hasWork(work), true);
  assert.equal(hasWork(work, jobs), false);
  assert.equal(hasWork({ backgroundWork: work.backgroundWork }, jobs), false);
  for (const patch of [
    { activeTurn: { turnId: "other" } },
    { nextTurnPending: true },
    { waitingOn: 2 },
    { backgroundWork: { count: 2 } },
  ])
    assert.equal(hasWork({ ...work, ...patch }, jobs), true);
  const pair = { backgroundWork: { count: 2 }, waitingOn: 2 };
  const busy = (items) =>
    hasWork(pair, resolveJobs(pair.backgroundWork, inventory(items)));
  assert.equal(busy([preview, buildJob]), true);
  assert.equal(busy([preview, { ...preview, id: "second" }]), false);
  const two = inventory([preview, { ...preview, id: "second" }]).jobs;
  assert.equal(hasWork({ ...pair, waitingOn: 1 }, two), true);
  assert.equal(busy([preview, preview]), true);
  assert.equal(
    busy([preview, { ...preview, startedAt: "2026-01-10T09:00:00Z" }]),
    true,
  );
  assert.equal(busy([preview]), true);
  const withHeartbeat = { count: 2, runningCount: 1 };
  const filtered = resolveJobs(
    withHeartbeat,
    inventory([preview, { ...buildJob, kind: "heartbeat" }]),
  );
  assert.equal(
    hasWork({ backgroundWork: withHeartbeat, waitingOn: 1 }, filtered),
    false,
  );
  assert.equal(
    resolveJobs(withHeartbeat, inventory([preview, buildJob])),
    null,
  );
});

test("只给本会话当前进程写例外，能撤销、覆盖自动识别和拒绝过期点击，不保存命令或凭据", async () => {
  const unknown = {
    ...buildJob,
    command: "node scripts/local.js --token PRIVATE",
    description: "PRIVATE",
    stopToken: "PRIVATE",
  };
  const agent = {
    id: "demo",
    status: "idle",
    backgroundWork: { count: 2 },
    metadata: { other: "keep" },
  };
  const items = [preview, unknown];
  const patches = [];
  const directory = {
    ref(id) {
      assert.equal(id, "demo");
      return {
        refresh: async () => ({ agent }),
        backgroundWork: { list: async () => items },
        async setMetadata(patch) {
          patches.push(patch);
          Object.assign(agent.metadata, patch);
        },
      };
    },
  };
  const jobs = () =>
    resolveJobs(
      agent.backgroundWork,
      inventory(items),
      agent.metadata[serviceKey],
    );
  const mark = (job) => markService(directory, agent.id, job);
  agent.nextTurnPending = true;
  assert.equal(await mark(jobs()[1]), false);
  agent.nextTurnPending = false;
  assert.ok(await mark(jobs()[1]));
  assert.deepEqual(
    jobs().map((item) => item.service),
    ["preview", "manual"],
  );
  assert.ok(await mark(jobs()[0]));
  assert.deepEqual(
    jobs().map((item) => item.service),
    [undefined, "manual"],
  );
  assert.ok(await mark(jobs()[0]));
  assert.equal(jobs()[0].service, "preview");
  const prior = jobs()[1];
  items[1] = { ...unknown, startedAt: "2026-01-10T09:00:00Z" };
  assert.equal(jobs()[1].service, undefined);
  assert.equal(await mark(prior), false);
  assert.equal(patches.length, 3);
  await mark(jobs()[1]);
  assert.equal(Object.keys(agent.metadata[serviceKey]).length, 1);
  await mark(jobs()[1]);
  assert.deepEqual(patches.at(-1), { [serviceKey]: null });
  assert.equal(agent.metadata.other, "keep");
  assert.doesNotMatch(
    JSON.stringify([patches, jobs()]),
    /PRIVATE|--token|scripts\/|--port/,
  );
});
