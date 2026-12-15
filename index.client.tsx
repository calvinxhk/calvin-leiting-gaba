import React from "react";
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
  const clean = [
    client.addScreen({
      id: "space",
      title: overviewName,
      Component: (p) => (
        <OrbitColors host={p.theme.colors}>
          <Metrics.Provider value={metrics(p.layout)}>
            <Space nav={screenNav(p)} fuelEntry={p.params?.fuel} />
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
    // The tightest quota window stays in reach under any sidebar view, and
    // each session's composer shows how full that session's context is. Both
    // draw nothing on a host that reports no usage, and both can be switched
    // off in Paseo's settings.
    client.addSidebarFooterItem({
      id: "fuel",
      title: "星港 · 额度",
      Component: FuelRow,
    }),
    client.addComposerPillItem({
      id: "fuel",
      title: "星港 · 用量",
      Component: FuelPill,
    }),
  ];
  return () => {
    for (const remove of clean.reverse()) remove();
  };
}
