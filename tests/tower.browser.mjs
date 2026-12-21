import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

// Only the bundled offline fixture is used. The tower reads hosts, sessions
// and quotas from it and sends nothing anywhere.
const preview = new URL("../dist/demo.html", import.meta.url).href;
const button = (root, name) =>
  root.getByRole("button", { name, exact: typeof name === "string" }).first();

const skyFrame = (sky) =>
  sky.evaluate((node) =>
    [...node.querySelectorAll("*")]
      .map((el) => el.style.transform + "|" + el.style.opacity)
      .join(";"),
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
  // The tower must work without any network at all.
  await page.context().setOffline(true);
  page.setDefaultTimeout(5000);
  await page.goto(preview + query);
  const main = page.locator("main");
  const hit = async (locator) => {
    await locator.waitFor();
    if (touch) {
      await locator.scrollIntoViewIfNeeded();
      const box = await locator.boundingBox();
      assert.ok(
        box.width >= 44 && box.height >= 44,
        JSON.stringify({ box, target: String(locator) }),
      );
      await locator.tap();
    } else await locator.click();
  };
  const press = (name) => hit(button(main, name));
  const shown = async (locator) => {
    const box = await locator.boundingBox();
    assert.ok(
      box && box.y >= 0 && box.y + box.height <= height,
      String(locator),
    );
  };
  const kinds = () =>
    main
      .getByRole("region", { name: "先机" })
      .getByRole("group")
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("aria-label").split(" · ")[0]),
      );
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
  return { page, main, touch, hit, press, shown, kinds, verify };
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
      " 先机打开会话、跳到燃料舱、展开收起，滚到底并能从侧栏回来",
    async (step) => {
      const { page, main, touch, press, shown, kinds, verify } = await screen(
        step,
        engine,
        w,
        h,
      );
      await main.getByText("2 项紧急", { exact: true }).waitFor();
      await main.getByText("4/6 台在线", { exact: true }).waitFor();
      // The quota summary lives at the bottom of the sidebar only.
      assert.equal(await button(main, "查看燃料").count(), 0);
      assert.equal(await main.getByText(/^燃料 · Codex · 每周/).count(), 0);
      await press("查看先机 · 2 项紧急");
      await shown(main.getByText("先机", { exact: true }));
      assert.deepEqual(await kinds(), [
        "异常",
        "燃料",
        "等你",
        "上下文",
        "停滞",
      ]);
      // Each line points at one session or one reading, never a list.
      await press(/^打开会话 · 4 个会话待回答或确认/);
      assert.match(await page.locator("#target").innerText(), /agentId/);
      await button(page, /^模拟跳转/).click();
      await press(/^看燃料舱 · Claude Max 20x/);
      await shown(main.getByText("燃料舱", { exact: true }));
      await shown(main.getByText("Max 20x", { exact: true }));
      assert.equal(
        await button(main, "提醒优先").getAttribute("aria-pressed"),
        "true",
      );
      await press("剩余最多");
      await shown(main.getByText("Pro", { exact: true }));
      await press("再看 4 条");
      assert.equal((await kinds()).length, 9);
      await press(/^看燃料舱 · Codex · Mac mini · office/);
      const problem = main
        .getByRole("region", { name: "燃料舱" })
        .getByText("登录已过期", { exact: true });
      await shown(problem);
      await press("剩余最多");
      assert.equal(await problem.count(), 0);
      await press("收起");
      assert.equal((await kinds()).length, 5);
      const end = main.getByRole("button", { name: /查看提出已满 7 天/ });
      await end.scrollIntoViewIfNeeded();
      await shown(end);
      await verify();
      // A phone shows one surface at a time. The sidebar is the way back.
      if (touch && w < 750) {
        await button(page, "侧边栏").tap();
        await page
          .locator("aside")
          .getByRole("tab", { name: "全舰队 49" })
          .waitFor();
        await button(page.locator("aside"), "塔台").tap();
        await main.getByRole("region", { name: "先机" }).waitFor();
        assert.deepEqual(await kinds(), [
          "异常",
          "燃料",
          "等你",
          "上下文",
          "停滞",
        ]);
      }
      await verify();
    },
  );
}

