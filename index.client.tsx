import React from "react";
import type {
  PluginClientContext,
  PluginSidebarViewProps,
  PluginScreenProps,
} from "@getpaseo/plugin/client";
import { Directory, type Nav } from "./client/list";
import { Colors } from "./client/ui";
import { Space } from "./client/space";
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
    const open = (screenId: string) => {
      client.openScreen({ screenId });
      if (p.layout.compact) p.dismiss();
    };
    return (
      <Colors.Provider value={p.theme.colors}>
        <Directory
          side
          overview={() => open("space")}
          expand={() => open("products")}
          nav={{
            agent: (a) => p.navigation.openAgent(a.ref),
            folder: (w) => p.navigation.openWorkspace(w.ref),
            active: p.active.agent?.key || p.active.workspace?.key,
          }}
        />
      </Colors.Provider>
    );
  }
  const clean = [
    client.addScreen({
      id: "space",
      title: "空间概览",
      Component: (p) => (
        <Colors.Provider value={p.theme.colors}>
          <Space
            nav={screenNav(p)}
            directory={() => p.openScreen({ screenId: "products" })}
          />
        </Colors.Provider>
      ),
    }),
    client.addScreen({
      id: "products",
      title: "产品目录",
      Component: (p) => (
        <Colors.Provider value={p.theme.colors}>
          <Directory
            nav={screenNav(p)}
            overview={() => p.openScreen({ screenId: "space" })}
          />
        </Colors.Provider>
      ),
    }),
    client.addSidebarView({
      id: "products",
      title: "calvin-雷霆嘎巴",
      description: "产品 → 主机 → 工作区 → 会话",
      Component: Sidebar,
    }),
  ];
  return () => {
    for (const remove of clean.reverse()) remove();
  };
}
