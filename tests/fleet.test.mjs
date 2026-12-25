import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents: [
      "model",
      "hosts",
      "sidebar",
      "project-order",
      "creation",
      "zones",
      "places",
      "contrast",
    ]
      .map((name) => 'export * from "./client/' + name + '";')
      .join("\n"),
    resolveDir: process.cwd(),
  },
  write: false,
  bundle: true,
  platform: "node",
  format: "esm",
});
const {
  build: tree,
  schema,
  hostDirectory,
  hostCounts,
  fleetView,
  setHostProfile,
  sidebarRows,
  hostSidebarRows,
  dragGroups,
  selectedWorkspaceKey,
  tasks,
  placeZones,
  filterZones,
  placeName,
  defaultPlace,
  resolveWorkspace,
  projectLocations,
  selectableModels,
  createSession,
  workspacePath,
  createdAgent,
  createWorkspace,
  createdWorkspace,
  branchFromTitle,
  branchProblem,
  workspaceProblem,
  loadModels,
  createScratchSession,
  createScratchWorkspace,
  projectless,
  scratchHosts,
  insertionSlot,
  groupEnd,
  lineId,
  reorderHost,
  reorderProject,
  reorderRows,
  guessIcon,
  fleetTones,
  toneNames,
  zonePaint,
  orbitPalette,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

const config = schema.parse({});
const machines = ["dev-123456", "lab-123456", "other"].map(
  (serverId, index) => ({
    serverId,
    label: "Mini",
    status: index === 2 ? "offline" : "online",
  }),
);
const [dev, lab, offline] = machines.map((host) => host.serverId);
const hosts = hostDirectory(machines);
const ref = (hostId, id) => ({ hostId, id, key: JSON.stringify([hostId, id]) });
const workspace = (hostId, id, project = "Alpha") => ({
  ref: ref(hostId, id),
  project: ref(hostId, project),
  projectDisplayName: project,
  projectRootPath: "/same",
  name: "同名工作区",
  directory: "/same",
  branch: "main",
  labels: [],
  background: false,
});
const ws = [
  workspace(dev, "a"),
  workspace(lab, "a"),
  workspace(dev, "b"),
  workspace(offline, "a"),
  workspace(lab, "c", "Beta"),
];
const agents = ws.map((item) => ({
  ref: ref(item.ref.hostId, item.ref.id + "-agent"),
  workspace: item.ref,
  title: "同一标题",
  status: "idle",
  cwd: item.directory,
}));
const keys = (node) => node.children.map((project) => project.key);

test("旧偏好默认显示全部主机，名称与后六位相同仍能区分，重复快照不重复计数", () => {
  const old = schema.parse({ projectCreators: { demo: "Ada" } });
  assert.deepEqual(old.hostScopes, []);
  assert.equal(old.workspaceView, "auto");
  const directory = hostDirectory([...machines, machines[0]], old.hostProfiles);
  assert.equal(directory.length, 3);
  assert.equal(new Set(directory.map((host) => host.label)).size, 3);
  const assigned = setHostProfile(old, lab, {
    alias: "  构建机  ",
    note: " 上海 ",
    pinned: true,
  });
  const renamed = hostDirectory(
    machines.map((host) => ({ ...host, label: "Mac" })),
    assigned.hostProfiles,
  );
  assert.equal(renamed[0].original, "Mac");
  assert.equal(renamed[0].label, "构建机");
  assert.equal(renamed[0].serverId, lab);
  assert.equal(renamed[0].note, "上海");
  assert.equal(assigned.projectCreators.demo, "Ada");
  assert.deepEqual(
    setHostProfile(assigned, lab, { alias: "", note: "", pinned: false }),
    old,
  );
});

test("主机颜色按 Paseo 的顺序分配，自选优先且不重复，机型由名称推断", () => {
  const tones = (profiles) =>
    hostDirectory(machines, profiles).map(({ serverId, tone }) => [
      serverId,
      tone,
    ]);
  const base = Object.fromEntries(tones());
  assert.equal(base[dev], "violet");
  assert.equal(base[lab], "plum");
  // Another machine leaves the earlier ones as they were.
  const grown = hostDirectory([...machines, { ...machines[0], serverId: "z" }]);
  for (const { serverId, tone } of grown)
    if (serverId !== "z") assert.equal(tone, base[serverId]);
  const picked = setHostProfile(config, lab, {
    alias: "",
    note: "",
    pinned: false,
    color: "violet",
    glyph: "server",
  });
  const next = Object.fromEntries(tones(picked.hostProfiles));
  assert.equal(next[lab], "violet");
  assert.equal(new Set(Object.values(next)).size, 3);
  assert.equal(
    hostDirectory(machines, picked.hostProfiles).find(
      (host) => host.serverId === lab,
    ).icon,
    "server",
  );
  // A colour this version does not know falls back to the assigned one.
  const saved = JSON.parse(JSON.stringify(picked));
  saved.hostProfiles[lab].color = "neon";
  assert.equal(schema.parse(saved).hostProfiles[lab].color, undefined);
  assert.deepEqual(schema.parse(JSON.parse(JSON.stringify(picked))), picked);
  for (const [name, icon] of [
    ["工作 MacBook Pro", "laptop"],
    ["Mac Mini", "box"],
    ["构建机", "server"],
    ["测试机", "host"],
  ])
    assert.equal(guessIcon(name), icon);
});

test("全舰队默认同一个主题色，改成每台一色才各自上色，自选色一直留着", () => {
  // Saved settings that never mentioned the fleet colour take the default.
  assert.equal(config.fleetTone, "violet");
  assert.deepEqual(fleetTones, ["mixed", ...toneNames]);
  const tones = (profiles, fleet) =>
    hostDirectory(machines, profiles, [], fleet).map(({ tone }) => tone);
  assert.deepEqual(tones({}, config.fleetTone), ["violet", "violet", "violet"]);
  const picked = setHostProfile(config, lab, {
    alias: "",
    note: "",
    pinned: false,
    color: "cocoa",
  });
  // One colour for the fleet covers a chosen one without forgetting it.
  assert.deepEqual(tones(picked.hostProfiles, "olive"), [
    "olive",
    "olive",
    "olive",
  ]);
  assert.equal(picked.hostProfiles[lab].color, "cocoa");
  const mixed = { ...picked, fleetTone: "mixed" };
  assert.equal(
    hostDirectory(machines, mixed.hostProfiles, [], mixed.fleetTone).find(
      (host) => host.serverId === lab,
    ).tone,
    "cocoa",
  );
  assert.deepEqual(schema.parse(JSON.parse(JSON.stringify(mixed))), mixed);
  // A colour this version does not know falls back to the default.
  assert.equal(schema.parse({ fleetTone: "neon" }).fleetTone, "violet");
});

test("主机名牌的文字在深浅两套配色下都不低于 4.5:1", () => {
  const luminance = (rgb) => {
    const [r, g, b] = rgb.map((v) =>
      v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
    );
    return r * 0.2126 + g * 0.7152 + b * 0.0722;
  };
  const ratio = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const parse = (value) =>
    [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16) / 255);
  for (const tone of toneNames)
    for (const dark of [false, true]) {
      const paint = zonePaint(tone, dark);
      const { foregroundMuted } = orbitPalette(
        { foreground: "#000000", background: "#ffffff" },
        dark ? "dark" : "light",
      );
      for (const [name, value] of [
        ["机型图标", ratio([1, 1, 1], parse(paint.solid))],
        ["名牌", ratio(parse(paint.ink), parse(paint.plate))],
        ["其他主机的图标", ratio(parse(paint.ink), parse(paint.chip))],
        ["连接状态", ratio(parse(foregroundMuted), parse(paint.plate))],
        ["空闲项目", ratio(parse(foregroundMuted), parse(paint.room))],
      ])
        assert.ok(value >= 4.5, [tone, dark, name, value].join(" "));
    }
});