for (const [engine, w, h] of [
  [chromium, 1440, 980],
  [webkit, 375, 780],
]) {
  test(
    engine.name() + " " + w + " 主机离线和会话进展实时改写先机",
    async (step) => {
      const { page, main, press, kinds, verify } = await screen(
        step,
        engine,
        w,
        h,
      );
      const lead = (kind) =>
        main
          .getByRole("region", { name: "先机" })
          .getByLabel(new RegExp("^" + kind + " · "));
      const host = button(main, /^查看主机 构建机 · /);
      await host.getByText("航行中 7", { exact: true }).waitFor();
      await press("再看 4 条");
      await lead("主机").getByText("2 台主机未连接").waitFor();
      const quota = lead("燃料").first();
      assert.match(
        await quota.getAttribute("aria-label"),
        /可用 · 构建机 · Codex Pro · 剩余 42%/,
      );
      await button(page, "构建机离线").click();
      await host.getByText("离线", { exact: true }).waitFor();
      await lead("主机").getByText("3 台主机未连接").waitFor();
      await main.getByText(/^3\/6 台在线/).waitFor();
      // The plan with room is now suggested on a host that is still online.
      await page.waitForFunction(
        () =>
          ![...document.querySelectorAll('main [role="group"]')].some((node) =>
            /^燃料 · .*可用 · 构建机 ·/.test(node.getAttribute("aria-label")),
          ),
      );
      await button(page, "构建机上线").click();
      await host.getByText("航行中 7", { exact: true }).waitFor();
      await lead("主机").getByText("2 台主机未连接").waitFor();
      // A new question joins the waiting line; answering it takes it away.
      await button(page, "模拟进度").click();
      await lead("等你").getByText("5 个会话待回答或确认").waitFor();
      await button(page, "模拟进度").click();
      await lead("等你").getByText("4 个会话待回答或确认").waitFor();
      assert.equal((await kinds()).length, 9);
      await verify();
    },
  );
}

for (const [engine, w, h] of [
  [chromium, 1440, 980],
  [webkit, 320, 640],
  [chromium, 812, 375],
]) {
  test(`${engine.name()} ${w}×${h} 图形渲染失败时其余卡片可用，星图和燃料舱可分别重试`, async (step) => {
    const { page, main, touch, press, verify } = await screen(
      step,
      engine,
      w,
      h,
      "#no-charts",
    );
    const retryMap = button(main, "重试 · 舰队星图");
    const retryFuel = button(main, "重试 · 燃料舱");
    await retryMap.waitFor();
    await retryFuel.waitFor();
    await press("再看 4 条");
    await button(page, "构建机离线").click();
    await main.getByLabel(/^全舰队 31 · /).waitFor();
    await verify();
    await page.evaluate(() => {
      location.hash = "";
    });
    if (touch) await press("重试 · 舰队星图");
    else {
      await retryMap.focus();
      await page.keyboard.press("Enter");
    }
    await main.getByLabel(/^查看主机 构建机 · 离线$/).waitFor();
    await retryMap.waitFor({ state: "detached" });
    const sky = main.getByRole("group", { name: "舰队星图画面" });
    const still = await skyFrame(sky);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await sky.locator('[style*="scale("]').first().waitFor();
    await press("重试 · 燃料舱");
    // The gauges mount during this change. They must not interfere with
    // the map's motion preference listener.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await retryFuel.waitFor({ state: "detached" });
    await sky.locator('[style*="scale("]').first().waitFor({ state: "hidden" });
    assert.equal(await skyFrame(sky), still);
    await main.getByText("燃料舱", { exact: true }).waitFor();
    await main.getByRole("button", { name: "收起", exact: true }).waitFor();
    await verify();
  });
}

