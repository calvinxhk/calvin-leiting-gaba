import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: ["client/citations.ts"],
  platform: "node",
  bundle: true,
  format: "esm",
  write: false,
});
const { hasCitation, renderCitations } = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

test("交付文件的引用变成和正文其他链接一样的文件链接", () => {
  const text = [
    "分镜整理好了。",
    "",
    ':codex-file-citation{path="/Users/demo/作品/output/试拍分镜.pdf" purpose="output"}',
    "",
    "全部保存在本机。",
  ].join("\n");
  assert.equal(hasCitation(text), true);
  assert.equal(
    renderCitations(text),
    [
      "分镜整理好了。",
      "",
      "[试拍分镜.pdf](file:///Users/demo/作品/output/试拍分镜.pdf)",
      "",
      "全部保存在本机。",
    ].join("\n"),
  );
});

test("没有引用的回复不被接管", () => {
  assert.equal(hasCitation("看 [报告](file:///Users/demo/a.pdf)。"), false);
  assert.equal(hasCitation("codex-file-citation 这个词本身"), false);
});

test("引用里的页码、工作表和单元格写进链接文字", () => {
  assert.equal(
    renderCitations(
      '见 :codex-file-citation{path="/Users/demo/review.docx" purpose="source" artifact_kind="document" page_number="4"}。',
    ),
    "见 [review.docx · 第 4 页](file:///Users/demo/review.docx)。",
  );
  assert.equal(
    renderCitations(
      ':codex-file-citation{path="/abs/book.xlsx" purpose="source" artifact_kind="workbook" sheet="Revenue Model" range="C27"}',
    ),
    "[book.xlsx · Revenue Model!C27](file:///abs/book.xlsx)",
  );
});

test("路径带空格或括号时链接仍完整，文件名里的 Markdown 符号被转义", () => {
  assert.equal(
    renderCitations(
      ':codex-file-citation{path="/Users/demo/My Files/a (1).pdf" purpose="output"}',
    ),
    "[a (1).pdf](<file:///Users/demo/My Files/a (1).pdf>)",
  );
  assert.equal(
    renderCitations(
      ':codex-file-citation{path="/Users/demo/draft_[v2].md" purpose="output"}',
    ),
    "[draft\\_\\[v2\\].md](file:///Users/demo/draft_[v2].md)",
  );
});

test("不是本机绝对路径的引用只写名字，不生成打不开的链接", () => {
  assert.equal(
    renderCitations(
      ':codex-file-citation{path="artifact://deck-1" mode="live" artifact_kind="presentation" purpose="output"}',
    ),
    "deck-1",
  );
});

test("流式输出时先藏起写了一半的引用，写完再出现", () => {
  const done =
    ':codex-file-citation{path="/Users/demo/a.pdf" purpose="output"}';
  const earlier = done + "\n\n下一份";
  for (const partial of [
    ":",
    "::",
    ":codex",
    ":codex-file-citation{",
    ':codex-file-citation{path="/Users/demo/b',
  ])
    assert.equal(
      renderCitations(earlier + partial, "streaming"),
      "[a.pdf](file:///Users/demo/a.pdf)\n\n下一份",
    );
  // A colon that cannot start a citation stays put.
  assert.equal(
    renderCitations(earlier + "：如下:x", "streaming"),
    "[a.pdf](file:///Users/demo/a.pdf)\n\n下一份：如下:x",
  );
  // Once finished, nothing is held back.
  assert.equal(
    renderCitations(earlier + ":", "complete"),
    "[a.pdf](file:///Users/demo/a.pdf)\n\n下一份:",
  );
});
