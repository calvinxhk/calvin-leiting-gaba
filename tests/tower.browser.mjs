import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

const preview = new URL("../dist/demo.html", import.meta.url).href;
const storageKey = "calvin-demo-tower-board";
const button = (root, name) =>
  root.getByRole("button", { name, exact: typeof name === "string" }).first();
const tab = (root, name) => root.getByRole("tab", { name, exact: true });
const board = (page) =>
  page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) || '{"items":[]}'),
    storageKey,
  );
async function screen(step, engine, width, height, query = "") {
  const browser = await engine.launch();
  step.after(() => browser.close());
  const touch = width < 1000;
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
    reducedMotion: "reduce",
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // Even a failed assertion must not leave a test talking to a live repo.
  await page.route("https://api.github.com/**", (route) => route.abort());
  page.setDefaultTimeout(5000);
  await page.goto(preview + query);
  const main = page.locator("main");
  const hit = async (locator) => {
    await locator.waitFor();
    if (touch) {
      const box = await locator.boundingBox();
      assert.ok(
        box.width >= 44 && box.height >= 44,
        JSON.stringify({ box, target: String(locator) }),
      );
      await locator.tap();
    } else await locator.click();
  };
  const go = (name) => hit(tab(main, name));
  const press = (name) => hit(button(main, name));
  const verify = async () => {
    assert.ok(
      await main.evaluate(
        (node) =>
          node.scrollWidth <= node.clientWidth + 1 &&
          document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    assert.deepEqual(errors, []);
  };
  return { page, main, touch, hit, go, press, verify };
}

for (const [engine, w, h] of [
  [chromium, 1440, 980],
  [webkit, 320, 640],
  [chromium, 812, 375],
]) {
  test(
    engine.name() +
      " " +
      w +
      "×" +
      h +
      " 驾驶舱筛选、打开会话、带来源加入任务并跨重载恢复",
    async (step) => {
      const { page, main, touch, go, press, verify } = await screen(
        step,
        engine,
        w,
        h,
      );
      if (w === 320) await page.getByText("切换主题", { exact: true }).click();
      await go("驾驶舱");
      await press("上下文 5");
      await main.getByText("继续前先整理关键结论和待办").first().waitFor();
      await press("等你处理 9");
      await main.getByText("检查报错和最后一步执行结果").first().waitFor();
      await press("下一页");
      await main.getByText("2 / 3", { exact: true }).waitFor();
      await press("上一页");
      await press("打开会话 · 驾驶舱 体验优化");
      const target = await page.locator("#target").innerText();
      assert.match(target, /agentId/);
      await page.locator("#target").click();
      await press("加入任务 体验优化");
      await press("查看任务 体验优化");
      assert.equal((await board(page)).items.length, 1);
      await press("回到会话 体验优化");
      assert.equal(await page.locator("#target").innerText(), target);
      await page.locator("#target").click();
      await press("设为当前任务 体验优化");
      await go("驾驶舱");
      await main.getByText("当前任务", { exact: true }).waitFor();
      await press("查看任务");
      await page.reload();
      await go("任务");
      await button(main, "取消当前任务 体验优化").waitFor();
      await press("完成任务 体验优化");
      assert.equal((await board(page)).active, "");
      await go("已完成");
      await press("恢复任务 体验优化");
      await go("全部任务");
      await page.getByText("构建机离线", { exact: true }).click();
      await main
        .getByText(/关联会话暂不可用/)
        .first()
        .waitFor();
      assert.equal(await button(main, "回到会话 体验优化").count(), 0);
      await page.getByText("构建机上线", { exact: true }).click();
      await button(main, "回到会话 体验优化").waitFor();
      if (touch) await press("从会话加入任务");
      await press(/^加入任务 /);
      assert.equal((await board(page)).items.length, 2);
      await verify();
    },
  );
  test(
    engine.name() +
      " " +
      w +
      "×" +
      h +
      " 星图触点、相邻项目、范围同步和列表返回",
    async (step) => {
      const { main, go, press, touch, verify } = await screen(
        step,
        engine,
        w,
        h,
      );
      await go("星图");
      const stars = main.getByRole("button", { name: /^星图项目 / });
      await stars.first().waitFor();
      assert.equal(await stars.count(), 6);
      const rects = [];
      for (const star of await stars.all()) {
        const box = await star.boundingBox();
        if (touch) assert.ok(box.width >= 44 && box.height >= 44);
        for (const b of rects)
          assert.ok(
            box.x >= b.x + b.width ||
              b.x >= box.x + box.width ||
              box.y >= b.y + b.height ||
              b.y >= box.y + box.height,
            "星体触点不能重叠",
          );
        rects.push(box);
      }
      if (!touch) await button(main, /^星图项目 Aurora /).press("Enter");
      else await press(/^星图项目 Aurora /);
      await main.getByText("Aurora · 12", { exact: true }).waitFor();
      await press("查看相连项目 Nebula");
      await main.getByText("Nebula · 10", { exact: true }).waitFor();
      if (touch) {
        await press("查看 10 个会话");
        const first = await button(main, /^打开会话 /).boundingBox();
        assert.ok(first && first.y >= 0 && first.y < h, JSON.stringify(first));
        await go("星图");
      }
      await press("显示全部项目");
      await main.getByText("全部主机 · 49", { exact: true }).waitFor();
      await press(/^只看主机 构建机 /);
      await main.getByText("构建机 · 18", { exact: true }).waitFor();
      await go("驾驶舱");
      await button(main, "等你处理 4").waitFor();
      await press("清除筛选");
      await button(main, "等你处理 9").waitFor();
      await go("总览");
      await main.getByText("全部主机 · 49", { exact: true }).waitFor();
      await verify();
    },
  );
}

for (const [engine, w, h] of [
  [chromium, 1270, 860],
  [webkit, 375, 780],
]) {
  test(
    engine.name() +
      " " +
      w +
      " 任务编辑、取消、完成、恢复和确认删除，不修改侧栏设置",
    async (step) => {
      const { page, main, go, press, verify, touch } = await screen(
        step,
        engine,
        w,
        h,
      );
      await go("任务");
      const field = main.getByPlaceholder("添加一条任务");
      await field.fill("  ");
      assert.ok(await button(main, "添加").isDisabled());
      await field.fill(" 检查    横屏 ");
      if (touch) await press("添加");
      else await field.press("Enter");
      await press("编辑任务 检查 横屏");
      await main.getByPlaceholder("任务标题").fill("取消这次修改");
      await press("取消");
      await press("编辑任务 检查 横屏");
      await main.getByPlaceholder("任务标题").fill("横屏复查");
      await press("保存");
      await press("完成任务 横屏复查");
      await go("已完成");
      await press("恢复任务 横屏复查");
      await go("待办");
      await press("删除任务 横屏复查");
      await press("取消");
      assert.equal((await board(page)).items.length, 1);
      assert.equal(
        await page.evaluate(() => localStorage.getItem("calvin-demo")),
        null,
      );
      await press("删除任务 横屏复查");
      await press("确认删除");
      assert.equal((await board(page)).items.length, 0);
      await verify();
    },
  );
}

const issues = [
  { number: 9, title: "修订说明", labels: [] },
  {
    number: 17,
    title: "修正列表边界",
    labels: [],
    html_url: "https://example.net/unsafe-link",
  },
  { number: 111, title: "回归测试 PR", pull_request: {} },
  {
    number: 25,
    title: "修复跨主机时间差",
    labels: [{ name: "priority:high" }],
  },
  { number: 99, title: "已完成条目", state: "closed" },
].map((item) => ({
  state: "open",
  updated_at: "2026-01-03T00:00:00Z",
  ...item,
}));
const reply = (route, data, status = 200) =>
  route.fulfill({
    status,
    headers: { "access-control-allow-origin": "*" },
    json: data,
  });
for (const [engine, w, h] of [
  [chromium, 1440, 900],
  [webkit, 320, 640],
  [chromium, 812, 375],
]) {
  test(
    engine.name() +
      " " +
      w +
      "×" +
      h +
      " 会话引用离线可用，关联后自动推荐、刷新、入队、断开",
    async (step) => {
      const { page, main, go, press, verify } = await screen(
        step,
        engine,
        w,
        h,
        "?refs=1",
      );
      const requests = [];
      let status = 200;
      await page.route("https://api.github.com/**", (route) => {
        requests.push([route.request().method(), route.request().url()]);
        return reply(route, issues, status);
      });
      await go("Issue");
      await main.getByText("会话中的引用", { exact: true }).waitFor();
      await press("打开 Issue orbit-demo/other#6");
      assert.match(
        await page.locator("#target").innerText(),
        /https:\/\/github.com\/orbit-demo\/other\/issues\/6/,
      );
      await page.locator("#target").click();
      const input = main.getByPlaceholder("所有者/仓库名");
      await input.fill("https://example.net/other/invalid");
      assert.equal(await button(main, "关联公开仓库").isDisabled(), true);
      assert.deepEqual(requests, []);
      await input.fill("https://github.com/Orbit-Demo/Sample");
      await press("关联公开仓库");
      await main.getByText("#17 · 会话提及", { exact: true }).waitFor();
      assert.equal(await main.getByText("回归测试 PR").count(), 0);
      assert.equal(await main.getByText("已完成条目").count(), 0);
      assert.deepEqual(requests, [
        [
          "GET",
          "https://api.github.com/repos/orbit-demo/sample/issues?state=open&sort=updated&direction=desc&per_page=50",
        ],
      ]);
      const hits = main.getByRole("button", {
        name: /^打开 Issue orbit-demo\/sample#/,
      });
      assert.equal(
        await hits.first().getAttribute("aria-label"),
        "打开 Issue orbit-demo/sample#17",
      );
      await go("驾驶舱");
      await main.getByText("修正列表边界", { exact: true }).waitFor();
      await press("加入任务 修正列表边界");
      await main.getByText("修复跨主机时间差", { exact: true }).waitFor();
      assert.equal(requests.length, 1);
      await go("Issue");
      await press("查看任务 修正列表边界");
      await press("打开 Issue orbit-demo/sample#17");
      assert.equal(
        await page.locator("#target").innerText(),
        "模拟跳转 https://github.com/orbit-demo/sample/issues/17",
      );
      await page.locator("#target").click();
      assert.equal((await board(page)).items.length, 1);
      await page.reload();
      await go("Issue");
      await main.getByText("#17 · 会话提及", { exact: true }).waitFor();
      assert.equal(requests.length, 2);
      status = 429;
      await press("刷新 Issue");
      await main.getByText(/GitHub 暂时限制了访问/).waitFor();
      await main.getByText("修正列表边界", { exact: true }).waitFor();
      await press("管理公开仓库");
      await input.fill("orbit-demo/other");
      status = 404;
      await press("更换仓库");
      await main.getByText(/找不到公开仓库/).waitFor();
      assert.equal(
        await main.getByText("修正列表边界", { exact: true }).count(),
        0,
      );
      await press("管理公开仓库");
      await press("断开公开仓库");
      await input.waitFor();
      const after = await board(page);
      assert.equal(after.repo, "");
      assert.equal(after.items.length, 1);
      await go("任务");
      await button(main, "打开 Issue orbit-demo/sample#17").waitFor();
      await verify();
    },
  );
}

test("储存失败保留任务草稿，可以重读和再次提交", async (step) => {
  const { page, main, go, press, verify } = await screen(
    step,
    webkit,
    375,
    812,
  );
  await page.addInitScript((key) => {
    const write = Storage.prototype.setItem;
    let first = true;
    Storage.prototype.setItem = function (k, v) {
      if (first && k === key) {
        first = false;
        throw new Error("storage unavailable");
      }
      return write.call(this, k, v);
    };
  }, storageKey);
  await page.reload();
  await go("任务");
  const field = main.getByPlaceholder("添加一条任务");
  await field.fill("保留未提交内容");
  await press("添加");
  await main.getByText(/保存失败，修改未生效/).waitFor();
  assert.equal((await board(page)).items.length, 0);
  await press("重新读取任务");
  assert.equal(await field.inputValue(), "保留未提交内容");
  await press("添加");
  await button(main, "完成任务 保留未提交内容").waitFor();
  assert.equal((await board(page)).items.length, 1);
  await verify();
});

test("星图选项目后只读取明确关联的仓库，断开后不再请求，任务来源仍可回到会话", async (step) => {
  const { page, main, go, press, verify } = await screen(
    step,
    webkit,
    375,
    812,
  );
  const requests = [];
  await page.route("https://api.github.com/**", (route) => {
    const repo = new URL(route.request().url()).pathname.split("/")[3];
    requests.push(repo);
    return reply(route, [
      { number: 23, title: repo + " 的待办", state: "open" },
    ]);
  });
  await go("Issue");
  const connect = async (repo) => {
    await main.getByPlaceholder("所有者/仓库名").fill("orbit-demo/" + repo);
    await press("关联公开仓库");
    await main.getByText(repo + " 的待办", { exact: true }).waitFor();
  };
  await connect("global");
  await go("星图");
  await press(/^星图项目 Aurora /);
  await go("Issue");
  await main.getByText(/项目仓库 · Aurora/).waitFor();
  await connect("aurora");
  assert.deepEqual(requests, ["global", "aurora"]);
  await go("星图");
  await press("查看相连项目 Nebula");
  await go("Issue");
  await main.getByText(/项目仓库 · Nebula/).waitFor();
  assert.equal(await main.getByText("aurora 的待办").count(), 0);
  assert.deepEqual(requests, ["global", "aurora"]);
  await go("星图");
  await press("查看相连项目 Aurora");
  await go("驾驶舱");
  await main.getByText("aurora 的待办", { exact: true }).waitFor();
  await go("Issue");
  await press("管理公开仓库");
  await press("断开公开仓库");
  await press(/^加入任务 排查 · /);
  await press(/^查看任务 排查 · /);
  await press(/^回到会话 /);
  assert.match(await page.locator("#target").innerText(), /agentId/);
  const disconnected = requests.length;
  await go("Issue");
  await main.getByPlaceholder("所有者/仓库名").waitFor();
  assert.equal(requests.length, disconnected);
  await press("清除筛选");
  await main.getByText("global 的待办", { exact: true }).waitFor();
  assert.equal(requests.at(-1), "global");
  await verify();
});

test("未读取完就换仓库，过时请求不能污染新列表", async (step) => {
  const { page, main, go, press, verify } = await screen(
    step,
    chromium,
    1280,
    840,
  );
  const held = Promise.withResolvers();
  const old = Promise.withResolvers();
  await page.route("https://api.github.com/**", async (route) => {
    const slow = route.request().url().includes("/old/");
    if (slow) {
      old.resolve();
      await held.promise;
    }
    await reply(route, [
      { number: 1, title: slow ? "过时结果" : "新项目", state: "open" },
    ]).catch(() => {});
  });
  await go("Issue");
  await main.getByPlaceholder("所有者/仓库名").fill("demo/old");
  const sent = page.waitForRequest("https://api.github.com/repos/demo/old/**", {
    timeout: 5000,
  });
  await press("关联公开仓库");
  await sent;
  await old.promise;
  await press("管理公开仓库");
  await main.getByPlaceholder("所有者/仓库名").fill("demo/new");
  await press("更换仓库");
  await main.getByText("新项目", { exact: true }).waitFor();
  held.resolve();
  await go("驾驶舱");
  await main.getByText("新项目", { exact: true }).waitFor();
  assert.equal(await main.getByText("过时结果", { exact: true }).count(), 0);
  await verify();
});

test("触屏平板旋转和切换视图后保留输入草稿，未提交时不发请求也不持久化", async (step) => {
  const { page, main, go, verify } = await screen(step, chromium, 375, 812);
  const requests = [];
  page.on("request", (req) => {
    if (req.url().includes("api.github.com")) requests.push(req.url());
  });
  await go("任务");
  const title = main.getByPlaceholder("添加一条任务");
  await title.fill("横屏复查");
  await page.setViewportSize({ width: 1180, height: 820 });
  await button(main, "从会话加入任务").waitFor({ state: "detached" });
  assert.equal(await title.inputValue(), "横屏复查");
  await go("Issue");
  const repo = main.getByPlaceholder("所有者/仓库名");
  await repo.fill("orbit-demo/sample");
  await page.setViewportSize({ width: 375, height: 812 });
  // Wait for the tower itself to move its panes below the tab bar.
  await page.waitForFunction(() => {
    const field = document.querySelector(
      'main input[placeholder="所有者/仓库名"]',
    );
    const sessions = document.querySelector('main [aria-label^="打开会话 "]');
    return (
      field &&
      sessions &&
      sessions.getBoundingClientRect().top >
        field.getBoundingClientRect().bottom
    );
  });
  await go("任务");
  await button(main, "从会话加入任务").waitFor();
  assert.equal(await title.inputValue(), "横屏复查");
  await go("Issue");
  assert.equal(await repo.inputValue(), "orbit-demo/sample");
  assert.deepEqual(requests, []);
  assert.equal((await board(page)).items.length, 0);
  await verify();
});
