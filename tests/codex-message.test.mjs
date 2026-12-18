import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: ["client/codex-message.ts"],
  platform: "node",
  bundle: true,
  format: "esm",
  write: false,
});
const { codexMessage } = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

const event = '::browser-complete{title="已检查发布页"}';
const done = { title: "已检查发布页" };

test("浏览器完成提示保留原始标题，兼容引号、大括号、反斜杠和 Markdown 符号", () => {
  const title =
    'Checked "preview" in {drafts} \\ [test](https://example.org) **ok**';
  const text = `  ::browser-complete{ title = ${JSON.stringify(title)} }  `;
  for (const phase of ["streaming", "complete"]) {
    assert.deepEqual(codexMessage(text, phase), [{ title }]);
  }
});

test("同一条回复的多次完成提示、正文和文件引用按原顺序显示，无空行占位", () => {
  const text = [
    '**附件** :codex-file-citation{path="/demo/说明.pdf" page_number="2"}',
    event,
    "",
    '::browser-complete{title="已检查图片"}',
    "下一步",
    event,
    ':codex-file-citation{path="/demo/清单.xlsx" sheet="预览" range="B3"}',
  ].join("\r\n");
  assert.deepEqual(codexMessage(text, "complete"), [
    { markdown: "**附件** [说明.pdf · 第 2 页](file:///demo/说明.pdf)" },
    done,
    { title: "已检查图片" },
    { markdown: "下一步" },
    done,
    { markdown: "[清单.xlsx · 预览!B3](file:///demo/清单.xlsx)" },
  ]);
});

test("逐字到达时只暂缓未完的一行，已完成的内容不消失也不重复", () => {
  const first = "预览如下：\n" + event + "\n";
  const next = '::browser-complete{title="Checked {preview}"}';
  for (let n = 1; n < next.length; n++) {
    const partial = next.slice(0, n);
    assert.deepEqual(codexMessage(partial, "streaming"), []);
    assert.deepEqual(codexMessage(first + partial, "streaming"), [
      { markdown: "预览如下：" },
      done,
    ]);
  }
  for (const phase of ["streaming", "complete"]) {
    assert.deepEqual(codexMessage(first + next, phase), [
      { markdown: "预览如下：" },
      done,
      { title: "Checked {preview}" },
    ]);
  }
});

test("行内引用、缩进代码、围栏和其他指令都交还 Paseo，不生成完成提示", () => {
  for (const text of [
    "普通回复 https://example.org",
    "示例 " + event,
    "`" + event + "`",
    event + " 是指令示例",
    "> " + event,
    "    " + event,
    "\t" + event,
    "```text\n" + event + "\n```",
    "~~~\n" + event,
    '::other-event{title="已检查发布页"}',
  ]) {
    for (const phase of ["streaming", "complete"])
      assert.equal(codexMessage(text, phase), undefined, text);
  }
  const fenced = ["````md", "```", event, "````"].join("\n");
  assert.deepEqual(codexMessage(fenced + "\n" + event, "complete"), [
    { markdown: fenced },
    done,
  ]);
});

test("结束时保留残缺指令和空标题，不误报完成", () => {
  for (const text of [
    ":",
    "::brow",
    '::browser-complete{title="未结束',
    '::browser-complete{title="  "}',
    '::browser-complete{other="标题"}',
  ])
    assert.equal(codexMessage(text, "complete"), undefined);
});