test("主机切换同步收窄项目、会话与工作区，离线或被移除时不暗中切换", () => {
  const view = fleetView(hosts, ws, agents, config);
  assert.equal(view.root.total, 4);
  assert.equal(view.online, 2);
  assert.deepEqual(hostCounts(view.all, config).get(dev), {
    projects: 1,
    sessions: 2,
    need: 0,
    running: 0,
  });
  // The radar's host strip also says how many sessions are at work.
  const busy = agents.map((agent) => ({ ...agent, status: "running" }));
  assert.equal(
    hostCounts(fleetView(hosts, ws, busy, config).all, config).get(dev).running,
    2,
  );
  const chosen = { ...config, hostScopes: [lab] };
  const single = fleetView(hosts, ws, agents, chosen);
  assert.deepEqual(
    tasks(single.root).map((item) => item.a.ref.hostId),
    [lab, lab],
  );
  assert.equal(single.all.total, 4);
  assert.equal(single.scopeName, hosts.find((h) => h.serverId === lab).label);
  for (const hostScope of [offline, "not-configured"]) {
    const data = fleetView(hosts, ws, agents, {
      ...chosen,
      hostScopes: [hostScope],
    });
    assert.equal(data.root.total, 0);
    assert.equal(data.scoped.children.length, 0);
    assert.notEqual(data.scopeName, "全部主机");
  }
  const visible = {
    ...chosen,
    projectVisibility: { [single.root.children[0].key]: false },
  };
  assert.equal(fleetView(hosts, ws, agents, visible).root.total, 1);
  assert.equal(hostCounts(view.all, visible).get(dev), undefined);
  const empty = { ...config, hideEmptyProjects: true };
  const onlyLab = fleetView(hosts, ws, [agents[1]], empty);
  assert.equal(hostCounts(onlyLab.all, empty).get(dev), undefined);
});