test("会话少时提醒写出具体会话，没有异常就不出现异常一行", async (step) => {
  const { main, kinds, verify } = await screen(
    step,
    chromium,
    1280,
    900,
    "?fleet=small",
  );
  await main.getByText("2 项预警", { exact: true }).waitFor();
  assert.deepEqual(await kinds(), ["等你", "燃料"]);
  await main
    .getByRole("region", { name: "先机" })
    .getByText("「帮我写一段一分钟的自我介绍视频脚本，先给结构」等你回答")
    .waitFor();
  await main
    .getByRole("region", { name: "项目动向" })
    .getByLabel(/^个人笔记 · 待应答 1，近 1 小时 1，共 1 · 1 台主机/)
    .waitFor();
  await verify();
});

for (const [engine, w, h] of [
  [chromium, 1440, 980],
  [webkit, 390, 844],
  [chromium, 812, 375],
]) {
  test(
    engine.name() +
      " " +
      w +
      "×" +
      h +
      " 舰队星图汇总全部主机，点主机和项目看详情并能返回",
    async (step) => {
      const { page, main, touch, hit, verify } = await screen(
        step,
        engine,
        w,
        h,
      );
      const band = main.getByRole("group", { name: "全部主机读数" });
      for (const label of ["航行中 22", "待应答 9", "已靠港 18", "全舰队 49"])
        await band.getByLabel(new RegExp("^" + label + " · ")).waitFor();
      const card = main.getByRole("region", { name: "舰队星图" });
      const sky = card.getByRole("group", { name: "舰队星图画面" });
      await sky.waitFor();
      const nodes = await sky
        .getByRole("button")
        .evaluateAll((list) =>
          list.map((node) => node.getAttribute("aria-label").split(" · ")[0]),
        );
      assert.deepEqual(nodes, [
        "项目 Aurora",
        "项目 Nebula",
        "项目 设计系统",
        "项目 数据平台",
        "项目 星桥",
        "项目 Atlas",
        "主机 测试机",
        "主机 构建机",
        "主机 归档机",
        "主机 设计工作站",
        "主机 Mac mini",
        "主机 Mac mini",
      ]);
      // The list beside the map covers every host, offline ones included.
      await card.getByText(/^全部主机 · 4\/6 在线$/).waitFor();
      for (const name of [
        /^查看主机 测试机 · 连接中$/,
        /^查看主机 归档机 · 离线$/,
        /^查看主机 构建机 · 在线 · 航行中 7 · 异常 2$/,
        /^查看主机 Mac mini · office · 在线 · 航行中 0 · 异常 0$/,
      ])
        await card.getByLabel(name).waitFor();
      await hit(button(sky, /^主机 构建机 · 在线 · 18 个会话/));
      await card.getByText("项目", { exact: true }).waitFor();
      await card.getByText("套餐燃料").waitFor();
      await hit(button(card, "在燃料舱查看 Codex Pro"));
      const fuel = main.getByRole("region", { name: "燃料舱" });
      await fuel.getByText("Pro", { exact: true }).waitFor();
      assert.equal(
        await button(fuel, "提醒优先").getAttribute("aria-pressed"),
        "true",
      );
      await hit(button(card, /^查看项目 Aurora · 这台主机上 \d+ 个会话/));
      await card.getByText("主机", { exact: true }).waitFor();
      await card.getByText("分布在 3 台主机", { exact: false }).waitFor();
      await hit(button(card, "查看 Aurora 的会话"));
      const sessions = card.getByRole("region", { name: "Aurora 的会话" });
      await hit(button(sessions, "待应答"));
      assert.equal(
        await sessions.getByRole("button", { name: /^打开会话 / }).count(),
        3,
      );
      await hit(button(card, "收起 Aurora 的会话"));
      await sessions.waitFor({ state: "detached" });
      await hit(button(card, "返回全舰队"));
      await card.getByText(/^全部主机 · 4\/6 在线$/).waitFor();
      // Pressing the same body twice lets it go again.
      const nebula = button(sky, /^项目 Nebula/);
      await hit(nebula);
      await card.getByText("主机", { exact: true }).waitFor();
      await hit(nebula);
      await card.getByText(/^全部主机 · 4\/6 在线$/).waitFor();
      if (!touch) {
        await button(sky, /^主机 设计工作站/).focus();
        await page.keyboard.press("Enter");
        await card.getByText("项目", { exact: true }).waitFor();
        await page.keyboard.press("Space");
        await card.getByText(/^全部主机 · 4\/6 在线$/).waitFor();
      }
      // The map never pushes the page sideways.
      const box = await sky.boundingBox();
      const frame = await card.boundingBox();
      assert.ok(box.x >= frame.x && box.x + box.width <= frame.x + frame.width);
      assert.ok(
        await card.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      );
      await verify();
    },
  );
}

