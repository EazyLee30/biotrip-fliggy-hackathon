import { ANGLE_LABELS, type Proposal } from "./types";
import type { ItineraryActivity } from "../journey-types";
export type AdjustmentDifference = {
  id: string;
  before: string | null;
  after: string | null;
  kind: "added" | "removed" | "changed";
};
const modes: Record<string, string> = { walk: "步行", taxi: "打车", transit: "公共交通", none: "无需交通" };
function key(item: ItineraryActivity) {
  return item.id ?? `legacy:${item.date ?? ""}:${item.time}:${item.name}`;
}
function label(item: ItineraryActivity) {
  const move = item.move;
  const fields = [(item.date ?? "") + " " + item.time + " " + item.name];
  if (item.durationMin != null) fields.push(item.durationMin + " 分钟");
  if (move && move.mode !== "none") {
    const mode = modes[move.mode] ?? move.mode;
    if (move.basis === "amap" && move.minutes != null) {
      fields.push(mode + " " + move.minutes + " 分钟");
      if (move.allowance != null) fields.push("另留 " + move.allowance + " 分钟");
      if (move.walking != null) fields.push("步行 " + move.walking + " 米");
    } else fields.push(mode + "意向，路线待查");
  }
  return fields.join(" · ").trim();
}

/** Presets are selection shortcuts. Their names alone don't tell us what survived conflict checks. */
export function describeChoice(proposals: readonly Proposal[]) {
  const first = proposals[0];
  if (!first) return { title: "没有可用的变化", subtitle: "保留原安排。" };
  const templates = proposals.flatMap((p) => p.templates);
  const routePending = templates.some((t) => t.type === "swap_move" && t.basis !== "amap");
  const pause = templates.some((t) => t.type === "add_stop" && t.kind === "rest");
  const transfer = templates.some((t) => t.type === "swap_move");
  const angles = [...new Set(proposals.map((p) => ANGLE_LABELS[p.angle]))];
  const title =
    proposals.length === 1
      ? first.title
      : pause && transfer
        ? "先歇一会儿，再看怎么走"
        : "一起调整" + angles.join("和");
  const subtitle =
    proposals.length === 1
      ? first.reason
      : proposals
          .slice(0, 2)
          .map((p) => p.title)
          .join("。") + (proposals.length > 2 ? "，另有 " + (proposals.length - 2) + " 项。" : "。");
  return { title, subtitle, routePending };
}
/** Only report observable itinerary changes, never estimate physiological improvement. */
export function adjustmentDifferences(
  before: readonly ItineraryActivity[],
  after: readonly ItineraryActivity[],
): AdjustmentDifference[] {
  const originals = new Map(before.map((item) => [key(item), item]));
  const updates = new Map(after.map((item) => [key(item), item]));
  const result: AdjustmentDifference[] = [];
  for (const item of before) {
    const next = updates.get(key(item));
    if (!next) result.push({ id: key(item), before: label(item), after: null, kind: "removed" });
    else if (label(item) !== label(next) || item.detail !== next.detail || item.fixed !== next.fixed)
      result.push({ id: key(item), before: label(item), after: label(next), kind: "changed" });
  }
  for (const item of after)
    if (!originals.has(key(item)))
      result.push({ id: key(item), before: null, after: label(item), kind: "added" });
  return result;
}

/** Share unchanged fields in the heading. Never collapse a date or route change into an ambiguous time. */
export function compactDifferences(
  before: readonly ItineraryActivity[],
  after: readonly ItineraryActivity[],
  date: string,
) {
  const originals = new Map(before.map((item) => [key(item), item]));
  const updates = new Map(after.map((item) => [key(item), item]));
  return adjustmentDifferences(before, after).map((change) => {
    const a = originals.get(change.id),
      b = updates.get(change.id);
    if (!a || !b || a.name !== b.name || a.date !== b.date || a.time !== b.time)
      return { ...change, heading: "" };
    const commonDuration = a.durationMin === b.durationMin;
    const base = { ...a, move: undefined, durationMin: commonDuration ? a.durationMin : undefined };
    const prefix = label(base);
    const heading = label({ ...base, date: a.date === date ? undefined : a.date });
    const changedFields = (item: ItineraryActivity) => {
      const body = label(item).slice(prefix.length).replace(/^ · /, "");
      const fields = [body];
      if (a.fixed !== b.fixed) fields.push(item.fixed ? "预约" : "灵活");
      if (change.before === change.after && a.detail !== b.detail) fields.push(item.detail);
      return fields.filter(Boolean).join(" · ") || "未指定";
    };
    return { ...change, heading, before: changedFields(a), after: changedFields(b) };
  });
}