test("多选主机合并所选主机的项目与会话，计数与名称随选择变化", () => {
  const view = fleetView(hosts, ws, agents, config);
  const both = fleetView(hosts, ws, agents, {
    ...config,
    hostScopes: [lab, dev],
  });
  // Both hosts in view hold every live session, split per project by host.
  assert.equal(both.root.total, view.root.total);
  assert.deepEqual(
    both.root.children.map((project) => [
      project.name,
      project.children.map((machine) => machine.h.serverId),
    ]),
    view.root.children.map((project) => [
      project.name,
      project.children.map((machine) => machine.h.serverId),
    ]),
  );
  // The header leads with the first host in the picker's order.
  assert.deepEqual(
    both.selection.map((host) => host.serverId),
    hosts
      .filter((host) => host.serverId !== offline)
      .map((host) => host.serverId),
  );
  assert.equal(both.scopeName, both.selection[0].label + " +1");
  // An offline or removed host adds nothing, and is counted only if known.
  const withOffline = fleetView(hosts, ws, agents, {
    ...config,
    hostScopes: [lab, offline, "gone"],
  });
  assert.equal(
    withOffline.root.total,
    fleetView(hosts, ws, agents, { ...config, hostScopes: [lab] }).root.total,
  );
  assert.equal(withOffline.selection.length, 2);
  assert.match(withOffline.scopeName, / \+1$/);
  assert.equal(
    fleetView(hosts, ws, agents, { ...config, hostScopes: ["gone"] }).scopeName,
    "主机已移除",
  );
});

test("同目录和同名集合保留独立工作区，每个会话只出现一次，折叠后当前标记逐级上移", () => {
  const grouped = {
    ...config,
    collections: Object.fromEntries(ws.map((item) => [item.ref.key, "合集"])),
  };
  const root = tree(hosts, ws, agents, grouped);
  const selected = { agentKey: agents[2].ref.key, workspaceKey: ws[1].ref.key };
  const lines = sidebarRows(root, grouped, selected, { narrowed: true });
  const headers = lines.filter((line) => line.n.level === "folder");
  assert.equal(headers.length, 3);
  assert.equal(new Set(headers.map((item) => item.n.key)).size, 3);
  assert.equal(
    new Set(
      headers
        .filter((item) => item.n.w.ref.hostId === dev)
        .map((item) => item.n.name),
    ).size,
    2,
  );
  assert.equal(lines.filter((line) => line.n.a).length, 4);
  assert.equal(
    lines.find((line) => line.current).n.a.ref.key,
    agents[2].ref.key,
  );
  const project = root.children[0];
  const workspaceKey = selectedWorkspaceKey(project, selected);
  assert.equal(workspaceKey, "w:" + ws[2].ref.key);
  const marked = (fold) => sidebarRows(root, { ...grouped, fold }, selected);
  const [head, group] = marked({});
  assert.equal(head.current, false);
  assert.equal(group.berths.active, workspaceKey);
  assert.equal(group.n.children.length, 3);
  assert.equal(marked({ [project.key]: true })[0].current, true);
  const single = fleetView(hosts, ws, agents, {
    ...grouped,
    hostScopes: [lab],
  });
  assert.equal(
    sidebarRows(single.root, grouped, { agentKey: agents[1].ref.key }).some(
      (line) => line.n.level === "folder",
    ),
    false,
  );
});

test("按主机分组：主机领头，同名项目在各主机下只含本机会话，折叠和拖放互不串门", () => {
  const open = config;
  const root = tree(hosts, ws, agents, open);
  const order = hosts.map((host) => host.serverId);
  const opened = new Set(root.children.map((project) => project.key));
  const lines = hostSidebarRows(root, open, {}, hosts, {
    opened,
    narrowed: true,
  });
  const plain = hostSidebarRows(root, open, {}, hosts, { opened });
  assert.equal(
    plain.some((line) => line.n.a),
    false,
  );
  const heads = plain.filter((line) => line.n.level === "host");
  // An offline host carries nothing, so only its plate is left, at the end.
  assert.deepEqual(
    heads.map((line) => line.section),
    [...order.filter((id) => id !== offline), offline],
  );
  assert.equal(heads.at(-1).folded, true);
  // A tab holds results only, so it leaves the empty plates out.
  assert.equal(
    hostSidebarRows(root, open, {}, hosts, { narrowed: true }).filter(
      (line) => line.n.level === "host",
    ).length,
    2,
  );
  // Each zone closes with exactly one row.
  assert.deepEqual(
    plain.filter((line) => line.tail).map((line) => line.section),
    heads.map((line) => line.section),
  );
  for (const line of lines)
    if (line.n.a) assert.equal(line.n.a.ref.hostId, line.section);
  assert.equal(lines.filter((line) => line.n.a).length, 4);
  const ids = lines.map((line) => line.section + "|" + line.n.key);
  assert.equal(new Set(ids).size, ids.length);
  // The same project key appears under both hosts, so folds and creators
  // still follow the project.
  const alpha = root.children.find((project) => project.name === "Alpha");
  assert.deepEqual(
    lines
      .filter((line) => line.n.key === alpha.key)
      .map((line) => [line.section, line.n.total]),
    [
      [dev, 2],
      [lab, 1],
    ].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])),
  );
  const groups = dragGroups(lines);
  for (const line of lines.filter((line) => line.n.a))
    assert.ok(
      groups
        .get(lineId(line))
        ?.keys.every((key) => JSON.parse(key.slice(2))[0] === line.section) ??
        true,
    );
  const folded = hostSidebarRows(
    root,
    { ...open, fold: { ["host:" + dev]: true } },
    {},
    hosts,
    { opened },
  );
  assert.deepEqual(
    folded
      .filter((line) => line.section === dev)
      .map(({ n, marks }) => [n.key, marks, n.children.length]),
    [
      ["host:" + dev, undefined, 1],
      ["dock:" + dev, "dock", 1],
    ],
  );
  assert.equal(
    folded.filter((line) => line.section === lab).length,
    plain.filter((line) => line.section === lab).length,
  );
});

