// Codex's bundled document skills (pdf, documents, presentations,
// spreadsheets) tell the model to cite files as
//   :codex-file-citation{path="/abs/file.pdf" purpose="output"}
// Codex's own app draws these as file cards. Paseo has no renderer for them,
// so the directive shows up as raw text. This turns each one into the
// same Markdown file link the rest of the message already uses.

const directive = /:{1,2}codex-file-citation\{([^}\n]*)\}/g;
const marker = /:{1,2}codex-file-citation\{/;
const attribute = /([A-Za-z_][\w-]*)\s*=\s*"([^"]*)"/g;

export function hasCitation(text: string): boolean {
  return marker.test(text);
}

function attributes(body: string): Record<string, string> {
  const found: Record<string, string> = {};
  for (const [, key, value] of body.matchAll(attribute)) found[key] = value;
  return found;
}

function baseName(path: string): string {
  const trimmed = path.replace(/\/+$/, "");
  return trimmed.slice(trimmed.lastIndexOf("/") + 1) || trimmed;
}

// Where inside the file the citation points, in the reader's words.
function locator(found: Record<string, string>): string {
  if (found.page_number) return `第 ${found.page_number} 页`;
  if (found.sheet && found.range) return `${found.sheet}!${found.range}`;
  if (found.sheet) return found.sheet;
  if (found.range) return found.range;
  if (found.line_start && found.line_end)
    return `第 ${found.line_start}–${found.line_end} 行`;
  if (found.line_start) return `第 ${found.line_start} 行`;
  return "";
}

const escapeLabel = (text: string) => text.replace(/([\\[\]*_`])/g, "\\$1");

// The other links in these messages are written as file:///raw/path. Keep
// that form, and wrap the destination in <> only when a space or bracket
// would otherwise end it early.
function destination(path: string): string {
  const url = "file://" + path;
  return /[\s()<>]/.test(url)
    ? `<${url.replace(/[<>]/g, encodeURIComponent)}>`
    : url;
}

export function citationMarkdown(body: string): string {
  const found = attributes(body);
  const path = found.path ?? "";
  const where = locator(found);
  const name = path ? baseName(path) : "文件";
  const label = escapeLabel(where ? `${name} · ${where}` : name);
  // Only absolute paths on this machine can be opened. A live artifact
  // reference is named but not linked.
  if (!path.startsWith("/")) return label;
  return `[${label}](${destination(path)})`;
}

const opening = ":codex-file-citation{";

// While a reply streams, a directive can arrive half written. Hold back the
// unfinished tail so the raw syntax never flashes on screen.
function withoutUnfinished(text: string): string {
  const open = text.search(/:{1,2}codex-file-citation\{[^}\n]*$/);
  if (open >= 0) return text.slice(0, open);
  const colon = text.lastIndexOf(":");
  if (colon < 0 || text.length - colon > opening.length + 1) return text;
  const tail = text.slice(
    colon > 0 && text[colon - 1] === ":" ? colon - 1 : colon,
  );
  return opening.startsWith(tail.replace(/^::/, ":"))
    ? text.slice(0, text.length - tail.length)
    : text;
}

export function renderCitations(
  text: string,
  phase: "streaming" | "complete" = "complete",
): string {
  const source = phase === "streaming" ? withoutUnfinished(text) : text;
  return source.replace(directive, (_, body: string) => citationMarkdown(body));
}
