import { dayStyle, MODES, priorityOf, type Companion } from "./companion";
import { destinationClock } from "./adjust/request";
import { minutesOf } from "./adjust/tags";
import { ALLOWANCE, freshRoute, routeStillMatches, stationaryPause } from "./route-options";
import type { BodyCheckIn, ItineraryActivity, Journey } from "./journey-types";
export const ended = (item: ItineraryActivity) =>
  item.progress?.state === "completed" || item.progress?.state === "skipped";
export function quietTime(settings: Companion | undefined, time: string) {
  const start = settings?.quietFrom ?? "22:00",
    end = settings?.quietTo ?? "08:00";
  return start > end ? time >= start || time < end : time >= start && time < end;
}
export function recentCheckIn(record?: BodyCheckIn | null, now = Date.now()) {
  if (!record) return null;
  const age = now - Date.parse(record.recordedAt);
  return age >= 0 && age < 4 * 3600000 ? record : null;
}
export function timeLabel(min: number) {
  const abs = ((min % 1440) + 1440) % 1440;
  return (
    (min < 0 ? "前一天 " : min >= 1440 ? "次日 " : "") +
    String(Math.floor(abs / 60)).padStart(2, "0") +
    ":" +
    String(abs % 60).padStart(2, "0")
  );
}
export function proposedMove(item?: ItineraryActivity | null, settings?: Companion) {
  const move = item?.move;
  return move?.basis === "unverified" && move.mode !== "none" && !settings?.avoid?.includes(move.mode)
    ? move.mode
    : null;
}
export function departureFor(
  items: ItineraryActivity[],
  target: ItineraryActivity,
  now: number,
  settings?: Companion,
) {
  const move = target.move,
    mode = move?.mode;
  if (
    !mode ||
    mode === "none" ||
    settings?.avoid?.includes(mode) ||
    !move?.minutes ||
    move.basis !== "amap" ||
    !routeStillMatches(items, target)
  )
    return null;
  const allowance = move.allowance ?? ALLOWANCE[mode];
  const minute = minutesOf(target.time) - move.minutes - allowance;
  const blocked =
    settings?.traits?.some((t) => t === "stepFree" || t === "seated") ||
    (settings?.maxWalk !== undefined && (move.walking === undefined || move.walking > settings.maxWalk));
  return {
    minute,
    time: timeLabel(minute),
    from: move.fromActivityName,
    to: move.toLandmark ?? target.name,
    mode: MODES[mode],
    duration: move.minutes,
    allowance,
    fresh: freshRoute(move.checkedAt, now),
    blocked,
  };
}
export function readDay(journey: Journey, now: number, selectedDate?: string) {
  const trip = journey.draft.trip;
  const clock = destinationClock(trip?.destinationTimezone || "Asia/Shanghai", new Date(now));
  const all = journey.plan?.plan.itinerary ?? [];
  const dates = [...new Set(all.map((i) => i.date).filter((s): s is string => !!s))].sort();
  const current = all.find(
    (i) => i.progress?.state === "in_progress" && (!selectedDate || i.date === selectedDate),
  );
  const date = selectedDate ?? current?.date ?? (clock.date < dates[0] ? dates[0] : clock.date);
  const items = all.filter((item) => item.date === date);
  const before = clock.date < date;
  const possible = items.filter(
    (i) =>
      !ended(i) &&
      (before || (date === clock.date && (i.time >= clock.time || i.progress?.state === "planned"))),
  );
  const missed = items.filter(
    (i) => !ended(i) && !i.progress && (date < clock.date || (date === clock.date && i.time < clock.time)),
  );
  const isAnchor = (item: ItineraryActivity) => item.fixed || priorityOf(item, trip?.companion) === "must";
  const style = dayStyle(trip, date);
  const future = possible.filter((item) => item !== current);
  const next = current ?? future[0];
  const anchor = future.find(isAnchor);
  const transfer = future.find((i) => !stationaryPause(i));
  const departure = transfer ? departureFor(items, transfer, now, trip?.companion) : null;
  const anchors = items.filter((i) => isAnchor(i) || i === next || i === transfer);
  const highlights = [
    ...anchors,
    ...future
      .filter((i) => !anchors.includes(i) && priorityOf(i, trip?.companion) === "like")
      .slice(0, Math.max(0, 2 - anchors.length)),
  ];
  const main =
    style === "structured"
      ? items
      : items.filter((i) => (style === "outline" ? highlights : anchors).includes(i));
  const pool = items.filter((i) => !main.includes(i) && !ended(i) && !missed.includes(i));
  const following = all.find((i) => i.date && i.date > date && !ended(i));
  return {
    date,
    clock,
    before,
    items,
    missed,
    style,
    next,
    current,
    anchor,
    transfer,
    departure,
    main,
    pool,
    following,
    after: dates.length > 0 && clock.date > dates[dates.length - 1],
  };
}
/** Only the traveller's own offline file leaves this page. Omit private notes, check-ins, preferences and model text. */
export function offlineText(journey: Journey, now: number) {
  const trip = journey.draft.trip;
  const clock = destinationClock(trip?.destinationTimezone || "Asia/Shanghai", new Date(now));
  const lines = [
    trip?.destinationCity || "我的旅程",
    "当地时间 · " + (trip?.destinationTimezone ?? "Asia/Shanghai"),
    "保存于 " + clock.date + " " + clock.time + " · 离线副本，交通和预约请出发前复核",
  ];
  if (trip?.companion?.arrival) {
    const a = trip.companion.arrival;
    lines.push(a.date + " " + a.time + " 抵达，预留 " + a.buffer + " 分钟");
  }
  let last = "";
  for (const i of journey.plan?.plan.itinerary ?? []) {
    if (i.progress?.state === "skipped") continue;
    if (i.date && i.date !== last) {
      lines.push("", i.date);
      last = i.date;
    }
    const mode = i.move?.mode;
    lines.push(
      [
        i.time,
        i.name,
        i.fixed ? "固定" : priorityOf(i, trip?.companion) === "must" ? "必去" : "",
        mode && mode !== "none" && !trip?.companion?.avoid?.includes(mode)
          ? MODES[mode] + "（出发前核实）"
          : "",
      ]
        .filter(Boolean)
        .join("  "),
    );
  }
  return lines.join("\n");
}