test("全部空工作区仍能分层，每个入口独立，平铺视图可恢复", () => {
  const root = tree(hosts, ws, [], config);
  const selected = { workspaceKey: ws[0].ref.key };
  const rows = sidebarRows(root, config, selected);
  const { n, berths } = rows.find((line) => line.berths);
  assert.equal(n.children.length, 3);
  assert.equal(berths.active, "w:" + ws[0].ref.key);
  assert.equal(
    sidebarRows(root, { ...config, workspaceView: "flat" }, selected).length,
    2,
  );
});

test("跨多个项目上下拖放，首次排序保留不可见和离线项目的槽位，回放与取消无副作用", () => {
  const all = tree(
    hosts,
    ["A", "B", "C", "D", "E"].map((name, i) => workspace(dev, String(i), name)),
    [],
    config,
  );
  const [a, b, c, d, e] = keys(all);
  const visible = {
    ...all,
    children: all.children.filter((item) => item.key !== b && item.key !== d),
  };
  const saved = reorderProject(config, all, keys(visible), a, 3);
  assert.deepEqual(saved.manual.root, [c, b, e, d, a]);
  assert.equal(saved.sort.product, "自定义");
  assert.equal(saved.sort.agent, config.sort.agent);
  assert.equal(config.manual.root, undefined);
  const ordered = { ...saved, manual: { root: [c, b, "离线", e, d, a] } };
  const sorted = {
    ...all,
    children: [2, 1, 4, 3, 0].map((i) => all.children[i]),
  };
  const scoped = {
    ...visible,
    children: [2, 4, 0].map((i) => all.children[i]),
  };
  assert.deepEqual(
    reorderProject(ordered, sorted, keys(scoped), a, 0).manual.root,
    [a, b, "离线", c, d, e],
  );
  assert.equal(reorderProject(ordered, sorted, keys(scoped), a, 3), ordered);
  assert.equal(reorderProject(ordered, sorted, keys(scoped), d, 2), ordered);
  assert.equal(reorderProject(ordered, sorted, keys(scoped), e, 1), ordered);
  assert.equal(
    insertionSlot(
      [
        { index: 3, center: 500 },
        { index: 0, center: 20 },
      ],
      150,
    ),
    3,
  );
  assert.equal(insertionSlot([{ index: 0, center: 20 }], 500), 1);
  assert.equal(insertionSlot([], 100), undefined);
});

test("按主机分组时项目只在本机内排序，各台主机互不影响，离线与重新切换后仍保留", () => {
  const names = ["A", "B", "C"];
  const spaces = [dev, lab].flatMap((host) =>
    names.map((name, i) => workspace(host, String(i), name)),
  );
  const people = spaces.map((space, i) => ({
    ...agents[0],
    ref: ref(space.ref.hostId, "s" + i),
    workspace: space.ref,
  }));
  const view = (config, machines = hosts) => {
    const root = tree(machines, spaces, people, config);
    const lines = hostSidebarRows(root, config, {}, machines);
    const order = (host) =>
      lines
        .filter((l) => l.section === host && l.n.level === "product")
        .map((l) => l.n.name)
        .join("");
    return { root, lines, order };
  };
  const drag = (config, host, name, slot) => {
    const { root, lines } = view(config);
    const line = lines.find((l) => l.section === host && l.n.name === name);
    const { keys, section, ids, level } = dragGroups(lines).get(lineId(line));
    assert.equal(level, "product");
    assert.ok(ids.every((id) => id.startsWith(host + "|")));
    return reorderProject(config, root, keys, line.n.key, slot, section);
  };
  const first = drag(config, dev, "C", 0);
  assert.equal(view(first).order(dev), "CAB");
  assert.equal(view(first).order(lab), "ABC");
  const second = drag(first, lab, "A", 3);
  assert.equal(view(second).order(dev), "CAB");
  assert.equal(view(second).order(lab), "BCA");
  // The list across hosts keeps an order of its own.
  assert.deepEqual(
    view(second).root.children.map(({ name }) => name),
    names,
  );
  assert.equal(drag(second, lab, "A", 3), second);
  // Going back to names and dragging again starts from what is on screen.
  const named = { ...second, sort: { ...second.sort, product: "名称倒序" } };
  assert.equal(view(named).order(dev), "CBA");
  const third = drag(named, dev, "A", 0);
  assert.equal(view(third).order(dev), "ACB");
  assert.equal(view(third).order(lab), "CBA");
});

