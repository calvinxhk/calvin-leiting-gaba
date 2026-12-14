import type { Config, NodeRow } from "./model";

export function setProjectVisible(
  config: Config,
  project: NodeRow,
  visible: boolean,
): Config {
  const projectVisibility = { ...config.projectVisibility };
  // Only keep an explicit "show" while overriding the automatic empty-project rule.
  if (visible && (!config.hideEmptyProjects || project.total > 0))
    delete projectVisibility[project.key];
  else projectVisibility[project.key] = visible;
  return { ...config, projectVisibility };
}

export function toggleEmptyProjects(config: Config): Config {
  const projectVisibility = Object.fromEntries(
    Object.entries(config.projectVisibility).filter(([, visible]) => !visible),
  );
  return {
    ...config,
    projectVisibility,
    hideEmptyProjects: !config.hideEmptyProjects,
  };
}

export function showAllProjects(config: Config): Config {
  return { ...config, projectVisibility: {}, hideEmptyProjects: false };
}

export function setProjectCreator(
  config: Config,
  key: string,
  value: string,
): Config {
  const projectCreators = { ...config.projectCreators };
  const name = value.trim();
  if (name) projectCreators[key] = name;
  else delete projectCreators[key];
  return { ...config, projectCreators };
}