test("侧栏只看一台主机时，塔台的读数和星图仍汇总全部主机", async (step) => {
  const { page, main, verify } = await screen(step, chromium, 1440, 980);
  const sidebar = page.locator("aside");
  const band = main.getByRole("group", { name: "全部主机读数" });
  const sky = main.getByRole("group", { name: "舰队星图画面" });
  await sky.waitFor();
  await button(sidebar, /^切换和管理主机/).click();
  await page.getByRole("checkbox", { name: /^构建机 · / }).click();
  await button(sidebar, "关闭主机管理").click();
  await sidebar.getByRole("tab", { name: "全舰队 18" }).waitFor();
  await band.getByLabel(/^全舰队 49 · /).waitFor();
  await band.getByLabel(/^待应答 9 · /).waitFor();
  await button(sky, /^主机 Mac mini · mini · 在线 · 21 个会话/).waitFor();
  // A host that drops out leaves the totals and turns grey on the map.
  await button(page, "构建机离线").click();
  await band.getByLabel(/^全舰队 31 · /).waitFor();
  await button(sky, /^主机 构建机 · 离线$/).waitFor();
  await main
    .getByRole("region", { name: "舰队星图" })
    .getByText(/^全部主机 · 3\/6 在线$/)
    .waitFor();
  await button(page, "构建机上线").click();
  await band.getByLabel(/^全舰队 49 · /).waitFor();
  await verify();
});

test("星图的扫描、绕行和提醒光圈会动，系统减少动态效果时保持静止", async (step) => {
  const browser = await chromium.launch();
  step.after(() => browser.close());
  for (const reducedMotion of ["no-preference", "reduce"]) {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 980 },
      reducedMotion,
    });
    await page.goto(preview);
    const sky = page
      .locator("main")
      .getByRole("group", { name: "舰队星图画面" });
    await sky.waitFor();
    const before = await skyFrame(sky);
    await page.waitForTimeout(600);
    assert.equal(
      (await skyFrame(sky)) !== before,
      reducedMotion === "no-preference",
      reducedMotion,
    );
    await page.close();
  }
});