test("同一项目的工作区按钮可以拖动，拖项目时插入线落在它的按钮组之后", () => {
  const spaces = ["一", "二", "三"].map((title, i) => ({
    ...workspace(dev, String(i), "A"),
    title,
  }));
  spaces.push(workspace(dev, "b", "B"), workspace(dev, "b2", "B"));
  const people = spaces.map((space, i) => ({
    ...agents[0],
    ref: ref(dev, "s" + i),
    workspace: space.ref,
  }));
  const rows = (config) =>
    hostSidebarRows(tree(hosts, spaces, people, config), config, {}, hosts);
  const lines = rows(config);
  const berths = lines.filter((line) => line.berths);
  assert.equal(berths.length, 2);
  const [first] = berths;
  const groups = dragGroups(lines);
  const group = groups.get(first.section + "|" + first.n.children[0].key);
  assert.equal(group.level, "folder");
  assert.equal(group.flow, true);
  assert.equal(group.keys.length, 3);
  const heads = lines.filter((line) => line.n.level === "product");
  assert.equal(
    groupEnd(lines, groups.get(lineId(heads[0]))),
    lineId(berths[1]),
  );
  const next = reorderRows(
    config,
    "folder",
    group.store,
    group.keys,
    group.keys[0],
    3,
  );
  assert.equal(next.sort.folder, "自定义");
  assert.deepEqual(
    rows(next)
      .find((line) => line.berths)
      .n.children.map((n) => n.key),
    [group.keys[1], group.keys[2], group.keys[0]],
  );
});

test("按钮换行排列时按所在行和左右位置决定插入点", () => {
  // Two buttons on the first line, one on the second.
  const flow = [
    { index: 0, center: 20, half: 14, middle: 40 },
    { index: 1, center: 20, half: 14, middle: 120 },
    { index: 2, center: 54, half: 14, middle: 60 },
  ];
  const at = (x, y) => insertionSlot(flow, y, x);
  assert.equal(at(10, 20), 0);
  assert.equal(at(80, 20), 1);
  assert.equal(at(200, 20), 2);
  assert.equal(at(20, 54), 2);
  assert.equal(at(100, 54), 3);
  assert.equal(at(100, 90), 3);
  assert.equal(at(300, 0), 0);
});

test("主机可以手动排序，拖过置顶分界时同步置顶状态，新主机排在后面", () => {
  const list = (config, input = machines) =>
    hostDirectory(input, config.hostProfiles, config.manual.hosts);
  const ids = (config, input) => list(config, input).map((m) => m.serverId);
  const [a, b, c] = ids(config);
  const next = reorderHost(config, list(config), a, 3);
  assert.deepEqual(ids(next), [b, c, a]);
  assert.deepEqual(next.hostProfiles, config.hostProfiles);
  assert.equal(reorderHost(next, list(next), a, 3), next);
  // A host that is gone for now returns to its place.
  assert.deepEqual(
    ids(
      reorderHost(
        next,
        list(
          next,
          machines.filter((m) => m.serverId !== c),
        ),
        a,
        0,
      ),
    ),
    [a, c, b],
  );
  assert.equal(
    ids(next, [
      { ...machines[0], serverId: "new", label: "0" },
      ...machines,
    ])[3],
    "new",
  );
  const pinned = setHostProfile(next, c, { alias: "", note: "", pinned: true });
  assert.deepEqual(ids(pinned), [c, b, a]);
  const above = reorderHost(pinned, list(pinned), a, 0);
  assert.deepEqual(ids(above), [a, c, b]);
  assert.equal(above.hostProfiles[a].pinned, true);
  const below = reorderHost(above, list(above), a, 3);
  assert.deepEqual(ids(below), [c, b, a]);
  assert.equal(below.hostProfiles[a], undefined);
});

test("拖动只按已测量的同组行定位，乱序、跳行和中心线边界保持原有顺序", () => {
  const rows = new Map([
    [9999, { index: 9999, center: 200 }],
    [5000, { index: 5000, center: 100 }],
    [5001, { index: 5001, center: 150 }],
  ]);
  for (const [y, slot] of [
    [0, 5000],
    [100, 5001],
    [149, 5001],
    [150, 9999],
    [200, 10000],
  ])
    assert.equal(insertionSlot(rows.values(), y), slot);
});

test("工作区、主机和项目 ID 联合定位，阻止同名目标、目录漂移和离线重定向", () => {
  const locations = projectLocations(ws.slice(0, 3));
  assert.deepEqual(
    locations.map((item) => item.ref.hostId),
    [dev, lab],
  );
  assert.equal(
    projectLocations([{ ...ws[0], project: ws[1].project }]).length,
    0,
  );
  assert.equal(resolveWorkspace(ws[0], hosts, ws, [dev]), ws[0]);
  assert.equal(resolveWorkspace(ws[0], hosts, ws, [lab]), undefined);
  assert.equal(resolveWorkspace(ws[0], hosts, ws, [lab, dev]), ws[0]);
  assert.equal(resolveWorkspace(ws[1], hosts, ws, [dev, offline]), undefined);
  assert.equal(resolveWorkspace(ws[3], hosts, ws, []), undefined);
  assert.equal(resolveWorkspace(ws[0], hosts, ws.slice(1), []), undefined);
  assert.equal(
    resolveWorkspace({ ...ws[0], directory: "/old" }, hosts, ws, []),
    undefined,
  );
  assert.equal(createdAgent(agents, ws[1], agents[0].ref.id), agents[1]);
  assert.equal(createdAgent(agents, ws[2], agents[0].ref.id), undefined);
});

