import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { defineSettings } from "@getpaseo/plugin";
import { useSettings } from "@getpaseo/plugin/client";
import {
  addItem,
  boardSchema,
  sourceKey,
  type Board,
  type TaskSource,
} from "./tower-data";
import { fetchIssues, repoName, type Issue } from "./issues";

const settings = defineSettings({
  id: "tower-board",
  scope: "device",
  version: 1,
  schema: boardSchema,
});
const empty = boardSchema.parse({});

export function useBoard() {
  const doc = useSettings(settings);
  const [drafts] = useState(() => new Map<string, string>());
  const [error, fail] = useState("");
  const lock = useRef(false);
  const board = doc.status === "ready" ? doc.values : empty;
  const sources = useMemo(
    () =>
      new Map(
        board.items
          .filter((item) => item.source.kind !== "manual")
          .map((item) => [sourceKey(item.source), item]),
      ),
    [board],
  );
  async function save(next: Board) {
    if (doc.status !== "ready" || doc.saving || lock.current || next === board)
      return false;
    lock.current = true;
    fail("");
    try {
      if (await doc.save(next, doc.revision)) return true;
    } catch {
      // Some embedded clients may reject when device storage is full.
    } finally {
      lock.current = false;
    }
    fail("保存失败，修改未生效。请重新读取后再试。");
    return false;
  }
  return {
    board,
    drafts,
    sources,
    busy: doc.saving || doc.status !== "ready",
    error:
      doc.status === "error" || doc.status === "invalid"
        ? "无法读取此设备上的任务。"
        : error,
    loading: doc.status === "loading",
    reload: () => {
      fail("");
      void doc.reload();
    },
    save,
    add: (title: string, source: TaskSource) =>
      save(addItem(board, title, source, Date.now())),
  };
}
export type TaskBoard = ReturnType<typeof useBoard>;

// The two-column tower and a phone use different scroll containers. Keep
// unfinished input through rotation and tab switches, in this tower only.
export function useDraft(store: TaskBoard, key: string, initial = "") {
  const [value, write] = useState(() => store.drafts.get(key) ?? initial);
  function set(text: string) {
    if (text === initial) store.drafts.delete(key);
    else store.drafts.set(key, text);
    write(text);
  }
  return [value, set] as const;
}

type Report = { repo: string; issues: Issue[]; updated: number; error: string };
const interval = 5 * 60_000;
const initial: Report = { repo: "", issues: [], updated: 0, error: "" };

// Only one connected repository, and no polling behind other views. A slow
// response from a previous repository must never populate the new one.
export function useIssues(name: string, visible: boolean) {
  const repo = repoName(name);
  const [report, set] = useState(initial);
  const [loading, load] = useState(false);
  const last = useRef({ repo: "", time: 0 });
  const [refreshKey, bump] = useState(0);
  const refresh = useCallback(() => {
    last.current.time = 0;
    bump((n) => n + 1);
  }, []);
  useEffect(() => {
    set(initial);
    last.current = { repo, time: 0 };
  }, [repo]);
  useEffect(() => {
    if (!repo || !visible) {
      load(false);
      return;
    }
    const remaining = last.current.time + interval - Date.now();
    if (remaining > 0 && last.current.repo === repo) {
      const timer = setTimeout(refresh, remaining);
      return () => clearTimeout(timer);
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    let alive = true;
    let poll: ReturnType<typeof setTimeout>;
    load(true);
    void fetchIssues(repo, controller.signal)
      .then((issues) => {
        if (alive) set({ repo, issues, updated: Date.now(), error: "" });
      })
      .catch((reason: unknown) => {
        if (!alive) return;
        const error = controller.signal.aborted
          ? "读取超时，请检查网络后刷新。"
          : reason instanceof Error &&
              /^(GitHub |找不到公开仓库)/.test(reason.message)
            ? reason.message
            : "无法连接 GitHub，请检查网络后刷新。";
        set((previous) => ({ ...previous, repo, error }));
      })
      .finally(() => {
        clearTimeout(timeout);
        if (alive) {
          last.current = { repo, time: Date.now() };
          load(false);
          poll = setTimeout(refresh, interval);
        }
      });
    return () => {
      alive = false;
      controller.abort();
      clearTimeout(timeout);
      clearTimeout(poll);
    };
  }, [repo, visible, refreshKey, refresh]);
  return {
    ...(report.repo === repo ? report : initial),
    repo,
    loading,
    refresh,
  };
}
export type Feed = ReturnType<typeof useIssues>;
