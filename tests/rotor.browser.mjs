import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium, webkit } from "playwright";

const preview = new URL("../dist/demo.html?fleet=small", import.meta.url).href;
const scene = '[data-testid="station-scene"]';
const rotor = '[data-testid="station-rotor"]';
const fore = '[data-testid="station-fore"]';
const aft = '[data-testid="station-aft"]';

async function open(engine, step, options = {}) {
  const browser = await engine.launch();
  step.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1150 },
    deviceScaleFactor: 2,
    reducedMotion: "no-preference",
    ...options,
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  step.after(() => assert.deepEqual(errors, []));
  page.setDefaultTimeout(6000);
  await page.context().setOffline(true);
  await page.goto(preview);
  assert.equal(await page.locator("main").locator(rotor).count(), 0);
  await page.getByText("侧边栏", { exact: true }).click();
  await page
    .locator("aside")
    .getByRole("tab", { name: /^待应答/ })
    .click();
  await page.locator("aside").locator(scene).waitFor();
  return page;
}

async function ready(page) {
  await page.waitForFunction(
    (selector) =>
      document.querySelector(selector)?.getAnimations().length === 1,
    fore,
  );
  const layers = await page.locator(rotor).evaluate(async (element) => {
    const images = Array.from(element.querySelectorAll("img"));
    await Promise.all(images.map((image) => image.decode()));
    return {
      opacity: getComputedStyle(element).opacity,
      sizes: images.map((im) => [im.naturalWidth, im.naturalHeight]),
    };
  });
  assert.equal(layers.opacity, "1");
  assert.deepEqual(layers.sizes, [
    [936, 1404],
    [1024, 1024],
    [1024, 1024],
    [936, 1404],
  ]);
}

// The two complete decks must keep their centres and move exactly together
// even at the frame boundaries where the previous sheet could slide.
async function sweep(page) {
  const stats = await page.evaluate(
    ([fore, aft]) => {
      const decks = [fore, aft].map((selector) =>
        document.querySelector(selector),
      );
      const motions = decks.map((d) => d.getAnimations()[0]);
      const duration = motions[0].effect.getTiming().duration;
      const phaseGap = Math.abs(
        motions[0].currentTime - motions[1].currentTime,
      );
      motions.forEach((m) => m.pause());
      const centre = (d) => {
        const r = d.getBoundingClientRect();
        return [r.x + r.width / 2, r.y + r.height / 2];
      };
      const start = decks.map(centre);
      let drift = 0,
        error = 0;
      for (let i = 0; i <= 128; i++) {
        const time = i / 128;
        motions.forEach((m) => {
          m.currentTime = duration * time;
        });
        decks.forEach((d, j) => {
          const m = new DOMMatrix(getComputedStyle(d).transform);
          const [x, y] = centre(d);
          const angle = time * 2 * Math.PI;
          drift = Math.max(drift, Math.hypot(x - start[j][0], y - start[j][1]));
          error = Math.max(
            error,
            Math.abs(m.a - Math.cos(angle)),
            Math.abs(m.b - Math.sin(angle)),
            Math.abs(m.e),
            Math.abs(m.f),
          );
        });
      }
      return { duration, phaseGap, drift, error };
    },
    [fore, aft],
  );
  assert.equal(stats.duration, 78000);
  assert.ok(stats.phaseGap < 1, JSON.stringify(stats));
  // WebKit snaps intermediate layer bounds. Allow half a device pixel.
  assert.ok(stats.drift < 0.25, JSON.stringify(stats));
  assert.ok(stats.error < 0.001, JSON.stringify(stats));
}

for (const engine of [chromium, webkit]) {
  test(
    engine.name() + " 侧栏大星港的两层桁架整圈同轴旋转，昼夜切换不串图",
    async (step) => {
      const page = await open(engine, step);
      await ready(page);
      const visible = page.locator("aside").locator(scene);
      const clip = await visible.boundingBox();
      assert.ok(clip.width > 250 && clip.height > 400);
      assert.equal(await visible.getByRole("img").count(), 0);
      const first = await visible.screenshot();
      await page.waitForTimeout(900);
      const next = await visible.screenshot();
      assert.ok(!first.equals(next));
      await sweep(page);
      await page.getByText("切换主题", { exact: true }).click();
      await ready(page);
      await sweep(page);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.locator(rotor).waitFor({ state: "detached" });
      assert.equal(await visible.locator("img").count(), 1);
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await ready(page);
    },
  );
}

test("触屏窄侧栏中转轮跟随背景缩放，背景不拦截点按", async (step) => {
  const page = await open(webkit, step, {
    viewport: { width: 375, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  });
  await ready(page);
  const aside = page.locator("aside");
  const area = await aside.locator(scene).boundingBox();
  const front = await page.locator(fore).boundingBox();
  assert.ok(area && front);
  // The middle of the projected wheel belongs on the shaft in the painting.
  assert.ok(
    Math.abs(front.x + front.width / 2 - (area.x + (area.width * 443) / 936)) <
      1,
  );
  assert.ok(
    Math.abs(
      front.y + front.height / 2 - (area.y + (area.height * 951) / 1404),
    ) < 1,
  );
  await aside.getByRole("tab", { name: /^航行中/ }).tap();
  await aside.getByRole("tab", { name: /^待应答/ }).tap();
  await ready(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator(rotor).waitFor({ state: "detached" });
  const still = await aside.locator(scene).screenshot();
  await page.waitForTimeout(400);
  assert.ok(still.equals(await aside.locator(scene).screenshot()));
});