const provider = {
  provider: "test",
  status: "ready",
  modes: [{ id: "full-access", label: "Full Access" }],
  models: [
    {
      id: "vendor/model",
      label: "标准",
      thinkingOptions: [{ id: "high", label: "高" }],
    },
    { id: "hidden", isSelectable: false },
  ],
};
const draft = {
  provider: "test",
  model: "vendor/model",
  thinking: "high",
  title: " 示例 ",
  prompt: "  ",
};

test("模型来自所选主机，跳过禁用、不可选择或未就绪的条目", async () => {
  const catalog = await loadModels(
    ws[1].ref.hostId,
    ws[1].directory,
    (hostId) => {
      assert.equal(hostId, lab);
      return {
        providers: {
          snapshot: async ({ cwd }) => {
            assert.equal(cwd, "/same");
            return { entries: [{ status: "loading" }] };
          },
          waitForReady: async () => ({
            entries: [
              { ...provider, enabled: false },
              provider,
              { ...provider, status: "error" },
              { ...provider, status: "unavailable" },
            ],
          }),
        },
      };
    },
  );
  assert.equal(catalog.length, 1);
  assert.deepEqual(
    catalog[0].models.map((model) => model.id),
    ["vendor/model"],
  );
});

test("复用精确工作区创建会话，空消息不发起任务，显式带消息可提交，目录变化时停止", async () => {
  const catalog = selectableModels({ entries: [provider] });
  const calls = [];
  let directory = "/same";
  const client = (hostId) => ({
    workspaces: {
      ref: (id) => ({
        async refresh() {
          return { workspaceDirectory: directory };
        },
        agents: {
          async create(request) {
            calls.push({ hostId, id, request });
            return { id: "created" };
          },
        },
      }),
    },
  });
  const id = await createSession(ws[1], catalog, draft, "request-1", client);
  assert.equal(id, "created");
  assert.deepEqual(calls[0], {
    hostId: lab,
    id: "a",
    request: {
      idempotencyKey: "request-1",
      title: "示例",
      config: { provider: "test/vendor/model", thinkingOptionId: "high" },
    },
  });
  await createSession(
    ws[2],
    catalog,
    { ...draft, modeId: "full-access", thinking: "", prompt: "  检查文档  " },
    "request-2",
    client,
  );
  assert.equal(calls[1].id, "b");
  assert.equal(calls[1].request.prompt, "检查文档");
  assert.equal(calls[1].request.config.thinkingOptionId, undefined);
  assert.equal(calls[1].request.config.modeId, "full-access");
  await assert.rejects(
    createSession(
      ws[1],
      catalog,
      { ...draft, modeId: "bypassPermissions" },
      "bad-mode",
      client,
    ),
    /权限模式已不可用/,
  );
  assert.equal(calls.length, 2);
  await assert.rejects(
    createSession(ws[1], catalog, { ...draft, thinking: "wrong" }, "x", client),
    /不可用/,
  );
  directory = "/changed";
  await assert.rejects(
    createSession(ws[1], catalog, draft, "y", client),
    /目录已变化/,
  );
  assert.equal(calls.length, 2);

  // Paseo lists a Windows checkout as "D:/…" while the host answers "d:\\…".
  // It is the same directory, and a session can be created in it.
  const windows = { ...ws[1], directory: "D:/工作区/代码仓库/app" };
  directory = "d:\\工作区\\代码仓库\\app\\";
  assert.equal(
    await createSession(windows, catalog, draft, "request-3", client),
    "created",
  );
  directory = "D:\\工作区\\代码仓库\\other";
  await assert.rejects(
    createSession(windows, catalog, draft, "z", client),
    /目录已变化/,
  );
  assert.equal(calls.length, 3);
  assert.deepEqual(
    [
      "C:\\",
      "c:/Users/dev/",
      "\\\\?\\D:\\work\\repo",
      "\\\\nas\\share\\repo\\",
      "\\\\?\\UNC\\nas\\share\\repo",
      "/home/dev/repo/",
      "/",
      "",
      null,
    ].map(workspacePath),
    [
      "C:/",
      "C:/Users/dev",
      "D:/work/repo",
      "//nas/share/repo",
      "//nas/share/repo",
      "/home/dev/repo",
      "/",
      "",
      "",
    ],
  );
});

