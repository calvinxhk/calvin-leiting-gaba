import { loopbackUrl, mediaType } from "../shared/media";

const most = 6;
const link =
  /!?\[[^\]\n]*\]\(\s*(?:<([^>\n]+)>|((?:[^\s()]|\([^\s()]*\))+))(?:\s+"[^"\n]*")?\s*\)/g;
const code = /`([^`\n]+)`/g;
const url = /(?:https?|file):\/\/[^\s<>"'`)\]，。；、）」]+/gi;
const path =
  /(?:^|[\s(<"'：:，（「])((?:~?\/|[A-Za-z]:[\\/])[^\s<>"'`()，。；、：（）「」]*\.[A-Za-z0-9]{2,4})(?![\w.])/g;

function playable(source: string) {
  if (/^https?:/i.test(source)) {
    const page = loopbackUrl(source);
    return !!page && !!mediaType(page.pathname);
  }
  if (/^[a-z][a-z0-9+.-]+:/i.test(source) && !/^file:/i.test(source))
    return false;
  // A command line or a pattern is not one file.
  if (/[*?|{}$]/.test(source)) return false;
  if (/\s/.test(source) && !/^(~?\/|[A-Za-z]:[\\/]|file:)/.test(source))
    return false;
  return !!mediaType(source);
}

// The audio and video files on this machine a finished reply points to, in
// reading order. Fenced code is an example or a log, not something to play.
export function mediaLinks(text: string): string[] {
  const prose = text.replace(
    /^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[`~]*[ \t]*$|$(?![\s\S]))/gm,
    "",
  );
  const found: { at: number; source: string }[] = [];
  // Blank out what a pattern has read, so a later one cannot read half of it.
  let rest = prose;
  for (const pattern of [link, code, url, path])
    rest = rest.replace(pattern, (whole: string, ...groups: unknown[]) => {
      const at = groups.find((value) => typeof value === "number") as number;
      const captured = groups
        .slice(0, groups.indexOf(at))
        .find((value) => typeof value === "string") as string | undefined;
      const source = (captured ?? whole).trim().replace(/#[^#/\\]*$/, "");
      if (playable(source)) found.push({ at, source });
      return " ".repeat(whole.length);
    });
  return [
    ...new Set(
      found
        .sort((left, right) => left.at - right.at)
        .map((item) => item.source),
    ),
  ].slice(0, most);
}
