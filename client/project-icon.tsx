import React, { createContext, useContext, type ComponentType } from "react";
import { View } from "react-native";
import * as HostUI from "@getpaseo/plugin/client/ui";
import { initial, projectTone } from "./design";
import { Icon } from "./icons";
import { tasks, unreadDock, type NodeRow, type State } from "./model";
import { projectless } from "./creation";
import { projectWorkspaces } from "./sidebar";
import { T, useColors, useSizes, type Palette } from "./ui";

// The letter of each project, worked out over the whole fleet so that hiding
// a project or changing the host does not rename the others.
export const Monograms = createContext<Map<string, string> | null>(null);

// Paseo's own project icon: the one set in the project's settings, else the
// one found in its repository, else a letter. It arrived in Paseo 0.21, after
// the oldest version this plugin runs on.
const PaseoProjectIcon = (
  HostUI as unknown as {
    ProjectIcon?: ComponentType<{
      project: { hostId: string; id: string; key: string };
      size?: number;
      displayName?: string;
    }>;
  }
).ProjectIcon;

const urgent: State[] = ["error", "input", "permission", "running"];

// The state worth a dot on a project's icon or a workspace's button: what waits for the user, then
// what is under way, then a result nobody has read. The rest is no news.
export function projectSignal(project: NodeRow): State | undefined {
  const state = urgent.find((name) => project.counts[name] > 0);
  if (state) return state;
  return tasks(project).some(({ a }) => a && unreadDock(a))
    ? "finished"
    : undefined;
}

function signalColor(colors: Palette, state: State) {
  if (state === "error") return colors.lampDanger;
  if (state === "input" || state === "permission") return colors.lampWarning;
  return state === "running" ? colors.statusSuccess : colors.lampSuccess;
}

export function ProjectMark({
  project,
  grip = false,
}: {
  project: NodeRow;
  grip?: boolean;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const marks = useContext(Monograms);
  const size = sizes.avatar + 2;
  const frame = size + 4;
  const dot = sizes.finger ? 10 : 8;
  const workspaces = projectWorkspaces(project);
  const ref = workspaces.find((workspace) => workspace.project)?.project;
  const letters = marks?.get(project.name) ?? initial(project.name);
  const signal = projectSignal(project);
  const tone = projectTone(project.name, colors.dark);
  const tile = (background: string, children: React.ReactNode) => (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.27),
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: background,
      }}
    >
      {children}
    </View>
  );
  return (
    <View
      accessible={false}
      style={{
        width: frame,
        height: frame,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View style={{ opacity: project.total || grip ? 1 : 0.6 }}>
        {grip ? (
          tile(
            colors.surface2,
            <Icon name="grip" color={colors.foregroundMuted} />,
          )
        ) : projectless(workspaces) ? (
          tile(
            colors.surface2,
            <Icon name="edit" color={colors.foregroundMuted} />,
          )
        ) : ref && PaseoProjectIcon ? (
          <PaseoProjectIcon project={ref} size={size} displayName={letters} />
        ) : (
          tile(
            tone.background,
            <T bold size={sizes.secondary} color={tone.foreground}>
              {letters}
            </T>,
          )
        )}
      </View>
      {signal && !grip && (
        <View
          style={{
            position: "absolute",
            right: -1,
            bottom: -1,
            width: dot + 4,
            height: dot + 4,
            borderRadius: dot,
            borderWidth: 2,
            borderColor: colors.surface1,
            backgroundColor: signalColor(colors, signal),
          }}
        />
      )}
    </View>
  );
}