for (const [engine, width, height] of [
  [chromium, 1440, 980],
  [webkit, 320, 640],
  [chromium, 812, 375],
]) {
  test(`${engine.name()} ${width}×${height} 项目会话可分批展开和筛选，跳转保留原主机，离线后会话同步移除`, async (step) => {
    const { page, main, touch, hit, shown, verify } = await screen(
      step,
      engine,
      width,
      height,
    );
    const projects = main.getByRole("region", { name: "项目动向" });
    const row = button(projects, /^Aurora · /);
    const sessions = projects.getByRole("region", { name: "Aurora 的会话" });
    const list = sessions.getByRole("button", { name: /^打开会话 / });
    await row.waitFor();
    assert.equal(await row.getAttribute("aria-expanded"), "false");
    assert.equal(await sessions.count(), 0);
    if (touch) await hit(row);
    else await row.press("Enter");
    await sessions.waitFor();
    assert.equal(await row.getAttribute("aria-expanded"), "true");
    assert.equal(await list.count(), 6);
    await hit(button(sessions, "更多会话 · 还有 6 个"));
    assert.equal(await list.count(), 12);
    for (const [stage, count] of [
      ["航行中", 6],
      ["已靠港", 3],
      ["全部", 6],
      ["待应答", 3],
    ]) {
      const control = button(sessions, stage);
      if (touch) await hit(control);
      else await control.press("Space");
      assert.equal(await control.getAttribute("aria-pressed"), "true");
      assert.equal(await list.count(), count);
    }
    assert.ok(
      await projects.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    // This ID is present on three hosts. A name or session ID alone cannot disambiguate it.
    const target = button(
      sessions,
      "打开会话 交互细节 · 异常 · 构建机 · 服务 · Aurora · Codex",
    );
    if (touch) await hit(target);
    else await target.press("Enter");
    const opened = JSON.parse(
      (await page.locator("#target").innerText()).replace(/^模拟跳转\s*/, ""),
    );
    assert.deepEqual(opened, { agentId: "session2-0", serverId: "linux" });
    await hit(button(page, /^模拟跳转/));
    // A quota jump must track this expanded section's actual height.
    await hit(button(main, /^看燃料舱 · Claude Max 20x/));
    await shown(main.getByText("燃料舱", { exact: true }));
    await button(page, "构建机离线").click();
    await target.waitFor({ state: "detached" });
    await main.getByLabel(/^全舰队 31 · /).waitFor();
    assert.equal(await list.count(), 2);
    await button(page, "构建机上线").click();
    await target.waitFor();
    assert.equal(await list.count(), 3);
    if (touch) await hit(row);
    else await row.press("Space");
    await sessions.waitFor({ state: "detached" });
    assert.equal(await row.getAttribute("aria-expanded"), "false");
    await verify();
  });
}

for (const [engine, width, height] of [
  [chromium, 1440, 980],
  [webkit, 320, 640],
]) {
  test(`${engine.name()} ${width} 仅配置一台主机时星图默认收起，可展开、返回和再次收起`, async (step) => {
    const { main, hit, verify } = await screen(
      step,
      engine,
      width,
      height,
      "?fleet=single",
    );
    await main.getByText("1/1 台在线", { exact: true }).waitFor();
    const card = main.getByRole("region", { name: "舰队星图" });
    const sky = card.getByRole("group", { name: "舰队星图画面" });
    const expand = button(card, "展开舰队星图");
    await expand.waitFor();
    assert.equal(await sky.count(), 0);
    await hit(expand);
    await sky.waitFor();
    await hit(button(card, /^查看主机 Mac mini · 在线/));
    await hit(button(card, "返回全舰队"));
    await card.getByText("全部主机 · 1/1 在线").waitFor();
    await hit(button(card, "收起舰队星图"));
    await sky.waitFor({ state: "detached" });
    await expand.waitFor();
    await verify();
  });
}

test("手机只剩动态时可展开主机消息，空筛选可切回，隐藏项目不进入会话列表", async (step) => {
  const { page, main, hit, kinds, verify } = await screen(
    step,
    webkit,
    375,
    780,
    "?fleet=small&quota=0",
  );
  await main.getByText("1 项预警", { exact: true }).waitFor();
  // The sample's only unanswered question belongs to the hidden project.
  await page.evaluate(() => {
    localStorage.setItem(
      "calvin-demo",
      JSON.stringify({
        projectVisibility: { [JSON.stringify(["个人笔记"])]: false },
      }),
    );
  });
  await page.reload();
  const leads = main.getByRole("region", { name: "先机" });
  await leads.getByText("一切正常").waitFor();
  const projects = main.getByRole("region", { name: "项目动向" });
  assert.equal(await button(projects, /^个人笔记 · /).count(), 0);
  await button(page, "构建机离线").click();
  await main.getByText("航行正常", { exact: true }).waitFor();
  const more = button(leads, "查看 1 条动态");
  await more.waitFor();
  assert.deepEqual(await kinds(), []);
  await hit(more);
  assert.deepEqual(await kinds(), ["主机"]);
  await leads.getByText("构建机离线").waitFor();
  await hit(button(leads, "收起"));
  const row = button(projects, /^nova-companion · /);
  await hit(row);
  const sessions = projects.getByRole("region", {
    name: "nova-companion 的会话",
  });
  await hit(button(sessions, "待应答"));
  await sessions.getByText("暂无待应答会话").waitFor();
  await hit(button(sessions, "全部"));
  assert.equal(
    await sessions.getByRole("button", { name: /^打开会话 / }).count(),
    3,
  );
  await hit(row);
  await sessions.waitFor({ state: "detached" });
  await verify();
});
