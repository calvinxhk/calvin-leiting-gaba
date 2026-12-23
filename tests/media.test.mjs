import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "node:http";
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents:
      'export * from "./client/media-links"; export * from "./server/media"; export * from "./shared/media";',
    resolveDir: process.cwd(),
  },
  platform: "node",
  bundle: true,
  format: "esm",
  write: false,
});
const { mediaLinks, describeMedia, readMedia, mediaChunk } = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

test("识别链接、尖括号、反引号和裸地址里的本机音视频，按出现顺序去重", () => {
  const text = [
    "成片 [片头](file:///demo/a%20b.mp4) 和 ![图](</demo/两 段(1).webm>)",
    "`/demo/音 乐.mp3`、`out/旁白.wav`，再看 http://localhost:4173/bgm.m4a?v=2。",
    "原路径：/demo/c.mov，~/Music/d.flac；重复 /demo/c.mov",
  ].join("\n");
  assert.deepEqual(mediaLinks(text), [
    "file:///demo/a%20b.mp4",
    "/demo/两 段(1).webm",
    "/demo/音 乐.mp3",
    "out/旁白.wav",
    "http://localhost:4173/bgm.m4a?v=2",
    "/demo/c.mov",
  ]);
  assert.deepEqual(mediaLinks("音乐 ~/Music/d.flac"), ["~/Music/d.flac"]);
});

test("外网地址、命令、通配符、代码块和其他文件不生成播放器", () => {
  for (const text of [
    "https://example.com/a.mp4",
    "[a](https://localhost.example.com/a.mp4)",
    "`ffmpeg -i in.mp4 out.mp4`",
    "`/demo/*.mp4`",
    "```sh\nopen /demo/a.mp4\n```",
    "~~~\n/demo/a.mp4",
    "[a](/demo/a.pdf) 和 mp4 格式",
  ])
    assert.deepEqual(mediaLinks(text), [], text);
  assert.deepEqual(mediaLinks("```\n/x/a.mp4\n```\n/x/b.mp4"), ["/x/b.mp4"]);
});

test("读取本机文件：空格与编码、相对路径和分段，伪装的链接不放行", async (step) => {
  const root = await mkdtemp(join(tmpdir(), "orbit-media-"));
  step.after(() => rm(root, { recursive: true }));
  const none = async () => null;
  const here = async () => root;
  await mkdir(join(root, "out"));
  const bytes = Buffer.alloc(mediaChunk + 10, 7);
  const file = join(root, "out", "两 段 100%.mp4");
  await writeFile(file, bytes);
  for (const source of [file, pathToFileURL(file).href, "file://" + file]) {
    const info = await describeMedia(source, none);
    assert.equal(info.name, "两 段 100%.mp4");
    assert.equal(info.size, bytes.length);
    assert.equal(info.type, "video/mp4");
  }
  assert.ok(await describeMedia("out/两 段 100%.mp4", here));
  assert.equal(await describeMedia("out/两 段 100%.mp4", none), null);
  const first = await readMedia(file, 0, none);
  assert.equal(first.length, mediaChunk);
  assert.equal((await readMedia(file, mediaChunk, none)).length, 10);
  assert.equal((await readMedia(file, bytes.length, none)).length, 0);

  await writeFile(join(root, "secret.txt"), "private");
  await symlink(join(root, "secret.txt"), join(root, "fake.mp4"));
  await mkdir(join(root, "folder.mp4"));
  for (const name of ["fake.mp4", "folder.mp4", "gone.mp4", "secret.txt"]) {
    assert.equal(await describeMedia(join(root, name), none), null, name);
    await assert.rejects(readMedia(join(root, name), 0, none), /不存在/);
  }
});

test("读取本机网址：不跟随跳转，不读网页，不访问其他机器", async (step) => {
  const server = createServer((request, response) => {
    if (request.url === "/a.mp3") {
      if (request.method === "HEAD") {
        response.writeHead(405).end();
        return;
      }
      response.writeHead(200, { "content-type": "audio/mpeg" });
      response.end("sound");
    } else if (request.url === "/move.mp3")
      response.writeHead(302, { location: "https://example.com/a.mp3" }).end();
    else response.writeHead(200, { "content-type": "text/html" }).end("page");
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  step.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port;
  const none = async () => null;
  const info = await describeMedia(base + "/a.mp3", none);
  assert.equal(info.type, "audio/mpeg");
  assert.equal(info.name, "a.mp3");
  assert.equal(
    Buffer.from(await readMedia(base + "/a.mp3", 0, none)).toString(),
    "sound",
  );
  for (const path of ["/move.mp3", "/page.mp3"]) {
    assert.equal(await describeMedia(base + path, none), null);
    await assert.rejects(readMedia(base + path, 0, none));
  }
  assert.equal(await describeMedia("https://example.com/a.mp3", none), null);
  await assert.rejects(readMedia("https://example.com/a.mp3", 0, none));
});
