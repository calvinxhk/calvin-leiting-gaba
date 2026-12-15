import { classify, type NodeRow } from "./model";

export type Lane = "need" | "running" | "finished";
export type LaneHead = { key: string; lane: Lane; count: number };
const lanes: Lane[] = ["need", "running", "finished"];

function laneOf(row: NodeRow): Lane {
  if (row.need) return "need";
  return row.a && classify(row.a) === "running" ? "running" : "finished";
}

// Without a status filter the list reads like a tower's board: what waits
// for the user, what is in flight, what has landed. Each lane keeps the
// list's own order.
export function laneRows(list: NodeRow[]): (NodeRow | LaneHead)[] {
  const grouped = new Map<Lane, NodeRow[]>(lanes.map((lane) => [lane, []]));
  for (const item of list) grouped.get(laneOf(item))!.push(item);
  const used = lanes.filter((lane) => grouped.get(lane)!.length);
  if (used.length < 2) return list;
  return used.flatMap((lane) => [
    { key: "lane:" + lane, lane, count: grouped.get(lane)!.length },
    ...grouped.get(lane)!,
  ]);
}
