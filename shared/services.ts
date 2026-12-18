// Only the command's launch form is relevant. Never execute a command, forward
// its arguments, or retain a provider's description or stop token.
type Item = {
  id: string;
  startedAt: string;
  kind: string;
  command?: string;
  description?: string | null;
};

export const serviceKey = "calvin-leiting-gaba.services";
type Detected = "preview" | "dev";
export type Job = {
  key: string;
  startedAt: string;
  title: string;
  editable: boolean;
  auto?: Detected;
  service?: Detected | "manual";
};

const basename = (arg = "") => arg.split(/[\\/]/).pop() || "";

// Accept a single invocation, optionally launched from another directory.
// A build, a pipeline or a shell program that mentions a server still blocks.
function launch(command: string) {
  let text = command.trim();
  if (text.length > 4096) return [];
  const wrapper = text.match(/^(?:\S*\/)?(?:ba|z)?sh\s+-l?c\s+(['"])(.*)\1$/);
  if (wrapper) text = wrapper[2].trim();
  text = text.replace(
    /^cd\s+(?:--\s+)?(?:"[^"]+"|'[^']+'|[^\s;&|]+)\s*&&\s*/,
    "",
  );
  if (/[;&|<>\n\r`$()]/.test(text)) return [];
  const args = text.match(/"[^"]*"|'[^']*'|[^\s'"]+/g) ?? [];
  if (args.join(" ") !== text.replace(/\s+/g, " ")) return [];
  const words = args.map((arg) => arg.replace(/^(['"])(.*)\1$/, "$2"));
  if (words[0] === "env") words.shift();
  while (/^[a-zA-Z_]\w*=/.test(words[0])) words.shift();
  if (words[0] === "exec") words.shift();
  if (words[0] === "npx")
    words.splice(0, words[1] === "--yes" || words[1] === "-y" ? 2 : 1);
  return words;
}

function identify(item: Item): { title: string; auto?: Detected } {
  if (item.kind !== "shell")
    return { title: item.kind === "monitor" ? "监控任务" : "后台作业" };
  const [bin, ...args] = launch(item.command ?? "");
  const program = basename(bin);
  const [first, second] = args;
  // macOS can report the framework executable as "Python" after launch.
  const python = /^python(?:3(?:\.\d+)?)?(?:\.exe)?$/i.test(program);
  const script =
    python || program === "node" || program === "bun"
      ? basename(first)
      : program;
  const name = /^[\w.-]{1,60}$/.test(script) ? script : "命令行作业";
  if (
    args.some((s) =>
      /^(?:-h|-v|--help|--version|--once|--dry-run|(?:--)?(?:build|export|test|render|deploy|generate|optimize))$/.test(
        s,
      ),
    )
  )
    return { title: name };

  if (python && first === "-m" && second === "http.server")
    return { title: "http.server", auto: "preview" };
  const port = args.some(
    (arg, i) =>
      /^(?:--port=\d{1,5})$/.test(arg) ||
      ((arg === "--port" || arg === "-p") && /^\d{1,5}$/.test(args[i + 1])),
  );
  const server =
    /\b(?:preview|dev(?:elopment)?) server\b|预览服务|开发服务/i.test(
      item.description ?? "",
    );
  if (
    /^preview(?:[-_][a-z0-9]+)*\.(?:py|[cm]?js|ts|sh)$/i.test(script) &&
    port &&
    server
  )
    return { title: name, auto: "preview" };

  if (/^(?:npm|pnpm|yarn|bun)$/.test(program)) {
    const task =
      first === "run" ? second : program !== "npm" ? first : undefined;
    if (task && /^[\w:-]{1,40}$/.test(task)) {
      const title = program + (first === "run" ? " run " : " ") + task;
      if (task === "dev") return { title, auto: "dev" };
      // Some "preview" scripts only generate an HTML file and then exit.
      if ((task === "preview" || task === "serve") && (port || server))
        return { title, auto: "preview" };
      return { title };
    }
  }
  if (/^(?:vite|astro|next|nuxt)$/.test(program)) {
    if (first === "preview" && program !== "next")
      return { title: program + " preview", auto: "preview" };
    if (
      first === "dev" ||
      (program === "vite" &&
        (!first || first.startsWith("-") || first === "serve"))
    )
      return { title: program, auto: "dev" };
  }
  return { title: name };
}

export function inventory(items: readonly Item[]) {
  const jobs = items
    .filter((item) => item.kind !== "heartbeat")
    .map((item): Job => {
      const { title, auto } = identify(item);
      return {
        key: JSON.stringify([item.id, item.startedAt]),
        startedAt: item.startedAt,
        title,
        editable:
          item.kind === "shell" &&
          !!item.id &&
          Number.isFinite(Date.parse(item.startedAt)),
        auto,
        service: auto,
      };
    });
  return {
    total: items.length,
    unique: new Set(items.map((item) => item.id)).size === items.length,
    jobs,
  };
}

export type Inventory = ReturnType<typeof inventory>;

// The inventory and the directory summary are separate streams. Hold off on
// exceptions until they agree, including about non-counted heartbeats.
export function resolveJobs(
  summary: { count?: number; runningCount?: number },
  list: Inventory,
  marks: unknown,
): Job[] | null {
  if (
    list.total !== summary.count ||
    list.jobs.length !== (summary.runningCount ?? summary.count) ||
    !list.unique
  )
    return null;
  if (!marks || typeof marks !== "object") return list.jobs;
  return list.jobs.map((job) => {
    const marked = (marks as Record<string, unknown>)[job.key];
    if (!job.editable || typeof marked !== "boolean") return job;
    return { ...job, service: marked ? (job.auto ?? "manual") : undefined };
  });
}

// Persist only exceptions for currently live instances in this agent's own
// metadata. An ID reused after a restart has a different start time.
export function servicePatch(
  jobs: readonly Job[],
  key: string,
  service: boolean,
) {
  const marks: Record<string, boolean> = {};
  for (const job of jobs) {
    const next = job.key === key ? service : !!job.service;
    if (job.editable && next !== !!job.auto) marks[job.key] = next;
  }
  return { [serviceKey]: Object.keys(marks).length ? marks : null };
}

export function serviceLabel(jobs?: readonly Job[] | null) {
  const services = jobs?.filter((job) => job.service);
  if (!services?.length) return "";
  if (services.length > 1) return services.length + " 个常驻服务运行中";
  if (services[0].service === "preview") return "预览运行中";
  if (services[0].service === "dev") return "开发服务运行中";
  return "常驻服务运行中";
}
