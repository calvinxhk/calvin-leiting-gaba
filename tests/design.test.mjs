import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { resolve } from "node:path";

// Exercise the same icon adapter as the offline preview with the installed
// React instance, so hook-driven tool buttons can also be rendered in Node.
const { outputFiles } = await build({
  stdin: {
    contents: `
      export * from "./client/design";
      export { panelPalette } from "./client/contrast";
      export { Icon, Tool } from "./client/icons";
      export { Colors, Metrics, Segmented } from "./client/ui";
      export { StatusTabs } from "./client/status-tabs";
      export { TouchSheet } from "./client/touch-sheet";
      export { Modal } from "@getpaseo/plugin/client/ui";
      export { compactField } from "./client/entry";
      export { elapsed } from "./client/time";
      export { cleanTitle, renameWorkspace, titleLimit } from "./client/rename";
      export { fleetLine, logoMark, shout } from "./client/brand";
      export { densities, densityOf, setDensity } from "./client/density";
      export { mountBrandRow, brandRowShown } from "./client/bridge";
      export { archiveWorkspace } from "./client/archive";
    `,
    resolveDir: process.cwd(),
  },
  write: false,
  bundle: true,
  platform: "node",
  format: "esm",
  alias: { "@getpaseo/plugin/client/ui": resolve("preview/icons.jsx") },
  plugins: [
    {
      name: "use-installed-modules",
      setup(builder) {
        builder.onResolve(
          {
            filter:
              /^(react|react\/jsx-runtime|react-native|lucide-react|zod|@getpaseo\/plugin\/client)$/,
          },
          ({ path }) => ({
            path: import.meta.resolve(
              path === "react-native" ? "react-native-web" : path,
            ),
            external: true,
          }),
        );
      },
    },
  ],
});
const {
  Colors,
  Metrics,
  Segmented,
  StatusTabs,
  TouchSheet,
  Modal,
  stackStatus,
  mountBrandRow,
  brandRowShown,
  Icon,
  Tool,
  icons,
  overviewName,
  panelPalette,
  compactField,
  elapsed,
  projectTone,
  initial,
  regular,
  touch,
  cleanTitle,
  renameWorkspace,
  titleLimit,
  fleetLine,
  logoMark,
  shout,
  storm,
  densities,
  densityOf,
  setDensity,
  archiveWorkspace,
  sizesFor,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

test("长 ID、目录和分支缩写时保留有辨识度的末尾", () => {
  assert.equal(
    compactField("会话 ID", "12345678-1234-4567-8910-123456abcdef"),
    "12345678…abcdef",
  );
  assert.equal(
    compactField("目录", "/Users/example/projects/long-prefix/mobile-client"),
    "…/mobile-client",
  );
  assert.equal(
    compactField("目录", String.raw`D:\Workspaces\development\mobile-client`),
    "…/mobile-client",
  );
  assert.equal(compactField("分支", "main"), "main");
  assert.match(
    compactField("分支", "feature/roadmap-december-review"),
    /^feature.*….*-review$/,
  );
});

test("每个图标都有可渲染的 Lucide 图形，实体图标使用同一尺寸", () => {
  for (const name of Object.keys(icons)) {
    const markup = renderToStaticMarkup(
      createElement(Icon, { name, color: "#333", role: "symbol" }),
    );
    assert.match(markup, /<svg[^>]+width="14" height="14"/, name);
  }
});

test("归档与更多采用小图标，保留点击面积和可访问名称", () => {
  const button = (icon, label, strong = false) =>
    renderToStaticMarkup(
      createElement(
        Colors.Provider,
        { value: { foreground: "#111", foregroundMuted: "#333" } },
        createElement(Tool, { icon, label, strong, on: () => {} }),
      ),
    );
  for (const [icon, label] of [
    ["archive", "归档会话"],
    ["more", "更多操作"],
  ]) {
    const markup = button(icon, label);
    assert.match(markup, /<svg[^>]+width="13" height="13"/);
    assert.match(markup, /min-height:30px/);
    assert.match(markup, /min-width:30px/);
    assert.ok(markup.includes('aria-label="' + label + '"'));
  }
  assert.equal(overviewName, "雷达站");
  for (const icon of ["overview", "options"]) {
    assert.match(button(icon, icon, true), /<svg[^>]+width="14" height="14"/);
  }
});

test("触屏尺寸不小于桌面，操作区域至少 44 × 44，输入框字号不触发缩放", () => {
  for (const key of Object.keys(regular)) {
    if (key === "finger") continue;
    assert.ok(touch[key] >= regular[key], key);
  }
  assert.equal(regular.finger, false);
  assert.equal(touch.finger, true);
  assert.ok(touch.hit >= 44);
  assert.ok(touch.row >= 44);
  assert.ok(touch.input >= 16);
  assert.ok(touch.secondary >= 13);
});

test("最近活动按距今时长显示，未来时间和无效值不出现负数", () => {
  const now = Date.parse("2026-12-14T12:00:00Z");
  const at = (minutes) => new Date(now - minutes * 60000).toISOString();
  assert.equal(elapsed(at(0), now), "刚刚");
  assert.equal(elapsed(at(-5), now), "刚刚");
  assert.equal(elapsed(at(3), now), "3 分钟前");
  assert.equal(elapsed(at(59), now), "59 分钟前");
  assert.equal(elapsed(at(60), now), "1 小时前");
  assert.equal(elapsed(at(60 * 23 + 59), now), "23 小时前");
  assert.equal(elapsed(at(60 * 24), now), "1 天前");
  assert.equal(elapsed(at(60 * 24 * 6), now), "6 天前");
  assert.match(elapsed(at(60 * 24 * 8), now), /^\d{2}\/\d{2}$/);
  assert.equal(elapsed(null, now), "");
  assert.equal(elapsed("不是时间", now), "");
});

test("项目色标同名同色，深浅主题各有一组，首字支持中文和表情", () => {
  assert.deepEqual(
    projectTone("设计系统", true),
    projectTone("设计系统", true),
  );
  assert.notDeepEqual(
    projectTone("设计系统", true),
    projectTone("设计系统", false),
  );
  const hues = new Set(
    ["Atlas", "Aurora", "Nebula", "星桥", "设计系统", "数据平台"].map(
      (name) => projectTone(name, true).foreground,
    ),
  );
  assert.ok(hues.size >= 3);
  assert.equal(initial("设计系统"), "设");
  assert.equal(initial("  atlas"), "A");
  assert.equal(initial("🚀 发布"), "🚀");
  assert.equal(initial(""), "·");
});

function luminance(hex) {
  const channels = hex
    .slice(1)
    .match(/../g)
    .map((value) => parseInt(value, 16) / 255);
  const [red, green, blue] = channels.map((value) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
  );
  return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}

test("浅色和深色界面的辅助文字和状态在普通、悬停及选中背景上清晰可读", () => {
  for (const theme of [
    {
      foreground: "#161619",
      surface0: "#ffffff",
      surface1: "#fafafa",
      surface2: "#f3f3f5",
      accent: "#23784b",
      foregroundMuted: "#858590",
    },
    {
      foreground: "#ebf3ff",
      surface0: "#0c111b",
      surface1: "#131e2c",
      surface2: "#203147",
      accent: "#899aff",
      foregroundMuted: "#5e7390",
    },
  ]) {
    const raw = Object.freeze({
      ...theme,
      statusSuccess: "#008876",
      statusWarning: "#bd6100",
      statusDanger: "#c63232",
    });
    const adjusted = panelPalette(raw);
    assert.equal(adjusted.accent, raw.accent);
    // Lamps keep the host's signal colours; only text is adjusted.
    assert.equal(adjusted.lampWarning, raw.statusWarning);
    assert.equal(adjusted.dark, theme.surface0 !== "#ffffff");
    assert.notEqual(adjusted.selection, adjusted.surface0);
    for (const ink of [
      "foregroundMuted",
      "statusWarning",
      "statusSuccess",
      "statusDanger",
      "accentText",
    ]) {
      for (const background of [
        "surface0",
        "surface1",
        "surface2",
        "stationPaper",
        "selection",
      ]) {
        const pair = [
          luminance(adjusted[ink]),
          luminance(adjusted[background]),
        ];
        const contrast =
          (Math.max(...pair) + 0.05) / (Math.min(...pair) + 0.05);
        assert.ok(
          contrast >= (ink === "foregroundMuted" ? 5 : 4.5),
          ink + " on " + background + ": " + contrast,
        );
      }
    }
  }
});

test("宿主动态颜色无法计算时沿用原值", () => {
  const raw = {
    foreground: "var(--ink)",
    surface0: "var(--surface)",
    surface2: "var(--selected)",
    foregroundMuted: "var(--muted)",
    accent: "var(--accent)",
  };
  const adjusted = panelPalette(raw);
  assert.equal(adjusted.foregroundMuted, raw.foregroundMuted);
  assert.equal(adjusted.accentText, raw.accent);
  assert.equal(adjusted.selection, raw.surface2);
  assert.equal(adjusted.dark, true);
  assert.equal(adjusted.stationPaper, undefined);
});

test("山景只接收规范化的不透明底色，动态或半透明背景保留宿主原貌", () => {
  const paper = (surface0) => panelPalette({ surface0 }).stationPaper;
  const white = paper("#ffffff");
  assert.match(white, /^#[0-9a-f]{6}$/);
  for (const value of ["#fff", "#FFFF", "#ffffffFF", "rgba(255, 255, 255, 1)"])
    assert.equal(paper(value), white);
  for (const value of [
    "#0000",
    "#000000DD",
    "rgba(12,12,12,0.2)",
    "rgb(0,0,256)",
    "var(--bg)",
    null,
    { dynamic: true },
  ])
    assert.equal(paper(value), undefined);
});

test("工作区重命名发往所在主机，名称压成一行并限长，留空交还默认名称", async () => {
  assert.equal(cleanTitle("  发布\n流水线\t 一期  "), "发布 流水线 一期");
  assert.equal(cleanTitle("长".repeat(200)).length, titleLimit);
  const calls = [];
  const client = (hostId) => ({
    workspaces: {
      ref: (id) => ({
        async setTitle(title) {
          calls.push([hostId, id, title]);
          if (hostId === "offline") throw Error("主机已离线");
          return { title };
        },
      }),
    },
  });
  const ref = (hostId) => ({ hostId, id: "workspace-1", key: hostId + ":1" });
  assert.equal(await renameWorkspace(ref("a"), " 新 名称 ", client), "新 名称");
  assert.equal(await renameWorkspace(ref("b"), "   ", client), null);
  await assert.rejects(renameWorkspace(ref("offline"), "名称", client), /离线/);
  assert.deepEqual(calls, [
    ["a", "workspace-1", "新 名称"],
    ["b", "workspace-1", null],
    ["offline", "workspace-1", "名称"],
  ]);
});

test("状态语按等你、在干、收工的先后取一句，带雷霆嘎巴的口吻，并指向对应分页", () => {
  const fleet = { online: 2, total: 9, need: 0, running: 0, finished: 0 };
  assert.deepEqual(fleetLine({ ...fleet, online: 0, need: 3 }), {
    state: "closed",
    text: "断电了，主机都不在线",
  });
  assert.deepEqual(fleetLine({ ...fleet, need: 3, running: 4, finished: 1 }), {
    state: "permission",
    text: "3 个会话等你拍板",
    focus: "need",
  });
  assert.deepEqual(fleetLine({ ...fleet, running: 4, finished: 1 }), {
    state: "running",
    text: "轰隆隆，4 个会话在干活",
    focus: "running",
  });
  assert.deepEqual(fleetLine({ ...fleet, finished: 1 }), {
    state: "finished",
    text: "嘎巴！1 个会话收工",
    focus: "finished",
  });
  assert.equal(
    fleetLine({ ...fleet, online: 0, scoped: true }).text,
    "断电了，这台主机不在线",
  );
  assert.deepEqual(fleetLine(fleet), {
    state: "idle",
    text: "风平浪静，全员待命",
  });
  assert.equal(fleetLine({ ...fleet, total: 0 }).text, "万里无云，还没有会话");
});

test("连劈闪电时喊话依次轮换，超过一轮后带上连击数", () => {
  assert.deepEqual([1, 2, 3, 4, 7].map(shout), [
    "嘎巴！",
    "雷霆嘎巴！",
    "无情哈拉少！",
    "嘎巴！ ×4",
    "嘎巴！ ×7",
  ]);
  assert.equal(shout(0), "嘎巴！");
});

test("标志是 Paseo 接受的自包含 SVG，用品牌自己的雷暴色，不随主题变", async () => {
  const { findSvgIconProblem } = await import("@getpaseo/plugin");
  const svg = logoMark();
  assert.equal(findSvgIconProblem(svg), null);
  for (const color of [storm.glow, storm.mid, storm.bolt])
    assert.ok(svg.includes(color), color);
  // The bolt on light paper is dark enough to read as text-sized content.
  const [red, green, blue] = [1, 3, 5].map(
    (start) => parseInt(storm.boltInk.slice(start, start + 2), 16) / 255,
  );
  const linear = (value) =>
    value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  const luminance =
    0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
  assert.ok(1.05 / (luminance + 0.05) >= 3, storm.boltInk);
});

test("信息量三档互不相同，手动改过字段后不再对应任何一档，单行设置不受影响", () => {
  const config = {
    fields: structuredClone(densities.标准),
    rowFields: { row: ["状态"] },
  };
  assert.equal(densityOf(config), "标准");
  assert.equal(
    densityOf({ ...config, fields: { ...config.fields, agent: ["模型"] } }),
    undefined,
  );
  // The same fields in another order are still the same choice.
  assert.equal(
    densityOf({
      ...config,
      fields: { ...config.fields, agent: ["活动时间", "状态", "提供方"] },
    }),
    "标准",
  );
  const compact = setDensity(config, "精简");
  assert.equal(densityOf(compact), "精简");
  assert.deepEqual(compact.rowFields, config.rowFields);
  assert.notEqual(compact.fields.agent, densities.精简.agent);
  assert.equal(densityOf(setDensity(compact, "详细")), "详细");
  assert.ok(
    densities.精简.agent.length < densities.标准.agent.length &&
      densities.标准.agent.length < densities.详细.agent.length,
  );
});

test("工作区归档发往所在主机且不强制，主机报错时原样抛出，同一工作区不重复提交", async () => {
  const calls = [];
  let release;
  const client = (hostId) => ({
    workspaces: {
      ref: (id) => ({
        archive: (...options) => {
          calls.push([hostId, id, options.length]);
          if (hostId === "dirty")
            return Promise.resolve({
              archivedAt: null,
              error: "worktree has uncommitted changes",
            });
          return new Promise((resolve) => {
            release = () => resolve({ archivedAt: "now", error: null });
          });
        },
      }),
    },
  });
  const ref = (hostId) => ({ hostId, id: "workspace-1", key: hostId + ":1" });
  const first = archiveWorkspace(ref("a"), client);
  assert.equal(await archiveWorkspace(ref("a"), client), false);
  release();
  assert.equal(await first, true);
  await assert.rejects(
    archiveWorkspace(ref("dirty"), client),
    /uncommitted changes/,
  );
  // A failed attempt can be tried again.
  await assert.rejects(archiveWorkspace(ref("dirty"), client), /uncommitted/);
  assert.deepEqual(calls, [
    ["a", "workspace-1", 0],
    ["dirty", "workspace-1", 0],
    ["dirty", "workspace-1", 0],
  ]);
});

test("触屏设备用手指尺寸，鼠标驱动的网页保持紧凑", () => {
  assert.equal(sizesFor({ platform: "ios" }).finger, true);
  assert.equal(sizesFor({ platform: "web" }).finger, false);
  assert.equal(sizesFor().finger, false);
});

test("顶部品牌行挂载时隐藏工具栏闪电，最后一行卸载后恢复入口", () => {
  assert.equal(brandRowShown(), false);
  const first = mountBrandRow();
  const second = mountBrandRow();
  assert.equal(brandRowShown(), true);
  first();
  assert.equal(brandRowShown(), true);
  second();
  assert.equal(brandRowShown(), false);
});

test("状态栏按四个分段的数量位数与系统字体大小换行", () => {
  assert.equal(stackStatus(375, 6, 1, touch), false);
  assert.equal(stackStatus(320, 49, 1, touch), false);
  assert.equal(stackStatus(320, 10000, 1, touch), true);
  assert.equal(stackStatus(375, 49, 1.8, touch), true);
  assert.equal(stackStatus(271, 6, 1, regular), true);
  assert.equal(stackStatus(298, 6, 1, regular), false);
});

test("触屏操作使用宿主弹层，桌面仍在行内显示", () => {
  const sheet = (value) =>
    renderToStaticMarkup(
      createElement(
        Metrics.Provider,
        { value },
        createElement(
          TouchSheet,
          { title: "工作区", close: () => {} },
          "重命名",
        ),
      ),
    );
  assert.equal(sheet(regular), "重命名");
  assert.match(sheet(touch), /<dialog[^>]+aria-label="工作区"/);
});

test("会话统计在宿主单独挂载后保留主题和各平台的触控尺寸", (context) => {
  // A native bottom sheet hands its children to a host outside the plugin.
  // Render them in a second pass, with no access to the original providers.
  let body;
  context.mock.method(Modal, "Content", ({ children }) => {
    body = children;
    return null;
  });
  const tabs = createElement(Segmented, {
    label: "统计图表",
    value: "radar",
    options: [
      { value: "radar", label: "会话雷达" },
      { value: "links", label: "项目连线" },
    ],
    change: () => {},
  });
  for (const platform of ["android", "ios"]) {
    const sizes = sizesFor({ platform });
    const colors = {
      surface0: "#ffffff",
      surface2: "#e5ebf6",
      accentText: "#23784b",
      foregroundMuted: "#515155",
    };
    const themed = (child) =>
      createElement(
        Colors.Provider,
        { value: colors },
        createElement(Metrics.Provider, { value: sizes }, child),
      );
    body = undefined;
    renderToStaticMarkup(
      themed(
        createElement(
          TouchSheet,
          { title: "会话统计", scrollable: false, close: () => {} },
          tabs,
        ),
      ),
    );
    assert.ok(body);
    const markup = renderToStaticMarkup(body);
    assert.equal(markup, renderToStaticMarkup(themed(tabs)));
    assert.ok(markup.includes("min-height:" + sizes.hit + "px"));
  }
});

test("手机状态分页和行内操作都有完整触控区域及辅助功能标签", () => {
  const markup = renderToStaticMarkup(
    createElement(
      Colors.Provider,
      {
        value: {
          foreground: "#111",
          foregroundMuted: "#555",
          accentText: "#246",
        },
      },
      createElement(
        Metrics.Provider,
        { value: touch },
        createElement(StatusTabs, {
          root: { total: 6, need: 0, counts: { running: 4, finished: 1 } },
          value: "all",
          stacked: false,
          change: () => {},
        }),
        createElement(Tool, {
          icon: "more",
          label: "工作区操作 应用",
          on: () => {},
        }),
      ),
    ),
  );
  assert.match(markup, /aria-label="全部 6"/);
  assert.deepEqual(
    [...markup.matchAll(/aria-label="(全部|在干|等你|收工) (\d+)"/g)].map(
      ([, name, count]) => name + count,
    ),
    ["全部6", "在干4", "等你0", "收工1"],
  );
  assert.match(markup, /aria-label="工作区操作 应用"/);
  assert.equal(markup.match(/min-height:44px/g)?.length, 5);
  assert.match(markup, /min-width:44px/);
});
