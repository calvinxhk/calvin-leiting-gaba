import { strict as assert } from "node:assert";
import { chromium, webkit } from "playwright";
import { serve } from "../serve.mjs";

export const byButton = (p, name) => p.getByRole("button", { name, exact: true });
export async function screen(
  t,
  { engine = "chromium", width = 393, height = 852, touch = width < 1000, theme = "dark" } = {},
) {
  const http = await serve();
  t.after(() => http.close());
  const browser = await { chromium, webkit }[engine].launch();
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
    reducedMotion: "reduce",
    colorScheme: theme,
    locale: "zh-CN",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("crash", () => errors.push("renderer crashed"));
  await page.route("**/*", (route) => {
    if (
      route
        .request()
        .url()
        .startsWith(http.url + "/")
    )
      return route.continue();
    errors.push("external request");
    return route.abort();
  });
  t.after(async () => {
    await browser.close();
    assert.deepEqual(errors, []);
  });
  page.setDefaultTimeout(6500);
  await page.goto(http.url);
  await byButton(page, "先体验离线演示").waitFor();
  return page;
}

export async function fits(page) {
  const issues = await page.evaluate(() => {
    const errors = [];
    for (const e of document.querySelectorAll(
      "#root,.onboard,.sky,.scanbuttons,.pairing,.hub,.controls,.top,.header,.directory,.chat,.transcript,.compose,.sheetBody,.sheetHead",
    )) {
      if (e.clientWidth && e.scrollWidth > e.clientWidth + 2)
        errors.push([e.className || e.id, e.scrollWidth, e.clientWidth]);
    }
    const scope = document.querySelector("dialog[open]") ?? document;
    for (const e of scope.querySelectorAll("button,select,textarea,.check,.answer")) {
      const { width: w, height: h } = e.getBoundingClientRect();
      if (w && h && (w < 43.8 || h < 43.8))
        errors.push([e.getAttribute("aria-label") ?? e.textContent.slice(0, 18), w, h]);
    }
    return errors;
  });
  assert.deepEqual(issues, []);
}
export async function atBottom(page) {
  await page.waitForFunction(() => {
    const el = document.querySelector(".transcript");
    return el && el.scrollHeight - el.clientHeight - el.scrollTop < 4;
  });
}
export async function search(page, text) {
  const input = page.getByRole("textbox", { name: "搜索会话" });
  await input.fill(text);
  return input;
}