test("单机范围复用主机分支，各种排序的项目顺序和计数与单独汇总一致", () => {
  const extra = workspace(lab, "extra", "Beta");
  const folders = [...ws, extra, workspace(lab, "empty", "空项目")];
  const list = [
    ...agents,
    {
      ...agents[0],
      ref: ref(dev, "busy"),
      status: "error",
      lastActivityAt: "2026-01-03",
    },
    {
      ...agents[1],
      ref: ref(lab, "review"),
      workspace: extra.ref,
      status: "error",
      lastActivityAt: "2026-01-02",
    },
    { ...agents[1], ref: ref(lab, "pending"), workspace: ref(lab, "missing") },
  ];
  for (const product of [
    "名称",
    "名称倒序",
    "最近活动",
    "待处理优先",
    "会话数",
    "自定义",
  ]) {
    const options = {
      ...config,
      hostScopes: [lab],
      sort: { ...config.sort, product },
      manual: { root: [JSON.stringify(["Beta"]), JSON.stringify(["Alpha"])] },
      hideEmptyProjects: true,
    };
    const view = fleetView(hosts, folders, list, options);
    const expected = tree(
      hosts.filter((h) => h.serverId === lab),
      folders,
      list,
      options,
    );
    assert.deepEqual(view.scoped, expected, product);
    assert.deepEqual(view.all, tree(hosts, folders, list, options));
    assert.equal(
      view.root.children.some((p) => p.name === "空项目"),
      false,
    );
    for (const project of view.scoped.children) {
      const original = view.all.children.find((p) => p.key === project.key);
      assert.equal(
        project.children[0],
        original.children.find((h) => h.h.serverId === lab),
      );
    }
  }
});

test("从头开始：主机划出独立目录，不带项目，旧主机给出版本要求", async () => {
  const calls = [];
  const client = (hostId) => ({
    workspaces: {
      async create(request) {
        calls.push([hostId, request]);
        return { id: "wks-1" };
      },
      ref: (id) => ({
        refresh: async () => ({ workspaceDirectory: "/managed/" + id }),
        agents: {
          async create(request) {
            calls.push([id, request]);
            return { id: "agent-1" };
          },
        },
      }),
    },
  });
  const make = (title) => createScratchWorkspace(dev, title, "k", client);
  assert.equal(await make(" 随手查 "), "wks-1");
  assert.deepEqual(calls[0], [
    dev,
    {
      idempotencyKey: "k",
      title: "随手查",
      source: { kind: "managed_directory" },
    },
  ]);
  // The first message never names the workspace, and nor does a folder ID.
  await make("");
  assert.match(calls[1][1].title, /^从头开始 \d\d-\d\d \d\d:\d\d$/);
  const catalog = [
    { id: "claude", label: "Claude", models: [{ id: "opus" }], modes: [] },
  ];
  const draft = {
    provider: "claude",
    model: "opus",
    thinking: "",
    title: "",
    prompt: "你好",
  };
  assert.equal(
    await createScratchSession(dev, "wks-1", catalog, draft, "s", client),
    "agent-1",
  );
  assert.deepEqual(calls[2], [
    "wks-1",
    {
      idempotencyKey: "s",
      config: { provider: "claude/opus" },
      prompt: "你好",
    },
  ]);
  for (const message of [
    "Update the host to use projectless workspaces.",
    "Invalid discriminator value",
  ])
    await assert.rejects(
      createScratchWorkspace(dev, "", "k", () => ({
        workspaces: {
          create: async () => {
            throw Error(message);
          },
        },
      })),
      /Paseo 0\.22/,
    );
  assert.equal(projectless([{ ...ws[0], project: null }]), true);
  assert.equal(projectless([{ ...ws[0], project: null }, ws[1]]), false);
  assert.equal(projectless([]), false);
  const online = hosts.filter((host) => host.status === "online");
  assert.deepEqual(scratchHosts(hosts, []), online);
  assert.deepEqual(
    scratchHosts(hosts, [dev]).map((host) => host.serverId),
    [dev],
  );
});

