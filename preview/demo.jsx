import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import contribute from "../index.client";
import { useHosts, flip, change } from "./fixture";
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
const screens = {};
let sidebar, go;
const cleanup = contribute({
  addSidebarView: (v) => {
    sidebar = v.Component;
    return () => {};
  },
  addScreen: (s) => {
    screens[s.id] = s.Component;
    return () => {};
  },
  openScreen: (p) => go(p.screenId),
});
function Demo() {
  const [id, set] = useState("space"),
    [dark, theme] = useState(true),
    [opened, open] = useState(""),
    [width, resize] = useState(window.innerWidth);
  React.useEffect(() => {
    const handle = () => resize(window.innerWidth);
    window.addEventListener("resize", handle);
    return () => window.removeEventListener("resize", handle);
  }, []);
  const hosts = useHosts();
  go = (key) => {
    open("");
    set(key);
  };
  const compact = width < 800;
  const Sidebar = sidebar,
    Screen = screens[id];
  const props = {
    theme: { colors: dark ? colors : day },
    layout: { compact, platform: "web" },
    host: { id: "mini", label: "Mac mini" },
  };
  const nav = (x) => open(JSON.stringify(x));
  return (
    <div
      style={{
        height: "100dvh",
        display: "flex",
        flexDirection: "column",
        background: props.theme.colors.surface0,
        color: props.theme.colors.foreground,
      }}
    >
      <header>
        <strong>calvin-雷霆嘎巴</strong>
        <span>样例数据</span>
        <button onClick={() => go("side")}>侧边栏</button>
        <button onClick={() => go("space")}>概览</button>
        <button onClick={() => theme(!dark)}>切换主题</button>
        <button onClick={flip}>
          构建机{hosts[1].status === "online" ? "离线" : "上线"}
        </button>
        <button onClick={change}>模拟进度</button>
      </header>
      {opened && (
        <button id="target" onClick={() => open("")}>
          模拟跳转 {opened}
        </button>
      )}
      <div style={{ display: "flex", flex: 1, minHeight: 0 }}>
        {(!compact || !Screen) && (
          <aside
            style={{
              display: "flex",
              flexDirection: "column",
              width: compact ? "100%" : 298,
              borderRight: "1px solid " + props.theme.colors.border,
            }}
          >
            <Sidebar
              {...props}
              active={{}}
              navigation={{ openAgent: nav, openWorkspace: nav }}
              dismiss={() => {}}
            />
          </aside>
        )}
        {Screen && (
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
              params={{}}
              navigation={{ openAgent: nav, openWorkspace: nav }}
              openScreen={(p) => go(p.screenId)}
            />
          </main>
        )}
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")).render(<Demo />);
