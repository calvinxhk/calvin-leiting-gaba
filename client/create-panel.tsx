import React, { useEffect, useState } from "react";
import { View } from "react-native";
import {
  createdWorkspace,
  projectless,
  resolveWorkspace,
  scratchHosts,
  type ProjectLocation,
} from "./creation";
import type { Machine } from "./hosts";
import type { Nav } from "./list";
import type { A, NodeRow, W } from "./model";
import { NewSession } from "./new-session";
import { NewWorkspace } from "./new-workspace";
import { PlacePicker } from "./place";
import { placeHost, placeName, placeZones, type Place } from "./places";
import { projectWorkspaces } from "./sidebar";

export type CreationTarget =
  // Straight to a draft for this place.
  | { place: Place }
  // Choose among one project's workspaces, or go to the only one it has.
  | { project: NodeRow }
  // A new workspace, then a draft in it.
  | { location: ProjectLocation }
  // Choose among every place, starting from the one the button shows.
  | { from: Place };

// One surface for starting work. The draft stays put while the user looks for
// another place or makes one, so nothing typed is ever lost on the way.
export function CreatePanel({
  intent,
  projects,
  hosts,
  ws,
  scopes,
  agents,
  nav,
  close,
}: {
  intent: CreationTarget;
  // Every project in view, for the places a draft can move to.
  projects: NodeRow[];
  hosts: readonly Machine[];
  ws: W[];
  scopes: readonly string[];
  agents: A[];
  nav: Nav;
  close: () => void;
}) {
  const available = (workspace: W) =>
    resolveWorkspace(workspace, hosts, ws, scopes);
  const online = scratchHosts(hosts, scopes);
  const [place, settle] = useState<Place | undefined>(() => {
    if ("place" in intent) return intent.place;
    if (!("project" in intent)) return;
    const all = projectWorkspaces(intent.project);
    if (projectless(all)) {
      // The host on screen, or else the first one this group is on.
      const near = [nav.currentHostId, ...all.map(({ ref }) => ref.hostId)];
      const owners = new Set(all.map(({ ref }) => ref.hostId));
      const host =
        near.find(
          (id) =>
            id &&
            owners.has(id) &&
            online.some(({ serverId }) => serverId === id),
        ) ?? online[0]?.serverId;
      return host ? { scratch: host } : undefined;
    }
    const open = all.flatMap((workspace) => available(workspace) ?? []);
    return open.length === 1 ? { workspace: open[0] } : undefined;
  });
  const [picking, pick] = useState(!place);
  const [building, build] = useState<ProjectLocation | undefined>(
    "location" in intent ? intent.location : undefined,
  );
  const [made, setMade] = useState("");
  const [error, fail] = useState("");
  // Once the new workspace reaches the list, go straight on to its first
  // session, which the user may name after the task at hand.
  useEffect(() => {
    if (!building || !made) return;
    const workspace = createdWorkspace(ws, building.ref.hostId, made);
    if (!workspace) return;
    settle({ workspace });
    pick(false);
    build(undefined);
    setMade("");
  }, [ws, building, made]);
  const find = (id: string) => hosts.find((host) => host.serverId === id);
  const drafting = !!place && !picking && !building;
  const only = "project" in intent && !place ? intent.project : undefined;
  return (
    <View style={{ flex: 1 }}>
      {place && (
        <View style={{ flex: 1, display: drafting ? "flex" : "none" }}>
          <NewSession
            target={"workspace" in place ? place.workspace : undefined}
            hostId={placeHost(place)}
            name={placeName(place, projects)}
            machine={find(placeHost(place))}
            available={
              "workspace" in place
                ? !!available(place.workspace)
                : online.some((host) => host.serverId === place.scratch)
            }
            change={() => pick(true)}
            agents={agents}
            open={(agent) => {
              nav.agent(agent);
              close();
            }}
            openWorkspace={(id) => {
              const workspace = createdWorkspace(ws, placeHost(place), id);
              if (!workspace) return;
              nav.folder(workspace);
              close();
            }}
            close={close}
          />
        </View>
      )}
      {picking && !building && (
        <PlacePicker
          title={only ? only.name : "选择位置"}
          zones={placeZones(hosts, scopes, only ? [only] : projects, available)
            .map((zone) => (only ? { ...zone, scratch: false } : zone))
            .filter(({ projects, scratch }) => projects.length || scratch)}
          single={hosts.length < 2}
          place={place ?? ("from" in intent ? intent.from : undefined)}
          choose={(next) => {
            settle(next);
            pick(false);
          }}
          build={(location) => {
            fail("");
            build(location);
          }}
          back={place ? () => pick(false) : undefined}
          close={close}
        />
      )}
      {building && (
        <NewWorkspace
          key={building.ref.key}
          location={building}
          machine={find(building.ref.hostId)}
          available={online.some(
            (host) => host.serverId === building.ref.hostId,
          )}
          created={!!made}
          done={setMade}
          error={error}
          openNative={
            nav.newWorkspace
              ? () => {
                  try {
                    nav.newWorkspace!(building.ref);
                    close();
                  } catch {
                    fail("新建页面不可用");
                  }
                }
              : undefined
          }
          back={picking ? () => build(undefined) : undefined}
          close={close}
        />
      )}
    </View>
  );
}
