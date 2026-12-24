// Sessions stay folded under their workspace until asked for. Tests about the
// sessions themselves start with every sample workspace listing its own, as
// if the user had unfolded them, plus any other saved settings.
const hosts = ["mini", "linux", "studio", "laptop"];
const names = [
  "个人笔记",
  "周报",
  "nova-companion",
  "nova-companion-windows",
  "nova-course-studio",
].map((name) => "small-" + name);
const folders = ["0", "1", "1-0", "1-1", "2", "3", "4", "5"].map(
  (index) => "folder" + index,
);

export const openSessions = Object.fromEntries(
  hosts.flatMap((host) =>
    [...names, ...folders].map((id) => [
      "s:" + JSON.stringify(["workspace", host, id]),
      false,
    ]),
  ),
);

// One workspace's sessions, with every other one left folded.
export const openOne = (host, id) => ({
  ["s:" + JSON.stringify(["workspace", host, id])]: false,
});

export const seed = (page, config) =>
  page.addInitScript((config) => {
    if (localStorage.getItem("calvin-demo")) return;
    localStorage.setItem("calvin-demo", JSON.stringify(config));
  }, config);

export const openProjects = (page, config = {}) =>
  seed(page, { fold: openSessions, ...config });
