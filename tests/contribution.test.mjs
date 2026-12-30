import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { readFileSync } from "node:fs";
const manifest = JSON.parse(
  readFileSync(new URL("../paseo-plugin.json", import.meta.url), "utf8"),
);

// Exercise the actual registration without a Paseo desktop or a React Native runtime.
test("侧栏沿用相同标识和插件名称，主区域只注册塔台，顶部注册品牌行，底部和输入框各注册一项用量", async () => {
  const { outputFiles } = await build({
    entryPoints: ["index.client.tsx"],
    write: false,
    bundle: true,
    platform: "node",
    format: "esm",
    plugins: [
      {
        name: "stub-views",
        setup(builder) {
          builder.onResolve(
            {
              filter:
                /^\.\/client\/(list|space|ui|sidebar-items|theme|project-link|fuel-row|workline)$/,
            },
            (args) => ({ path: args.path, namespace: "views" }),
          );
          // Paseo injects its UI kit at runtime; the package only ships types.
          builder.onResolve(
            { filter: /^(?:@getpaseo\/plugin\/client\/ui|react-native)$/ },
            () => ({
              path: "ui",
              namespace: "host-ui",
            }),
          );
          builder.onLoad({ filter: /.*/, namespace: "host-ui" }, () => ({
            contents:
              "export const Markdown = () => null, Icon = () => null, Text = () => null, View = () => null, HtmlFrame = () => null, Pressable = () => null, Platform = { OS: 'web' };",
          }));
          builder.onLoad({ filter: /.*/, namespace: "views" }, () => ({
            contents:
              "export const Directory = () => null, Space = () => null, Colors = {Provider: () => null}, Metrics = {Provider: () => null}, BrandRow = () => null, FuelRow = () => null, FuelPill = () => null, OrbitColors = () => null, WorklinePanel = () => null, openProjectSettings = (ref) => { globalThis.projectSettingsOpened = ref; };",
          }));
        },
      },
    ],
  });
  const { default: contribute } = await import(
    "data:text/javascript;base64," +
      Buffer.from(outputFiles[0].text).toString("base64")
  );
  assert.equal(manifest.id, "calvin-leiting-gaba");
  assert.equal(manifest.name, "星港 ORBIT");
  const screens = new Map();
  const views = new Map();
  let Sidebar;
  const rows = new Map();
  const row = (place) => (item) => {
    rows.set(place + ":" + item.id, item);
    return () => rows.delete(place + ":" + item.id);
  };
  const registered = new Map();
  const keep = (kind) => (item) => {
    const key = kind + ":" + (item.id ?? item.action);
    registered.set(key, item);
    return () => registered.delete(key);
  };
  const buttons = new Map();
  let observer;
  const tabs = [];
  const cleanup = contribute({
    paseo: {
      workspaces: {
        async list() {
          return {
            entries: [{ id: "w1" }, { id: "w2", archivingAt: "2026-12-01" }],
            subscription: {
              subscribe(next) {
                observer = next;
                return () => (observer = undefined);
              },
              async release() {},
            },
          };
        },
      },
    },
    workspaceLayout: (workspaceId) => ({
      open: (target) => tabs.push([workspaceId, target.panelId]),
    }),
    addTheme: keep("theme"),
    addWorkspacePanel: keep("panel"),
    addTimelineRenderer: (item) => keep("renderer")({ ...item, id: item.kind }),
    addTimelineTransformer: keep("transformer"),
    addFilePanel: keep("file"),
    addAction: keep("action"),
    addKeybinding: keep("key"),
    addCommandCenterItem: keep("command"),
    addHeaderButton({ id, workspaceId, button }) {
      buttons.set(id + ":" + workspaceId, button);
      return {
        update() {},
        remove: () => buttons.delete(id + ":" + workspaceId),
      };
    },
    subscribe() {
      return Object.assign(() => {}, { ready: Promise.resolve() });
    },
    onNotificationOpen() {
      return () => {};
    },
    addSidebarHeaderItem: row("header"),
    addSidebarFooterItem: row("footer"),
    addComposerPillItem: row("composer"),
    addScreen({ id, title }) {
      screens.set(id, title);
      return () => screens.delete(id);
    },
    addSidebarView({ id, title, Component }) {
      Sidebar = Component;
      views.set(id, title);
      return () => views.delete(id);
    },
  });
  // The screen names the page and still leads with the plugin's own name.
  assert.deepEqual([...screens], [["space", "星港 · 塔台"]]);
  assert.ok(manifest.name.startsWith("星港"));
  assert.deepEqual([...views], [["sessions", manifest.name]]);
  // One row in Paseo's own sidebar header, one at its foot for the quota, and
  // one pill above a session's composer. Each is named so the toggle in
  // Paseo's settings says which plugin it belongs to.
  assert.deepEqual(
    [...rows].map(([place, item]) => [place, item.title]),
    [
      ["header:overview", "星港 · 塔台"],
      ["footer:fuel", "星港 · 燃料"],
      ["composer:fuel", "星港 · 上下文与燃料"],
    ],
  );
  for (const item of rows.values())
    assert.equal(typeof item.Component, "function");
  const active = {
    agent: { key: "agent-a", hostId: "agent-host" },
    workspace: { key: "workspace-a", hostId: "workspace-host" },
  };
  // Colours wrap the density, which wraps the directory.
  const metrics = (props) => Sidebar(props).props.children.props.value;
  const directory = (props) => Sidebar(props).props.children.props.children;
  const navigation = directory({ active, theme: { colors: {} } }).props.nav;
  assert.equal(navigation.agentKey, active.agent.key);
  assert.equal(navigation.workspaceKey, active.workspace.key);
  assert.equal(navigation.currentHostId, "agent-host");
  let opened;
  const workspaceOnly = directory({
    active: { workspace: active.workspace, agent: null },
    theme: { colors: {} },
    navigation: {
      openProject: (ref) => {
        opened = ref;
      },
    },
  }).props.nav;
  assert.equal(workspaceOnly.currentHostId, "workspace-host");
  const target = {
    kind: "project",
    hostId: "remote",
    id: "original-id",
    key: "remote-key",
  };
  workspaceOnly.newWorkspace(target);
  assert.equal(opened, target);
  // A project's name and icon live on Paseo's own settings page. On a phone
  // the sidebar steps aside so the page is visible.
  let dismissed = 0;
  for (const compact of [false, true]) {
    directory({
      active,
      theme: { colors: {} },
      layout: { platform: "web", compact },
      dismiss: () => dismissed++,
    }).props.nav.projectSettings(target);
    assert.equal(globalThis.projectSettingsOpened, target);
    delete globalThis.projectSettingsOpened;
  }
  assert.equal(dismissed, 1);
  assert.doesNotThrow(() =>
    Sidebar({
      active: { agent: null, workspace: null },
      theme: { colors: {} },
    }),
  );
  // Phones and tablets get finger-sized rows. A narrow desktop window keeps
  // the dense layout because it is still driven by a mouse.
  const base = { active, theme: { colors: {} } };
  const web = (compact) => ({ ...base, layout: { platform: "web", compact } });
  assert.equal(metrics(base).finger, false);
  assert.equal(metrics(web(true)).finger, false);
  for (const platform of ["ios", "android"]) {
    const sizes = metrics({ ...base, layout: { platform, compact: false } });
    assert.equal(sizes.finger, true);
    const target = platform === "android" ? 48 : 44;
    assert.ok(sizes.hit >= target && sizes.row >= target && sizes.input >= 16);
  }
  globalThis.matchMedia = (query) => ({ matches: query.includes("coarse") });
  try {
    assert.equal(metrics(web(false)).finger, true);
  } finally {
    delete globalThis.matchMedia;
  }
  // The main window: two themes, the workline tab, three actions with two
  // keys, and a Command Center row for each action.
  assert.deepEqual([...registered.keys()].sort(), [
    "action:fuel.open",
    "action:tower.open",
    "action:workline.open",
    "command:fuel",
    "command:tower",
    "command:workline",
    "file:media",
    "key:tower.open",
    "key:workline.open",
    "panel:workline",
    "renderer:browser-complete",
    "renderer:codex-file-citation",
    "renderer:local-media",
    "theme:deep-space",
    "theme:harbour-dawn",
    "transformer:codex-file-citation",
  ]);
  // Timeline transformations run in order and the first match wins. Exercise
  // the same path for a plain reply, a citation, and a browser completion.
  const citation = registered.get("transformer:codex-file-citation");
  assert.equal(citation.query.itemType, "assistant_message");
  assert.equal(
    citation.transform({ item: { text: "普通回复" }, phase: "complete" }),
    undefined,
  );
  const [cited] = citation.transform({
    item: {
      text: ':codex-file-citation{path="/Users/demo/out/plan.pdf" purpose="output"}',
    },
    phase: "complete",
  }).items;
  assert.equal(cited.kind, "codex-file-citation");
  assert.equal(
    cited.data.markdown,
    "[plan.pdf](file:///Users/demo/out/plan.pdf)",
  );
  const title = "Uploaded and verified preview images";
  const completion = `::browser-complete{title="${title}"}`;
  const transform = (text, phase = "complete") =>
    citation.transform({ item: { type: "assistant_message", text }, phase });
  assert.deepEqual(transform(completion)?.items, [
    { type: "plugin", kind: "browser-complete", version: 1, data: { title } },
  ]);
  const mixed = transform(
    `已检查。\n${completion}\n:codex-file-citation{path="/Users/demo/out/plan.pdf"}`,
  ).items;
  assert.deepEqual(
    mixed.map((row) => row.data),
    [{ markdown: "已检查。" }, { title }, cited.data],
  );
  for (const item of mixed) {
    const renderer = registered.get("renderer:" + item.kind);
    assert.equal(renderer.version, item.version);
    assert.deepEqual(renderer.schema.parse(item.data), item.data);
  }
  // A local file keeps its message and adds a player once the reply is done.
  assert.equal(transform("成片 /demo/a.mp4", "streaming"), undefined);
  assert.deepEqual(
    transform("成片 /demo/a.mp4", "complete").items.map((item) => item.data),
    [{ markdown: "成片 /demo/a.mp4" }, { source: "/demo/a.mp4" }],
  );
  assert.deepEqual(transform("::browse", "streaming"), { items: [] });
  assert.equal(registered.get("key:tower.open").combo, "Mod+Shift+O");
  assert.equal(registered.get("key:workline.open").combo, "Mod+Shift+L");
  for (const id of ["tower", "fuel", "workline"])
    assert.ok(
      registered.has("action:" + registered.get("command:" + id).action),
    );
  let screen;
  registered.get("action:tower.open").run({ openScreen: (s) => (screen = s) });
  assert.deepEqual(screen, { screenId: "space" });
  const layout = [];
  registered
    .get("action:workline.open")
    .run({ workspaceLayout: { open: (target) => layout.push(target) } });
  assert.deepEqual(layout, [{ panelId: "workline" }]);
  // One header button per active workspace, following the host's list.
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual([...buttons.keys()], ["workline:w1"]);
  buttons.get("workline:w1").behavior.onPress();
  assert.deepEqual(tabs, [["w1", "workline"]]);
  observer.update({
    type: "workspace_update",
    payload: { kind: "upsert", workspace: { id: "w3" } },
  });
  observer.update({
    type: "workspace_update",
    payload: { kind: "remove", id: "w1" },
  });
  assert.deepEqual([...buttons.keys()], ["workline:w3"]);
  observer.update({
    type: "workspace_update",
    payload: {
      kind: "upsert",
      workspace: { id: "w3", archivingAt: "2026-12-01T00:00:00Z" },
    },
  });
  assert.equal(buttons.size, 0);
  // If the host cancels the archive it republishes the active workspace.
  observer.update({
    type: "workspace_update",
    payload: { kind: "upsert", workspace: { id: "w3", archivingAt: null } },
  });
  assert.deepEqual([...buttons.keys()], ["workline:w3"]);
  observer.snapshot({ entries: [{ id: "w4" }] });
  assert.deepEqual([...buttons.keys()], ["workline:w4"]);
  cleanup();
  assert.equal(screens.size + views.size + rows.size, 0);
  assert.equal(registered.size + buttons.size, 0);
  assert.equal(observer, undefined);
});
