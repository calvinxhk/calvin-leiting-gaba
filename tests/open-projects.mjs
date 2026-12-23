// Status tabs keep each project's saved fold. Tests about the sessions
// themselves start with the small sample fleet's projects already open.
const names = [
  "个人笔记",
  "周报",
  "nova-companion",
  "nova-companion-windows",
  "nova-course-studio",
];

export const openProjects = (page) =>
  page.addInitScript((names) => {
    if (localStorage.getItem("calvin-demo")) return;
    const fold = Object.fromEntries(
      names.map((name) => [JSON.stringify([name]), false]),
    );
    localStorage.setItem("calvin-demo", JSON.stringify({ fold }));
  }, names);
