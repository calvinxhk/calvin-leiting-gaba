import { hasCitation, renderCitations } from "./citations";

type Part = { markdown: string } | { title: string };
type Phase = "streaming" | "complete";

const opening = "::browser-complete{";
const completion =
  /^::browser-complete\{\s*title\s*=\s*"((?:[^"\\]|\\.)*)"\s*\}/;
const unindent = (line: string) => line.replace(/^ {0,3}/, "").trimEnd();

// Paseo uses the first transformer that claims an assistant message. Split
// out standalone browser events before turning file citations into links, so
// titles stay plain text and the surrounding Markdown stays in source order.
export function codexMessage(text: string, phase: Phase): Part[] | undefined {
  const cited = hasCitation(text);
  const streaming = phase === "streaming";
  const tail = streaming
    ? unindent(text.slice(text.lastIndexOf("\n") + 1))
    : "";
  const prefix = tail && opening.startsWith(tail);
  if (!text.includes(opening) && !prefix) {
    return cited ? [{ markdown: renderCitations(text, phase) }] : undefined;
  }

  const parts: Part[] = [];
  const lines = text.split(/\r?\n/);
  let start = 0;
  let fence = "";
  function appendMarkdown(end: number, state: Phase) {
    const source = lines.slice(start, end).join("\n");
    const markdown = cited ? renderCitations(source, state) : source;
    if (markdown.trim()) parts.push({ markdown });
  }

  for (const [index, raw] of lines.entries()) {
    // Four spaces or a tab introduce indented code. A fenced example can
    // contain an exact copy of the directive, even as the last line so far.
    const line = unindent(raw);
    const mark = line.match(/^(`{3,}|~{3,})(.*)$/);
    if (fence) {
      if (mark?.[1].startsWith(fence) && !mark[2]) fence = "";
      continue;
    }
    if (mark) {
      fence = mark[1];
      continue;
    }

    const match = completion.exec(line);
    if (match && match[0] !== line) continue;
    const title = match?.[1].trim();
    // The host sends accumulated text. A completed but malformed line goes
    // back to Paseo as written, never to a false completion indicator.
    const pending =
      streaming &&
      index === lines.length - 1 &&
      !match &&
      (prefix || line.startsWith(opening));
    if (!title && !pending) continue;
    appendMarkdown(index, "complete");
    if (title) parts.push({ title: title.replace(/\\(["\\])/g, "$1") });
    start = index + 1;
  }
  if (!start && !cited) return undefined;
  appendMarkdown(lines.length, phase);
  return parts;
}
