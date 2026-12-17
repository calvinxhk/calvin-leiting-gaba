import { build } from "esbuild";
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
const result = await build({
  entryPoints: ["preview/demo.jsx"],
  bundle: true,
  minify: true,
  write: false,
  define: {
    "process.env.NODE_ENV": '"production"',
    __DEV__: "false",
    // React Native Web's animation module still reads the Node-style global.
    global: "globalThis",
  },
  alias: {
    "react-native": "react-native-web",
    "@getpaseo/plugin/client/ui": resolve("preview/icons.jsx"),
    "@getpaseo/plugin/client": resolve("preview/fixture.js"),
  },
});
mkdirSync("dist", { recursive: true });
writeFileSync(
  "dist/demo.html",
  `<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>星港 ORBIT · 交互样例</title><style>dialog::backdrop{background:#0005}@media(pointer:coarse){body{--native-label:15px;--native-hit:44px}header button{min-height:44px;min-width:44px}}body{margin:0;font:13px system-ui}header{display:flex;align-items:center;flex-wrap:wrap;gap:7px;padding:9px 14px;border-bottom:1px solid #8aa1b533}button{font:12px system-ui;border:0;color:inherit;border-radius:6px;padding:5px 9px;background:#8196b52b;cursor:pointer}header span{color:#b48e65;margin-right:auto}</style><div id="root"></div><script>${result.outputFiles[0].text.replace(/<\\\/script/gi, "<\\\\/script")}</script></html>`,
);
