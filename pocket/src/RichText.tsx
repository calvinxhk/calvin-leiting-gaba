import { memo, useState, type ReactNode } from "react";
import { Lexer, type Token } from "marked";
import { Check, Copy, ChevronDown } from "lucide-react";
import { IconButton } from "./ui.tsx";

// Only a small set of presentation nodes. URLs, images, embedded HTML and
// arbitrary plugin content must never become navigation, subrequests or code.
function inline(tokens: Token[] | undefined, depth = 0): ReactNode {
  return tokens?.map((t, i) => {
    if (depth > 5) return t.raw;
    switch (t.type) {
      case "strong":
        return <strong key={i}>{inline(t.tokens, depth + 1)}</strong>;
      case "em":
        return <em key={i}>{inline(t.tokens, depth + 1)}</em>;
      case "del":
        return <del key={i}>{inline(t.tokens, depth + 1)}</del>;
      case "codespan":
        return <code key={i}>{t.text}</code>;
      case "br":
        return <br key={i} />;
      case "link":
        return (
          <span key={i} className="linkText">
            {t.text}
          </span>
        );
      case "image":
        return "[图片" + (t.text ? " · " + t.text : "") + "]";
      case "escape":
        return t.text;
      case "text":
        return t.tokens ? inline(t.tokens, depth + 1) : t.text;
      default:
        return t.raw;
    }
  });
}
function CopyButton({ text }: { text: string }) {
  const [state, set] = useState("");
  return (
    <IconButton
      name={state || "复制代码"}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          set("已复制");
        } catch {
          set("请长按复制");
        }
        setTimeout(() => set(""), 1800);
      }}
    >
      {state === "已复制" ? <Check size={16} /> : state ? <small>{state}</small> : <Copy size={16} />}
    </IconButton>
  );
}
function blocks(tokens: Token[], depth = 0): ReactNode {
  return tokens.map((t, i) => {
    if (depth > 4) return t.raw;
    switch (t.type) {
      case "paragraph":
      case "text":
        return <p key={i}>{t.tokens ? inline(t.tokens) : t.text}</p>;
      case "space":
        return null;
      case "heading":
        return <h3 key={i}>{inline(t.tokens)}</h3>;
      case "hr":
        return <hr key={i} />;
      case "code":
        return (
          <div key={i} className="codeBox">
            <div>
              <span>{t.lang || "代码"}</span>
              <CopyButton text={t.text} />
            </div>
            <pre tabIndex={0}>{t.text}</pre>
          </div>
        );
      case "blockquote":
        return <blockquote key={i}>{blocks(t.tokens ?? [], depth + 1)}</blockquote>;
      case "list": {
        const List = t.ordered ? "ol" : "ul";
        return (
          <List key={i}>
            {(t.items as { tokens: Token[]; task?: boolean; checked?: boolean }[]).map((it, n) => (
              <li key={n}>
                {it.task ? (it.checked ? "☑ " : "☐ ") : ""}
                {blocks(it.tokens, depth + 1)}
              </li>
            ))}
          </List>
        );
      }
      default:
        return <p key={i}>{t.raw}</p>;
    }
  });
}
function formatted(text: string) {
  if (text.length > 9000) return <p>{text}</p>;
  try {
    return blocks(Lexer.lex(text, { gfm: true, breaks: true }));
  } catch {
    return <p>{text}</p>;
  }
}
export const RichText = memo(function RichText({
  text,
  plain = false,
  clipped = false,
}: {
  text: string;
  plain?: boolean;
  clipped?: boolean;
}) {
  const long = text.length > 2000 || text.split("\n", 40).length >= 40;
  const [expanded, toggle] = useState(false);
  const visible = long && !expanded ? text.split("\n", 20).join("\n").slice(0, 1400) + "…" : text;
  return (
    <div className="rich">
      {plain ? <p>{visible}</p> : formatted(visible)}
      {long && (
        <button className="textAction" onClick={() => toggle(!expanded)} aria-expanded={expanded}>
          {expanded ? "收起" : "展开长消息"}
          <ChevronDown size={16} />
        </button>
      )}
      {clipped && <small>内容过长，已截取预览。完整内容请在电脑查看。</small>}
    </div>
  );
});
