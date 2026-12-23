import React from "react";
import { installAlerts } from "./client/alerts";
import { installCodexMessages } from "./client/codex-timeline";
import { installMediaPanel } from "./client/media-player";
import type {
  PluginClientContext,
  PluginSidebarViewProps,
  PluginScreenProps,
} from "@getpaseo/plugin/client";
import { Directory, type Nav } from "./client/list";
import { Metrics } from "./client/ui";
import { overviewName, pluginName, sizesFor } from "./client/design";
import { BrandRow } from "./client/sidebar-items";
import { FuelPill, FuelRow } from "./client/fuel-row";
import { OrbitColors } from "./client/theme";
import { Space } from "./client/space";
import { openProjectSettings } from "./client/project-link";
import { orbitThemes } from "./client/themes";
import { WorklinePanel } from "./client/workline";
import {
  openWorkline,
  workspaceButtons,
  worklineIcon,
} from "./client/header-buttons";
const metrics = sizesFor;
function screenNav(p: PluginScreenProps): Nav {
  return {
    agent: (a) =>
      p.navigation?.openAgent({ agentId: a.ref.id, serverId: a.ref.hostId }),
    folder: (w) =>
      p.navigation?.openWorkspace({
        workspaceId: w.ref.id,
        serverId: w.ref.hostId,
      }),
  };
}
export default function contribute(client: PluginClientContext) {
  function Sidebar(p: PluginSidebarViewProps) {
    const openOverview = () => {
      client.openScreen({ screenId: "space" });
      if (p.layout.compact) p.dismiss();
    };
    return (
      <OrbitColors host={p.theme.colors}>
        <Metrics.Provider value={metrics(p.layout)}>
          <Directory
            overview={openOverview}
            nav={{
              agent: (a) => p.navigation.openAgent(a.ref),
              folder: (w) => p.navigation.openWorkspace(w.ref),
              newWorkspace: (project) => p.navigation.openProject(project),
              projectSettings: (project) => {
                openProjectSettings(project);
                if (p.layout.compact) p.dismiss();
              },
              currentHostId:
                p.active.agent?.hostId ?? p.active.workspace?.hostId,
              agentKey: p.active.agent?.key,
              workspaceKey: p.active.workspace?.key,
            }}
          />
        </Metrics.Provider>
      </OrbitColors>
    );
  }
  // The port's keys, Command Center rows and header button. Each action can
  // be rebound under Settings → Shortcuts.
  const actions = [
    client.addAction({
      id: "tower.open",
      title: "星港：打开塔台",
      icon: "Radar",
      context: "global",
      run: ({ openScreen }) => openScreen({ screenId: "space" }),
    }),
    client.addAction({
      id: "fuel.open",
      title: "星港：查看燃料",
      icon: "Gauge",
      context: "global",
      run: ({ openScreen }) =>
        openScreen({ screenId: "space", params: { fuel: String(Date.now()) } }),
    }),
    client.addAction({
      id: "workline.open",
      title: "星港：打开工作线",
      icon: worklineIcon,
      context: "workspace",
      run: ({ workspaceLayout }) => {
        workspaceLayout.open({ panelId: "workline" });
      },
    }),
    client.addKeybinding({ action: "tower.open", combo: "Mod+Shift+O" }),
    client.addKeybinding({ action: "workline.open", combo: "Mod+Shift+L" }),
    client.addCommandCenterItem({
      id: "tower",
      action: "tower.open",
      keywords: ["orbit", "tower", "塔台", "星港", "舰队"],
    }),
    client.addCommandCenterItem({
      id: "fuel",
      action: "fuel.open",
      keywords: ["orbit", "fuel", "usage", "燃料", "额度", "用量"],
    }),
    client.addCommandCenterItem({
      id: "workline",
      action: "workline.open",
      keywords: ["orbit", "workline", "工作线", "航迹", "工作区"],
    }),
  ];
  const buttons = workspaceButtons(client.paseo.workspaces, (workspaceId) =>
    client.addHeaderButton({
      id: "workline",
      workspaceId,
      button: {
        title: "星港 · 工作线",
        icon: worklineIcon,
        behavior: {
          kind: "action",
          onPress: () => openWorkline(client, workspaceId),
        },
      },
    }),
  );
  const clean = [
    installAlerts(client),
    installCodexMessages(client),
    installMediaPanel(client),
    ...orbitThemes.map((theme) => client.addTheme(theme)),
    client.addWorkspacePanel({
      id: "workline",
      title: "工作线",
      icon: worklineIcon,
      // Also fits the Explorer beside the chat on a wide window.
      locations: ["workspace", "explorer"],
      minWidth: 340,
      Component: WorklinePanel,
    }),
    ...actions,
    buttons.stop,
    client.addScreen({
      id: "space",
      title: overviewName,
      Component: (p) => (
        <OrbitColors host={p.theme.colors}>
          <Metrics.Provider value={metrics(p.layout)}>
            <Space
              nav={screenNav(p)}
              fuelEntry={p.params?.fuel}
              hostId={p.host.id}
            />
          </Metrics.Provider>
        </OrbitColors>
      ),
    }),
    // The brand's row in Paseo's own sidebar header. It stays available under
    // any sidebar view and can be switched off in Settings → Sidebar.
    client.addSidebarHeaderItem({
      id: "overview",
      title: overviewName,
      Component: BrandRow,
    }),
    client.addSidebarView({
      id: "sessions",
      title: pluginName,
      description: "项目 → 会话",
      Component: Sidebar,
    }),
    // The largest usable reserve stays in reach under any sidebar view, and
    // each composer shows the context that remains. Both
    // draw nothing on a host that reports no usage, and both can be switched
    // off in Paseo's settings.
    client.addSidebarFooterItem({
      id: "fuel",
      title: "星港 · 燃料",
      Component: FuelRow,
    }),
    client.addComposerPillItem({
      id: "fuel",
      title: "星港 · 上下文与燃料",
      Component: FuelPill,
    }),
  ];
  return () => {
    for (const remove of clean.reverse()) remove();
  };
}
