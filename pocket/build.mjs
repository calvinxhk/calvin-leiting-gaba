import { build } from "esbuild";
import { mkdir, readFile, writeFile, rm, copyFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
await rm("dist", { recursive: true, force: true });
await mkdir("dist");
const result = await build({
  entryPoints: { pocket: "src/main.tsx" },
  outdir: "dist",
  format: "esm",
  splitting: true,
  platform: "browser",
  target: "chrome74",
  external: ["*.jpg"],
  jsx: "automatic",
  bundle: true,
  minify: true,
  metafile: true,
  legalComments: "eof",
  logLevel: "info",
  define: { "process.env.NODE_ENV": '"production"' },
});
const artwork = await readFile("../client/orbit-media.ts", "utf8");
for (const name of ["station", "panorama", "stationDay", "panoramaDay"]) {
  const data = artwork.match(
    new RegExp("export const " + name + ' = [{] uri: "data:image/jpeg;base64,([^"]+)'),
  )?.[1];
  if (!data) throw new Error("Missing Orbit image " + name);
  await writeFile("dist/" + name + ".jpg", Buffer.from(data, "base64"));
}
await copyFile("../client/orbit.png", "dist/orbit.png");
await copyFile("index.html", "dist/index.html");
const packages = new Set();
for (const input of Object.keys(result.metafile.inputs)) {
  const match = input.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)/);
  if (match) packages.add(match[1]);
}
const credits = [];
for (const dir of [...packages].sort()) {
  const meta = JSON.parse(await readFile(dir + "/package.json", "utf8"));
  const names = (await readdir(dir)).filter((n) =>
    /^(license|licence|notice|unlicense|copying)([.\-_].*)?$/i.test(n),
  );
  const texts = await Promise.all(names.map((n) => readFile(dir + "/" + n, "utf8")));
  if (!texts.length && !["Unlicense", "CC0-1.0"].includes(meta.license))
    throw new Error("No license for " + dir);
  credits.push([meta.name + " " + meta.version, meta.license, ...texts].join("\n"));
}
await writeFile("dist/credits.txt", credits.join("\n\n────────────────────────────\n\n"));
