// Settings saved before the demo first loads.
export const seed = (page, config) =>
  page.addInitScript((config) => {
    if (localStorage.getItem("calvin-demo")) return;
    localStorage.setItem("calvin-demo", JSON.stringify(config));
  }, config);

// The list shows workspaces and leaves sessions to the tabs beside it. Tests
// about the session rows use the flat view, with the named projects unfolded.
export const flat = (...projects) => ({
  groupBy: "project",
  workspaceView: "flat",
  fold: Object.fromEntries(
    projects.map((name) => [JSON.stringify([name]), false]),
  ),
});
