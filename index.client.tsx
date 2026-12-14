import React from "react";
import type {
  PluginClientContext,
  PluginSidebarViewProps,
  PluginScreenProps,
} from "@getpaseo/plugin/client";
import { Directory, type Nav } from "./client/list";
import { Colors, Metrics } from "./client/ui";
import { sizesFor } from "./client/design";
import { BrandRow } from "./client/sidebar-items";
import { panelPalette } from "./client/contrast";
import { Space } from "./client/space";
const pluginName = "calvin-雷霆嘎巴";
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
      <Colors.Provider value={panelPalette(p.theme.colors)}>
        <Metrics.Provider value={metrics(p.layout)}>
          <Directory
            overview={openOverview}
            nav={{
              agent: (a) => p.navigation.openAgent(a.ref),
              folder: (w) => p.navigation.openWorkspace(w.ref),
              newWorkspace: (project) => p.navigation.openProject(project),
              currentHostId:
                p.active.agent?.hostId ?? p.active.workspace?.hostId,
              agentKey: p.active.agent?.key,
              workspaceKey: p.active.workspace?.key,
            }}
          />
        </Metrics.Provider>
      </Colors.Provider>
    );
  }
  const clean = [
    client.addScreen({
      id: "space",
      title: pluginName,
      Component: (p) => (
        <Colors.Provider value={panelPalette(p.theme.colors)}>
          <Metrics.Provider value={metrics(p.layout)}>
            <Space nav={screenNav(p)} />
          </Metrics.Provider>
        </Colors.Provider>
      ),
    }),
    // The brand's row in Paseo's own sidebar header. It stays available under
    // any sidebar view and can be switched off in Settings → Sidebar.
    client.addSidebarHeaderItem({
      id: "overview",
      title: "雷霆嘎巴 · 雷达站",
      Component: BrandRow,
    }),
    client.addSidebarView({
      id: "sessions",
      title: pluginName,
      description: "项目 → 会话",
      Component: Sidebar,
    }),
  ];
  return () => {
    for (const remove of clean.reverse()) remove();
  };
}
