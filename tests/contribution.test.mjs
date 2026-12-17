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
                /^\.\/client\/(list|space|ui|sidebar-items|theme|project-link|fuel-row)$/,
            },
            (args) => ({ path: args.path, namespace: "views" }),
          );
          builder.onLoad({ filter: /.*/, namespace: "views" }, () => ({
            contents:
              "export const Directory = () => null, Space = () => null, Colors = {Provider: () => null}, Metrics = {Provider: () => null}, BrandRow = () => null, FuelRow = () => null, FuelPill = () => null, OrbitColors = () => null, openProjectSettings = (ref) => { globalThis.projectSettingsOpened = ref; };",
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
  const cleanup = contribute({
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
  cleanup();
  assert.equal(screens.size + views.size + rows.size, 0);
});
