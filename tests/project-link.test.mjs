import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

// The helper runs against a stand-in window, so no Paseo app is involved.
const { outputFiles } = await build({
  entryPoints: ["client/project-link.ts"],
  write: false,
  bundle: true,
  platform: "node",
  format: "esm",
  plugins: [
    {
      name: "stub-host",
      setup(builder) {
        builder.onResolve({ filter: /^@getpaseo\/plugin\/client$/ }, () => ({
          path: "host",
          namespace: "host",
        }));
        builder.onLoad({ filter: /.*/, namespace: "host" }, () => ({
          contents:
            "export async function openExternalUrl(url) { globalThis.linksOpened.push(url); }",
        }));
      },
    },
  ],
});
const { openProjectSettings, projectSettingsPath } = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

function withWindow(window, run) {
  const keys = Object.keys(window);
  globalThis.linksOpened = [];
  Object.assign(globalThis, window);
  try {
    run();
    return globalThis.linksOpened;
  } finally {
    for (const key of keys) delete globalThis[key];
    delete globalThis.linksOpened;
  }
}

class PopStateEvent {
  constructor(type, init) {
    this.type = type;
    this.state = init.state;
  }
}

test("项目设置直达所在主机的项目页，路径中的特殊字符会被编码", () => {
  assert.equal(
    projectSettingsPath({ hostId: "srv/1", id: "项目 a" }),
    "/settings/hosts/srv%2F1/projects/%E9%A1%B9%E7%9B%AE%20a",
  );
  const pushed = [];
  const events = [];
  const links = withWindow(
    {
      history: { pushState: (state, unused, url) => pushed.push(url) },
      dispatchEvent: (event) => events.push(event.type),
      PopStateEvent,
    },
    () => openProjectSettings({ hostId: "mini", id: "p1" }),
  );
  assert.deepEqual(pushed, ["/settings/hosts/mini/projects/p1"]);
  assert.deepEqual(events, ["popstate"]);
  assert.deepEqual(links, []);
});

test("不能按路径跳转时打开 Paseo 的主机设置", () => {
  // A page loaded from a file refuses a new path.
  const refused = withWindow(
    {
      history: {
        pushState() {
          throw new Error("SecurityError");
        },
      },
      dispatchEvent: () => assert.fail("no navigation event"),
      PopStateEvent,
    },
    () => openProjectSettings({ hostId: "mini", id: "p1" }),
  );
  assert.deepEqual(refused, ["paseo://settings/hosts"]);
  // A phone app has no browser history.
  const phone = withWindow({}, () =>
    openProjectSettings({ hostId: "mini", id: "p1" }),
  );
  assert.deepEqual(phone, ["paseo://settings/hosts"]);
});
