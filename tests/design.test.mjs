import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { Dimensions } from "react-native-web";
import { renderToStaticMarkup } from "react-dom/server";
import { resolve } from "node:path";

// Exercise the same icon adapter as the offline preview with the installed
// React instance, so hook-driven tool buttons can also be rendered in Node.
const { outputFiles } = await build({
  stdin: {
    contents: `
      export * from "./client/design";
      export { panelPalette, orbitPalette } from "./client/contrast";
      export { Icon, Tool } from "./client/icons";
      export { Colors, Metrics, Segmented, T } from "./client/ui";
      export { StatusTabs } from "./client/status-tabs";
      export { TouchSheet } from "./client/touch-sheet";
      export { Modal } from "@getpaseo/plugin/client/ui";
      export { compactField, shortModel } from "./client/entry";
      export { projectSignal } from "./client/project-icon";
      export { elapsed } from "./client/time";
      export { carryProject, cleanTitle, projectRename, renameProject, renameSession, renameWorkspace, titleLimit } from "./client/rename";
      export { mark, panorama, panoramaDay, station, stationDay } from "./client/orbit-media";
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
  T,
  StatusTabs,
  TouchSheet,
  Modal,
  compactStatus,
  mountBrandRow,
  brandRowShown,
  Icon,
  Tool,
  icons,
  overviewName,
  panelPalette,
  compactField,
  projectSignal,
  shortModel,
  monograms,
  elapsed,
  projectTone,
  initial,
  regular,
  touch,
  cleanTitle,
  carryProject,
  projectRename,
  renameProject,
  renameSession,
  renameWorkspace,
  titleLimit,
  orbitPalette,
  mark,
  panorama,
  panoramaDay,
  station,
  stationDay,
  densities,
  densityOf,
  setDensity,
  archiveWorkspace,
  sizesFor,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

test("会话数切换为离线文字时，原生 Text 用空数组重置等宽数字", () => {
  // Inspect the props before React Native Web converts them to CSS. On
  // native, an explicit undefined after tabular digits becomes null.split().
  const variants = [];
  function Sample(props) {
    const text = T(props);
    variants.push(text.props.style.fontVariant);
    return text;
  }
  renderToStaticMarkup(
    createElement(
      Colors.Provider,
      { value: { foreground: "#111" } },
      createElement(Sample, { tabular: true }, 18),
      createElement(Sample, null, "离线"),
    ),
  );
  assert.deepEqual(variants, [["tabular-nums"], []]);
});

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
  assert.equal(overviewName, "星港 · 塔台");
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
  assert.equal(panelPalette(raw, "light").dark, false);
  assert.equal(orbitPalette(raw, "auto", "light").dark, false);
  const fixed = orbitPalette(raw, "dark", "light");
  assert.equal(fixed.dark, true);
  assert.equal(fixed.sheet.dark, false);
});

test("星港默认跟随宿主明暗，也可固定浅色或深色，文字在各底色上清晰可读，弹层使用原生对比度", () => {
  const hosts = [
    ["#ffffff", "#151515"],
    ["#151515", "#eeeeee"],
  ].map(([paper, ink]) => ({
    surface0: paper,
    surface1: paper,
    surface2: paper,
    foreground: ink,
    foregroundMuted: ink,
    accent: ink,
  }));
  const [lightHost, darkHost] = hosts;
  const contrast = (left, right) => {
    const [high, low] = [luminance(left), luminance(right)].sort(
      (a, b) => b - a,
    );
    return (high + 0.05) / (low + 0.05);
  };
  assert.equal(orbitPalette(lightHost).dark, false);
  assert.equal(orbitPalette(darkHost).dark, true);
  assert.equal(orbitPalette(darkHost, "light").dark, false);
  assert.equal(orbitPalette(lightHost, "dark").dark, true);
  // The light paper continues the sky at the top of the daylight station.
  assert.equal(orbitPalette(lightHost).surface0, "#F1F5FD");
  assert.notEqual(
    orbitPalette(lightHost).chart.background,
    orbitPalette(darkHost).chart.background,
  );
  for (const host of hosts)
    for (const appearance of ["auto", "light", "dark"]) {
      const palette = orbitPalette(host, appearance);
      assert.deepEqual(palette.sheet, panelPalette(host));
      for (const bg of ["surface0", "surface1", "surface2", "selection"])
        for (const fg of [
          "foreground",
          "foregroundMuted",
          "accentText",
          "statusSuccess",
          "statusWarning",
          "statusDanger",
        ])
          assert.ok(
            contrast(palette[fg], palette[bg]) >= 4.5,
            appearance + " " + fg + " on " + bg,
          );
      // Chart labels share the dial and legend colours.
      const { chart } = palette;
      for (const fg of [
        chart.paper,
        chart.soft,
        chart.trace,
        ...Object.values(chart.tones),
      ])
        for (const bg of [chart.background, chart.panel])
          assert.ok(
            contrast(fg, bg) >= 4.5,
            appearance + " chart " + fg + " on " + bg,
          );
    }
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

test("标志与清单一致，浅色和深色的空间站与横幅都使用随包分发的本地图片", async () => {
  const { readFileSync } = await import("node:fs");
  const manifest = JSON.parse(
    readFileSync(new URL("../paseo-plugin.json", import.meta.url)),
  );
  const decode = (asset, format) => {
    assert.ok(asset.uri.startsWith("data:image/" + format + ";base64,"));
    return Buffer.from(asset.uri.split(",")[1], "base64");
  };
  const logo = decode(mark, "png");
  assert.deepEqual(
    logo,
    readFileSync(new URL("../" + manifest.icon, import.meta.url)),
  );
  assert.equal(logo.toString("ascii", 1, 4), "PNG");
  assert.equal(logo.readUInt32BE(16), logo.readUInt32BE(20));
  for (const scene of [station, panorama, stationDay, panoramaDay]) {
    const jpeg = decode(scene, "jpeg");
    assert.equal(jpeg.readUInt16BE(0), 0xffd8);
    assert.equal(jpeg.readUInt16BE(jpeg.length - 2), 0xffd9);
  }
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

test("顶部品牌行挂载时隐藏工具栏的总览入口，最后一行卸载后恢复入口", () => {
  assert.equal(brandRowShown(), false);
  const first = mountBrandRow();
  const second = mountBrandRow();
  assert.equal(brandRowShown(), true);
  first();
  assert.equal(brandRowShown(), true);
  second();
  assert.equal(brandRowShown(), false);
});

test("状态栏按四个分段的数量位数与系统字体大小收紧", () => {
  assert.equal(compactStatus(375, 6, 1, touch), false);
  assert.equal(compactStatus(320, 49, 1, touch), false);
  assert.equal(compactStatus(320, 10000, 1, touch), true);
  assert.equal(compactStatus(375, 49, 1.8, touch), true);
  assert.equal(compactStatus(271, 6, 1, regular), true);
  assert.equal(compactStatus(298, 6, 1, regular), false);
});

test("触屏操作使用宿主弹层，桌面仍在行内显示", () => {
  const sheet = (value) =>
    renderToStaticMarkup(
      createElement(
        Metrics.Provider,
        { value },
        createElement(
          Colors.Provider,
          { value: orbitPalette({ surface0: "#fff" }) },
          createElement(
            TouchSheet,
            { title: "工作区", close: () => {} },
            "重命名",
          ),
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
    const themed = (child, palette) =>
      createElement(
        Colors.Provider,
        { value: palette },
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
        orbitPalette(colors),
      ),
    );
    assert.ok(body);
    const markup = renderToStaticMarkup(body);
    assert.equal(
      markup,
      renderToStaticMarkup(themed(tabs, panelPalette(colors))),
    );
    assert.ok(markup.includes("min-height:" + sizes.hit + "px"));
  }
});

test("手机状态分页和行内操作都有完整触控区域及辅助功能标签", () => {
  const render = (width) =>
    renderToStaticMarkup(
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
            root: {
              total: 6,
              need: 0,
              counts: { running: 4, finished: 1, closed: 1, idle: 0 },
            },
            value: "all",
            tight: false,
            width,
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
  const markup = render(320);
  assert.match(markup, /aria-label="全舰队 6"/);
  assert.deepEqual(
    [
      ...markup.matchAll(/aria-label="(航行中|待应答|已靠港|全舰队) (\d+)"/g),
    ].map(([, name, count]) => name + count),
    ["航行中4", "待应答0", "已靠港2", "全舰队6"],
  );
  assert.match(markup, /aria-label="工作区操作 应用"/);
  assert.equal(markup.match(/min-height:44px/g)?.length, 5);
  assert.match(markup, /min-width:44px/);
  assert.equal(markup.match(/flex-basis:25%/g)?.length, 4);
  const original = Dimensions.get("window");
  try {
    Dimensions.set({ window: { ...original, fontScale: 1.7 } });
    const large = render(320);
    assert.equal(large.match(/flex-basis:50%/g)?.length, 4);
    assert.equal(large.match(/min-height:44px/g)?.length, 5);
  } finally {
    Dimensions.set({ window: original });
  }
});

test("项目缩写跳过多个项目共用的开头单词，撞字时补一个小写字母", () => {
  const marks = monograms([
    "nova-course-studio",
    "nova-companion",
    "nova-companion-windows",
    "个人笔记",
    "orbitDeck",
  ]);
  assert.deepEqual([...marks.values()], ["CS", "C", "CW", "个", "OD"]);
  // A lone project keeps its own leading word.
  assert.equal(
    monograms(["nova-course-studio"]).get("nova-course-studio"),
    "NC",
  );
  assert.deepEqual(
    [...monograms(["Atlas", "Aurora", "Nebula"]).values()],
    ["At", "Au", "N"],
  );
  assert.equal(monograms(["🚀 发布"]).get("🚀 发布"), "🚀");
  assert.equal(monograms([""]).get(""), "·");
});

test("项目图标上的状态点先看等你处理的，再看执行中，最后是未读的靠港", () => {
  const project = (counts, children = []) => ({
    level: "product",
    counts: {
      input: 0,
      permission: 0,
      error: 0,
      running: 0,
      finished: 0,
      idle: 0,
      closed: 0,
      ...counts,
    },
    children,
  });
  assert.equal(projectSignal(project({ running: 9, input: 1 })), "input");
  assert.equal(projectSignal(project({ error: 1, input: 3 })), "error");
  assert.equal(projectSignal(project({ running: 1, finished: 4 })), "running");
  // Results already read, and sessions at rest, are no news.
  assert.equal(projectSignal(project({ finished: 4, idle: 1 })), undefined);
  assert.equal(projectSignal(project({})), undefined);
});

test("提供方已显示时省掉模型名里重复的前缀", () => {
  assert.equal(shortModel("claude-opus-5-5", "Claude"), "opus-5-5");
  assert.equal(shortModel("gpt-6.3-astra", "Codex"), "gpt-6.3-astra");
  assert.equal(shortModel("claude-opus-5-5", ""), "claude-opus-5-5");
  assert.equal(shortModel("claude-", "claude"), "claude-");
});

test("会话和项目直接向所在主机改名，不启动终端，拒绝后不重试", async () => {
  const calls = [];
  const client = (hostId) => ({
    agents: {
      ref: (id) => ({
        async update(patch) {
          calls.push([hostId, id, patch]);
          if (hostId === "limited") throw Error("没有权限");
        },
      }),
    },
    projects: {
      async rename(id, customName) {
        calls.push([hostId, id, customName]);
        if (hostId === "limited") throw Error("没有权限");
        return { customName };
      },
    },
  });
  const ref = { hostId: "mini", id: "a1", key: "mini:a1" };
  const project = { hostId: "other", id: "p1", key: "other:p1" };
  const name = '--reset "x" $HOME';
  assert.equal(await renameSession(ref, " " + name + "\n", client), name);
  await renameProject(project, " " + name + "\n", client);
  await assert.rejects(renameSession(ref, "  ", client), /不能为空/);
  await assert.rejects(renameProject(project, "  ", client), /不能为空/);
  const legacy = () => ({ agents: { ref: () => ({}) }, projects: {} });
  await assert.rejects(renameSession(ref, name, legacy), /客户端 0\.23/);
  await assert.rejects(renameProject(project, name, legacy), /客户端 0\.23/);
  await assert.rejects(
    renameProject(project, name, () => ({
      projects: { rename: async () => ({ customName: "旧名称" }) },
    })),
    /没有确认/,
  );
  await assert.rejects(
    renameSession({ ...ref, hostId: "limited" }, name, client),
    /没有权限/,
  );
  await assert.rejects(
    renameProject({ ...project, hostId: "limited" }, name, client),
    /没有权限/,
  );
  assert.deepEqual(calls, [
    ["mini", "a1", { title: name }],
    ["other", "p1", name],
    ["limited", "a1", { title: name }],
    ["limited", "p1", name],
  ]);
});

test("项目改名每台主机只发一次，手动归组的只改本机设置，排序折叠显隐跟到新名称", () => {
  const w = (hostId, id, projectId) => ({
    ref: { hostId, id, key: hostId + ":" + id },
    project: { hostId, id: projectId, key: hostId + ":" + projectId },
  });
  const list = [
    w("a", "1", "p"),
    w("a", "2", "p"),
    w("b", "1", "p"),
    w("b", "2", "q"),
  ];
  const key = (...parts) => JSON.stringify(parts);
  const config = {
    mapping: { "b:2": "旧" },
    manual: {
      root: [key("旧"), key("旧的另一个")],
      ["sessions:" + key("旧")]: ["a:x"],
    },
    fold: { [key("旧")]: false, [key("旧的另一个")]: true, "w:a:1": true },
    rowFields: {},
    projectVisibility: { [key("旧")]: true },
    projectCreators: { [key("旧")]: "小王", [key("新")]: "原有" },
  };
  const { grouped, projects } = projectRename(list, config);
  assert.deepEqual(
    grouped.map((item) => item.ref.key),
    ["b:2"],
  );
  assert.deepEqual(
    projects.map((item) => [item.hostId, item.id]),
    [
      ["a", "p"],
      ["b", "p"],
    ],
  );
  const next = carryProject(config, "旧", "新", grouped);
  assert.equal(next.mapping["b:2"], "新");
  assert.deepEqual(next.manual.root, [key("新"), key("旧"), key("旧的另一个")]);
  assert.deepEqual(next.manual["sessions:" + key("新")], ["a:x"]);
  assert.deepEqual(next.fold, { ...config.fold, [key("新")]: false });
  assert.equal(next.projectVisibility[key("新")], true);
  assert.equal(next.projectCreators[key("新")], "原有");
});