test("面板内新建工作区：名称由人填写，分支名合规，首条消息不参与命名", async () => {
  // Names suggest a branch when they carry Latin letters or digits.
  assert.equal(branchFromTitle("2.0"), "2.0");
  assert.equal(branchFromTitle("Release 点点 1.0.9"), "release-1.0.9");
  assert.equal(
    branchFromTitle("  Feature/Payments..Retry  "),
    "feature/payments.retry",
  );
  assert.equal(branchFromTitle("Café déjà vu"), "cafe-deja-vu");
  assert.equal(branchFromTitle("点点发版"), "");
  assert.equal(branchFromTitle("-.hidden/.dot."), "hidden/dot");
  for (const ok of ["release/2.0", "calvin/diandian-2", "v2.0"])
    assert.equal(branchProblem(ok), "", ok);
  for (const bad of [
    "",
    "a b",
    "a..b",
    "-x",
    "x/",
    "x.lock",
    "a//b",
    "a/.b",
    "a~1",
    "@",
  ])
    assert.notEqual(branchProblem(bad), "", bad);

  const [location] = projectLocations(ws.slice(0, 1));
  assert.equal(location.worktrees, true);
  const plain = projectLocations([{ ...ws[0], projectKind: "directory" }])[0];
  assert.equal(plain.worktrees, false);
  const draft = {
    title: "  2.0  ",
    mode: "worktree",
    branch: "release/2.0",
    base: "",
  };
  assert.equal(
    workspaceProblem(location, { ...draft, title: " " }),
    "请填写工作区名称",
  );
  assert.match(workspaceProblem(plain, draft), /不是 Git 仓库/);
  assert.equal(workspaceProblem(plain, { ...draft, mode: "directory" }), "");

  const calls = [];
  const client = (hostId) => ({
    workspaces: {
      async create(request) {
        calls.push({ hostId, request });
        return { id: "wks-new" };
      },
    },
  });
  assert.equal(
    await createWorkspace(location, draft, "key-1", client),
    "wks-new",
  );
  // The title and branch are explicit, and no first prompt is sent, so the
  // host has nothing to rename the workspace or its branch from.
  assert.deepEqual(calls[0], {
    hostId: dev,
    request: {
      idempotencyKey: "key-1",
      title: "2.0",
      source: {
        kind: "worktree",
        projectId: "Alpha",
        cwd: "/same",
        action: "branch-off",
        branchName: "release/2.0",
      },
    },
  });
  await createWorkspace(
    location,
    { ...draft, base: " develop " },
    "key-2",
    client,
  );
  assert.equal(calls[1].request.source.refName, "develop");
  await createWorkspace(
    plain,
    { ...draft, mode: "directory" },
    "key-3",
    client,
  );
  assert.deepEqual(calls[2].request.source, {
    kind: "directory",
    projectId: "Alpha",
    path: "/same",
  });
  await assert.rejects(
    createWorkspace(location, { ...draft, branch: "a b" }, "key-4", client),
    /空格/,
  );
  assert.equal(calls.length, 3);

  // The new workspace is matched on its host as well as its ID.
  assert.equal(createdWorkspace(ws, lab, "a"), ws[1]);
  assert.equal(
    createdWorkspace([{ ...ws[1], pending: true }], lab, "a"),
    undefined,
  );
  assert.equal(createdWorkspace(ws, lab, "b"), undefined);
});

test("选位置按主机和项目分组，跳过离线主机，搜索只留匹配的工作区", () => {
  const view = fleetView(hosts, ws, agents, config);
  const available = (item) => resolveWorkspace(item, hosts, ws, []);
  const zones = placeZones(hosts, [], view.root.children, available);
  const names = (list) =>
    list.map(({ machine, projects }) => [
      machine.serverId,
      projects.map(({ name, items }) => [
        name,
        items.map(({ workspace }) => workspace.ref.id),
      ]),
    ]);
  assert.deepEqual(Object.fromEntries(names(zones)), {
    [dev]: [["Alpha", ["a", "b"]]],
    [lab]: [
      ["Alpha", ["a"]],
      ["Beta", ["c"]],
    ],
  });
  // Two workspaces with one name are told apart by their short ids.
  const alpha = zones.find(({ machine }) => machine.serverId === dev);
  const ids = alpha.projects[0].items.map(({ id }) => id);
  assert.equal(new Set(ids).size, 2);
  assert.ok(ids.every(Boolean));
  assert.equal(alpha.projects[0].location.ref.hostId, dev);
  assert.deepEqual(names(filterZones(zones, " beta ")), [
    [lab, [["Beta", ["c"]]]],
  ]);
  assert.deepEqual(filterZones(zones, "没有"), []);
  assert.equal(filterZones(zones, "  "), zones);
  // Only the hosts in view are offered.
  const [only, ...rest] = placeZones(hosts, [lab], view.root.children, (item) =>
    resolveWorkspace(item, hosts, ws, [lab]),
  );
  assert.equal(only.machine.serverId, lab);
  assert.equal(rest.length, 0);
});

test("新建按钮先留在上次的工作区，再取最近用过的，都没有时在当前主机从头开始", () => {
  const timed = agents.map((item, index) => ({
    ...item,
    lastActivityAt: new Date(Date.UTC(2026, 0, 1, index)).toISOString(),
  }));
  const pick = (previous, workspaces = ws) => {
    const { root } = fleetView(hosts, workspaces, timed, config);
    return defaultPlace(previous, root.children, hosts, [], lab, (item) =>
      resolveWorkspace(item, hosts, workspaces, []),
    );
  };
  // The latest one sits on a host that is away, or is not a project's.
  assert.equal(pick().workspace.ref.key, ref(lab, "c").key);
  assert.equal(pick(ref(dev, "a").key).workspace.ref.key, ref(dev, "a").key);
  assert.equal(
    pick(ref(offline, "a").key).workspace.ref.key,
    ref(lab, "c").key,
  );
  assert.deepEqual(pick(undefined, []), { scratch: lab });
  const { root } = fleetView(hosts, ws, timed, config);
  assert.deepEqual(placeName({ workspace: ws[4] }, root.children), {
    title: "Beta",
    detail: "同名工作区",
  });
  assert.deepEqual(placeName({ scratch: lab }, root.children), {
    title: "从头开始",
    detail: "",
  });
});
