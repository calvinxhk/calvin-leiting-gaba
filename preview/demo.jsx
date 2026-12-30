import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import contribute from "../index.client";
import { alertSettings } from "../shared/attention";
import { PreviewRoot } from "./icons";
import { Timeline, timelineHost } from "./timeline";
import { sampleMedia } from "./media";
import {
  useHosts,
  flip,
  change,
  ref,
  readDock,
  getPaseoClient,
  workspaceOf,
} from "./fixture";
const colors = {
  surface0: "#0c111b",
  surface1: "#131e2c",
  surface2: "#203147",
  border: "#2c4058",
  foreground: "#ebf3ff",
  foregroundMuted: "#9db1cb",
  accent: "#899aff",
  accentForeground: "#08132b",
  statusSuccess: "#40dabb",
  statusWarning: "#ffb76c",
  statusDanger: "#ff8587",
};
const day = {
  surface0: "#f6f8fc",
  surface1: "#ffffff",
  surface2: "#e5ebf6",
  border: "#ced7e6",
  foreground: "#14273e",
  foregroundMuted: "#526580",
  accent: "#4959c5",
  accentForeground: "#ffffff",
  statusSuccess: "#008876",
  statusWarning: "#bd6100",
  statusDanger: "#c63232",
};
// The plugin's tabs, themes, header buttons, actions and keys, held the way
// Paseo holds them so the sample page can show and run each one.
const panels = {};
const themes = [];
const headerButtons = new Map();
const actions = new Map();
const keybindings = [];
const commandItems = [];
let openPanel;
// Paseo's palette keys from a contributed theme.
const themeColors = (theme, base) => ({
  ...base,
  surface0: theme.colors.background,
  surface1: theme.colors.raised,
  surface2: theme.colors.control,
  border: theme.colors.border,
  foreground: theme.colors.foreground,
  foregroundMuted: theme.colors.mutedForeground,
  accent: theme.colors.accent,
});
const showTimeline = new URLSearchParams(location.search).has("timeline");
const screens = { timeline: Timeline };
// The plugin's rows in the host's own sidebar header and footer.
const rows = { header: [], footer: [] };
// The plugin's pills above a session's composer.
const pills = [];
// `?row=0` stands for the brand row being switched off in Paseo's settings.
const brandRow = new URLSearchParams(location.search).get("row") !== "0";
let sidebar, go;
let voice;
const cleanup = contribute({
  paseo: {
    hosts: { list: async () => ({ self: { serverId: "mini" } }) },
    workspaces: getPaseoClient("mini").workspaces,
  },
  workspaceLayout: (workspaceId) => ({
    open: ({ panelId }) => openPanel(panelId, workspaceId),
  }),
  addTheme: (theme) => {
    themes.push(theme);
    return () => {};
  },
  addWorkspacePanel: (panel) => {
    panels[panel.id] = panel;
    return () => {};
  },
  addAction: (action) => {
    actions.set(action.id, action);
    return () => actions.delete(action.id);
  },
  addKeybinding: (binding) => {
    keybindings.push(binding);
    return () => {};
  },
  addCommandCenterItem: (item) => {
    commandItems.push(item);
    return () => {};
  },
  addHeaderButton: ({ id, workspaceId, button }) => {
    const key = id + ":" + workspaceId;
    headerButtons.set(key, button);
    return {
      update: (patch) =>
        headerButtons.set(key, { ...headerButtons.get(key), ...patch }),
      remove: () => headerButtons.delete(key),
    };
  },
  subscribe(_, input, receive) {
    voice = receive;
    return Object.assign(
      () => {
        voice = undefined;
      },
      { ready: Promise.resolve() },
    );
  },
  onNotificationOpen() {
    return () => {};
  },
  addFilePanel: () => () => {},
  async rpc(contract, input) {
    if (contract.name.startsWith("media."))
      return sampleMedia(contract.name, input);
    if (contract.name === "attention.remote") {
      const prefs = alertSettings.schema.parse(
        JSON.parse(localStorage.getItem("calvin-demo-attention") || "{}"),
      );
      const dock = input.cue === "docked";
      const notify = dock ? prefs.dockNotify : prefs.notify;
      const speak = dock ? prefs.dockVoice : prefs.voice;
      if (notify)
        window.dispatchEvent(
          new CustomEvent("sample-notification", { detail: input }),
        );
      voice?.({ cue: input.cue, speak, hint: dock && notify });
    }
    return {};
  },
  async playAudio({ mimeType, base64 }) {
    // Offline tests count playback requests without making noise.
    window.dispatchEvent(
      new CustomEvent("sample-audio", {
        detail: { mimeType, bytes: atob(base64).length },
      }),
    );
    if (new URLSearchParams(location.search).has("blocked"))
      throw Error("audio blocked");
    if (new URLSearchParams(location.search).has("silent")) return;
    const sound = new Audio("data:" + mimeType + ";base64," + base64);
    await sound.play();
    await new Promise((done) => {
      sound.onended = done;
      sound.onerror = done;
    });
  },
  addSidebarHeaderItem: (item) => {
    rows.header.push(item);
    return () => {};
  },
  addSidebarFooterItem: (item) => {
    rows.footer.push(item);
    return () => {};
  },
  addComposerPillItem: (item) => {
    pills.push(item);
    return () => {};
  },
  ...timelineHost,
  addSidebarView: (v) => {
    sidebar = v.Component;
    return () => {};
  },
  addScreen: (s) => {
    screens[s.id] = s.Component;
    return () => {};
  },
  openScreen: (p) => go(p.screenId, p.params),
});
function Demo() {
  const [id, set] = useState(showTimeline ? "timeline" : "space"),
    [params, setParams] = useState({}),
    [dark, theme] = useState(true),
    [orbitTheme, setOrbitTheme] = useState(false),
    [panel, showPanel] = useState(null),
    [, refresh] = useState(0),
    [active, select] = useState({
      agent: ref("agent", "mini", "session4-1"),
      workspace: ref("workspace", "mini", "folder4"),
    }),
    [opened, open] = useState(""),
    [overlay, popover] = useState(null),
    [width, resize] = useState(window.innerWidth);
  React.useEffect(() => {
    const follow = (event) => open(event.detail);
    window.addEventListener("demo-link", follow);
    return () => window.removeEventListener("demo-link", follow);
  }, []);
  React.useEffect(() => {
    const handle = () => resize(window.innerWidth);
    window.addEventListener("resize", handle);
    return () => window.removeEventListener("resize", handle);
  }, []);
  const hosts = useHosts();
  go = (key, next = {}) => {
    setParams(next);
    open("");
    showPanel(null);
    if (key === "space") select({});
    set(key);
  };
  openPanel = (panelId, workspaceId) => {
    open("");
    set("");
    showPanel({ panelId, workspaceId });
  };
  // Header buttons arrive once the host lists its workspaces.
  React.useEffect(() => {
    const timer = setTimeout(() => refresh((n) => n + 1), 50);
    return () => clearTimeout(timer);
  }, []);
  const activeWorkspace = active.workspace?.id ?? panel?.workspaceId;
  const headerButton =
    activeWorkspace && headerButtons.get("workline:" + activeWorkspace);
  // Run an action the way Paseo does for its keys, with the command context
  // of what is on screen.
  const run = (actionId) => {
    const action = actions.get(actionId);
    if (!action?.run) return;
    const base = { openScreen: (p) => go(p.screenId, p.params) };
    if (action.context === "global") return action.run(base);
    if (!activeWorkspace) return;
    action.run({
      ...base,
      workspaceLayout: {
        open: ({ panelId }) => openPanel(panelId, activeWorkspace),
      },
    });
  };
  React.useEffect(() => {
    const press = (event) => {
      for (const { action, combo } of keybindings) {
        const parts = combo.split("+");
        const key = parts.pop();
        const mod = parts.includes("Mod");
        if (
          event.key.toUpperCase() === key.toUpperCase() &&
          mod === (event.metaKey || event.ctrlKey) &&
          parts.includes("Shift") === event.shiftKey
        ) {
          event.preventDefault();
          run(action);
        }
      }
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  });
  const compact = width < 800;
  const Sidebar = sidebar,
    Screen = screens[id];
  const orbit = themes.find(
    (item) => item.appearance === (dark ? "dark" : "light"),
  );
  const hostColors =
    orbitTheme && orbit
      ? themeColors(orbit, dark ? colors : day)
      : dark
        ? colors
        : day;
  const props = {
    theme: { colors: hostColors, appearance: dark ? "dark" : "light" },
    layout: { compact, platform: "web" },
    host: { id: "mini", label: "Mac mini" },
  };
  const native = (items) => (
    <div className="native">
      {items.map((item) => (
        <item.Component
          key={item.id}
          {...props}
          currentScreen={Screen ? { screenId: id, params } : null}
          openScreen={(p) => go(p.screenId, p.params)}
          openPopover={(Content) => popover({ Content })}
        />
      ))}
    </div>
  );
  // Paseo mounts a pill for the session whose tab is on screen, on that
  // session's own host.
  const session = active.agent;
  const pill = session && {
    ...props,
    host: { id: session.hostId, label: session.hostId },
    agentId: session.id,
    workspaceId: active.workspace?.id ?? "",
  };
  const composer = pill && (
    <div
      className="composer"
      style={{
        display: "flex",
        gap: 6,
        padding: "6px 10px",
        borderTop: "1px solid " + props.theme.colors.border,
      }}
    >
      {pills.map((item) => (
        <item.Component
          key={item.id}
          {...pill}
          openScreen={(p) => go(p.screenId, p.params)}
          openPopover={(Content) => popover({ Content, composer: true })}
        />
      ))}
    </div>
  );
  // Paseo re-renders an open popover with the current theme and layout.
  const Popover = overlay?.Content;
  const nav = (target) => {
    popover(null);
    open(JSON.stringify(target));
    const kind = target.kind || (target.agentId ? "agent" : "workspace");
    const selected = target.key
      ? target
      : ref(kind, target.serverId, target.agentId || target.workspaceId);
    if (kind === "agent") readDock(selected);
    // A session's tab sits inside its workspace, as in Paseo.
    const workspace = kind === "agent" ? workspaceOf(selected) : undefined;
    select(workspace ? { agent: selected, workspace } : { [kind]: selected });
  };
  return (
    <PreviewRoot
      style={{
        "--surface": props.theme.colors.surface0,
        height: "100dvh",
        display: "flex",
        flexDirection: "column",
        background: props.theme.colors.surface0,
        color: props.theme.colors.foreground,
      }}
    >
      <header>
        <strong>星港 ORBIT</strong>
        <span>样例数据</span>
        <button onClick={() => go("side")}>侧边栏</button>
        <button onClick={() => go("space")}>塔台</button>
        {showTimeline && (
          <button onClick={() => go("timeline")}>会话样例</button>
        )}
        <button onClick={() => theme(!dark)}>切换主题</button>
        <button
          aria-pressed={orbitTheme}
          onClick={() => setOrbitTheme(!orbitTheme)}
        >
          {orbit ? orbit.name : "星港主题"}
        </button>
        {headerButton && (
          <button
            aria-label={headerButton.title}
            onClick={() => headerButton.behavior.onPress()}
          >
            工作线
          </button>
        )}
        {hosts[1] && (
          <button onClick={flip}>
            构建机{hosts[1].status === "online" ? "离线" : "上线"}
          </button>
        )}
        <button
          onClick={
            Screen === Timeline
              ? () => setParams({ complete: !params.complete })
              : change
          }
        >
          模拟进度
        </button>
      </header>
      {opened && (
        <button
          id="target"
          style={{ minHeight: "var(--native-hit)", overflowWrap: "anywhere" }}
          onClick={() => open("")}
        >
          模拟跳转 {opened}
        </button>
      )}
      <div style={{ display: "flex", flex: 1, minHeight: 0 }}>
        {(!compact || (!Screen && !panel)) && (
          <aside
            style={{
              display: "flex",
              flexDirection: "column",
              position: "relative",
              width: compact ? "100%" : 298,
              borderRight: "1px solid " + props.theme.colors.border,
            }}
          >
            {brandRow && native(rows.header)}
            <Sidebar
              {...props}
              active={active}
              navigation={{
                openAgent: nav,
                openWorkspace: nav,
                openProject: nav,
              }}
              dismiss={() => {}}
            />
            {native(rows.footer)}
            {composer}
            {Popover && (!overlay.composer || pill) && (
              <div
                id="popover"
                style={{
                  position: "absolute",
                  left: 8,
                  bottom: 48,
                  // Match the client’s bounded, non-scrolling popover.
                  maxHeight: "min(440px, calc(100% - 56px))",
                  overflow: "hidden",
                  display: "flex",
                  flexDirection: "column",
                  width: "max-content",
                  maxWidth: "calc(100% - 16px)",
                  borderRadius: 12,
                  border: "1px solid " + props.theme.colors.border,
                  background: props.theme.colors.surface0,
                  boxShadow: "0 12px 40px #0006",
                  zIndex: 5,
                }}
              >
                <Popover
                  {...(overlay.composer ? pill : props)}
                  close={() => popover(null)}
                  openScreen={(p) => go(p.screenId, p.params)}
                />
              </div>
            )}
          </aside>
        )}
        {panel && panels[panel.panelId] && (
          <main
            aria-label={"标签页 " + panels[panel.panelId].title}
            style={{
              display: "flex",
              flexDirection: "column",
              flex: 1,
              minWidth: 0,
            }}
          >
            {React.createElement(panels[panel.panelId].Component, {
              ...props,
              workspaceId: panel.workspaceId,
              params: {},
              revision: 0,
              tab: {
                id: "tab-" + panel.panelId,
                setTitle: (title) => {
                  document.title = title || "星港 ORBIT";
                },
                setModified() {},
                setState() {},
                state: undefined,
              },
              navigation: { openAgent: nav, openWorkspace: nav },
              openScreen: (p) => go(p.screenId, p.params),
            })}
          </main>
        )}
        {Screen && !panel && (
          <main
            style={{
              display: "flex",
              flexDirection: "column",
              flex: 1,
              minWidth: 0,
            }}
          >
            <Screen
              {...props}
              params={params}
              navigation={{ openAgent: nav, openWorkspace: nav }}
              openScreen={(p) => go(p.screenId, p.params)}
            />
          </main>
        )}
      </div>
    </PreviewRoot>
  );
}
createRoot(document.getElementById("root")).render(<Demo />);
