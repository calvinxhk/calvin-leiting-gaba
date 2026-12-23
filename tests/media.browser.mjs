import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { chromium, webkit } from "playwright";

const sample = new URL(
  "../dist/demo.html?timeline=1&fleet=small",
  import.meta.url,
).href;

for (const [engine, viewport] of [
  [chromium, { width: 1360, height: 800 }],
  [chromium, { width: 320, height: 640 }],
  [chromium, { width: 667, height: 375 }],
  [webkit, { width: 390, height: 844 }],
]) {
  const phone = viewport.width < 800;
  test(`会话里的本机音视频 · ${engine.name()} ${viewport.width}×${viewport.height}`, async (t) => {
    const browser = await engine.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({
      viewport,
      isMobile: phone,
      hasTouch: phone,
    });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(sample);
    const chat = page.getByRole("region", { name: "会话时间线" });
    const card = (name) => chat.getByRole("group", { name, exact: true });
    const video = card("视频 片头.webm");
    const audio = card("音频 bgm.wav");
    const broken = card("音频 损坏.mp3");
    await audio.waitFor();
    // The message keeps its own words, and a deleted file adds nothing.
    await chat.getByText(/配乐是/).waitFor();
    assert.equal(await chat.getByRole("group").count(), 3);
    if (phone)
      for (const item of [video, audio, broken]) {
        const play = item.getByRole("button", { name: /^播放/ });
        await play.scrollIntoViewIfNeeded();
        const box = await play.boundingBox();
        assert.ok(box.width >= 44 && box.height >= 44);
        await play.tap();
      }
    const ready = (locator) =>
      locator.evaluate(
        (node) =>
          new Promise((done, fail) => {
            const report = () => done(node.duration);
            if (node.readyState >= 1) report();
            node.onloadedmetadata = report;
            setTimeout(() => fail(Error("no metadata")), 4000);
          }),
      );
    const seconds = await ready(audio.locator("audio"));
    assert.ok(Math.abs(seconds - 3) < 0.2, String(seconds));
    await audio.locator("audio").evaluate(async (node) => {
      node.muted = true;
      await node.play();
      node.currentTime = 2;
      node.pause();
    });
    if (engine === chromium) {
      await ready(video.locator("video"));
      const box = await video.locator("video").boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= viewport.width);
    }
    await broken.getByText("此格式无法播放").waitFor();
    assert.equal(await broken.locator("audio").count(), 0);
    assert.equal(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
      true,
    );
    assert.deepEqual(errors, []);
  });
}

test("手机播放页在沙盒策略下用分段消息拼出音频并播放", async (t) => {
  const { outputFiles } = await build({
    entryPoints: ["client/media-frame.ts"],
    bundle: true,
    format: "iife",
    globalName: "frame",
    write: false,
  });
  const browser = await webkit.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.addScriptTag({ content: outputFiles[0].text });
  const result = await page.evaluate(
    () =>
      new Promise((done, fail) => {
        // One second of silence, sent in two uneven parts.
        const bytes = new Uint8Array(8044).fill(128);
        const view = new DataView(bytes.buffer);
        const word = (at, text) =>
          [...text].forEach((c, i) => (bytes[at + i] = c.charCodeAt(0)));
        word(0, "RIFF");
        view.setUint32(4, 8036, true);
        word(8, "WAVEfmt ");
        view.setUint32(16, 16, true);
        view.setUint16(20, 1, true);
        view.setUint16(22, 1, true);
        view.setUint32(24, 8000, true);
        view.setUint32(28, 8000, true);
        view.setUint16(32, 1, true);
        view.setUint16(34, 8, true);
        word(36, "data");
        view.setUint32(40, 8000, true);
        const iframe = document.createElement("iframe");
        iframe.sandbox = "allow-scripts";
        // The policy Paseo's HtmlFrame puts in front of the page. The probe
        // reports what the player made of the file.
        iframe.srcdoc =
          `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; style-src 'unsafe-inline'; media-src data: blob:">` +
          window.frame.playerPage("audio") +
          `<script>player.onloadedmetadata=()=>parent.postMessage(player.duration,"*")</script>`;
        addEventListener("message", ({ data }) => {
          if (data !== "ready") return done(data);
          const send = (value) => iframe.contentWindow.postMessage(value, "*");
          send({ part: window.frame.base64(bytes.subarray(0, 5001)) });
          send({ part: window.frame.base64(bytes.subarray(5001)) });
          send({ type: "audio/wav" });
        });
        document.body.append(iframe);
        setTimeout(() => fail(Error("no reply")), 6000);
      }),
  );
  assert.ok(Math.abs(result - 1) < 0.1, String(result));
});
