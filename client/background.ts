import type { getPaseoClient } from "@getpaseo/plugin/client";
import { countedJobs, hasWork, type Work } from "../shared/docking";
import {
  inventory,
  resolveJobs,
  serviceKey,
  servicePatch,
  type Inventory,
  type Job,
} from "../shared/services";

type Directory = ReturnType<typeof getPaseoClient>["agents"];
type Snapshot = Awaited<
  ReturnType<Directory["list"]>
>["entries"][number]["agent"];
type Watch = {
  backgroundWork: NonNullable<Snapshot["backgroundWork"]>;
  waitingOn?: number;
  marks: unknown;
  list?: Inventory | null;
  stop?: () => void;
};

// Share one live inventory across all views of an idle agent. The SDK
// re-lists on reconnect and reports replacements even if the count is flat.
// Keep only the summary, our metadata and the sanitized presentation.
export function watchBackground(
  directory: Directory,
  update: (id: string, jobs: Job[] | null, working: boolean) => void,
) {
  let live = new Map<string, Watch>();

  function remove(id: string) {
    const watch = live.get(id);
    live.delete(id);
    watch?.stop?.();
  }

  function jobsOf(watch: Watch) {
    return watch.list
      ? resolveJobs(watch.backgroundWork, watch.list, watch.marks)
      : watch.list;
  }

  function subscribe(id: string, watch: Watch) {
    live.set(id, watch);
    const deliver = (list: Inventory | null) => {
      if (live.get(id) !== watch) return;
      watch.list = list;
      const jobs = jobsOf(watch) ?? null;
      update(id, jobs, hasWork(watch, jobs));
    };
    // The directory publishes this row before a synchronous SDK callback.
    void Promise.resolve().then(() => {
      if (live.get(id) !== watch) return;
      try {
        const stop = directory
          .ref(id)
          .backgroundWork.subscribe((items) => deliver(inventory(items)), {
            onError: () => deliver(null),
          });
        if (live.get(id) === watch) watch.stop = stop;
        else stop();
      } catch {
        deliver(null);
      }
    });
  }

  function track(agent: Snapshot) {
    const { id, backgroundWork } = agent;
    const { waitingOn, nextTurnPending } = agent as Work;
    if (
      agent.status !== "idle" ||
      agent.activeTurn ||
      nextTurnPending ||
      agent.archivedAt ||
      !backgroundWork ||
      !countedJobs(agent)
    ) {
      remove(id);
      return;
    }
    const marks = agent.metadata?.[serviceKey];
    const watch = live.get(id);
    if (!watch) {
      subscribe(id, { backgroundWork, waitingOn, marks });
      return;
    }
    Object.assign(watch, { backgroundWork, waitingOn, marks });
    return jobsOf(watch);
  }

  function restart(id: string, watch: Watch) {
    const { backgroundWork, waitingOn, marks } = watch;
    subscribe(id, { backgroundWork, waitingOn, marks });
  }

  function retry(id: string) {
    const watch = live.get(id);
    if (!watch) return;
    remove(id);
    restart(id, watch);
  }

  return {
    track,
    retry,
    remove,
    clear() {
      const previous = live;
      live = new Map();
      for (const watch of previous.values()) watch.stop?.();
      // A replayed directory page may be older than a direct refresh.
      // Keep its newer counts, but always re-list the actual processes.
      return (id: string) => {
        const watch = previous.get(id);
        if (!watch) return false;
        restart(id, watch);
        return true;
      };
    },
    resume() {
      // A suspended client can miss a replacement with the same count.
      for (const id of [...live.keys()]) retry(id);
    },
  };
}

// Recheck the instance before saving, in case it ended while the sheet was
// open. Patching one plugin key leaves all other agent metadata untouched.
export async function markService(directory: Directory, id: string, job: Job) {
  const ref = directory.ref(id);
  const [result, items] = await Promise.all([
    ref.refresh(),
    ref.backgroundWork.list({ timeout: 5000 }),
  ]);
  const agent = result?.agent;
  if (
    !agent?.backgroundWork ||
    agent.id !== id ||
    agent.archivedAt ||
    agent.status !== "idle" ||
    agent.activeTurn ||
    (agent as Work).nextTurnPending
  )
    return false;
  const jobs = resolveJobs(
    agent.backgroundWork,
    inventory(items),
    agent.metadata?.[serviceKey],
  );
  if (!jobs?.some((item) => item.editable && item.key === job.key))
    return false;
  await ref.setMetadata(servicePatch(jobs, job.key, !job.service));
  return true;
}
