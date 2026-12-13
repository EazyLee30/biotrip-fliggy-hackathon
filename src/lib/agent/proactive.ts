import type { BodyCheckIn, Journey } from "../journey-types";
import { readDay, quietTime, recentCheckIn, ended } from "../day-guide";
import { minutesOf } from "../adjust/tags";
export function proactiveSuggestion(
  journey: Journey | null,
  now = new Date(),
  check?: BodyCheckIn | null,
): { key: string; text: string; prompt: string; basis: string } | null {
  if (!journey?.plan || !journey.planCurrent || journey.status !== "active") return null;
  const { clock, before, transfer, departure, anchor, items, next, following } = readDay(
    journey,
    now.getTime(),
  );
  const settings = journey.draft.trip?.companion;
  if (before || settings?.reminders === "off" || quietTime(settings, clock.time)) return null;
  const key = journey.id + ":" + clock.date;
  const make = (text: string, prompt: string, basis: string) => ({ key, text, prompt, basis });
  const time = minutesOf(clock.time);
  if (transfer && departure?.fresh && !departure.blocked) {
    const delta = departure.minute - time;
    // The saved route and departure are already visible. Don't immediately ask for a second lookup.
    const age = now.getTime() - Date.parse(transfer.move?.checkedAt ?? "");
    if (age < 5 * 60_000 && delta > 5) return null;
    if (delta <= 30) {
      const hint =
        transfer.move?.mode === "transit"
          ? "先认一下进站口，别走冤枉路。"
          : transfer.move?.mode === "taxi"
            ? "等车前先看看哪里方便上车。"
            : "沿路想停一停的话，可以早点动身。";
      const text =
        delta < 0
          ? "去「" + transfer.name + "」的时间有点紧，先看能不能赶上。"
          : (delta === 0 ? "到建议出发时间了。" : "离建议出发还有 " + delta + " 分钟。") + hint;
      return make(
        text,
        "帮我复核去「" + transfer.name + "」的时间，优先保住固定预约。",
        "按刚查过的路线和预留时间估算",
      );
    }
  }
  if (anchor && minutesOf(anchor.time) - time <= 90 && minutesOf(anchor.time) >= time)
    return make(
      anchor.time +
        " 的「" +
        anchor.name +
        "」还留着。" +
        (anchor === transfer ? "先核对到入口需要多久。" : "前面还有安排，想给转场多留一会儿吗？"),
      "保留「" + anchor.name + "」和固定预约，看看前面还有多少余量。",
      "按目的地时间和已保存的行程",
    );
  if ((settings?.reminders ?? "essential") !== "all") return null;
  if (!next && following && time >= 17 * 60)
    return make(
      "下一天从 " + following.time + " 的「" + following.name + "」开始。明早想多睡一会儿吗？",
      "看看下一天能不能晚点出发，保留预约和必去心愿。",
      "根据下一天的首站",
    );
  if (!next) return null;
  const recent = recentCheckIn(check, now.getTime());
  if (
    recent &&
    ((recent.fatigue ?? 0) >= 4 || recent.tags.some((t) => t === "legs_tired" || t === "still_tired"))
  )
    return make(
      "腿脚想歇一歇的话，" + (anchor ? "我会先保住「" + anchor.name + "」。" : "可以把下一段拆短一点。"),
      "我现在有点累。保留必去和固定预约，先看看怎么少走一点，给我能坐下来休息的备选。",
      "根据你刚才的感受",
    );
  if (recent?.tags.includes("energetic"))
    return make(
      "还想逛一逛？可以先挑个备选，到了再决定。",
      "找一个顺路的感官体验，先列为备选，保留返程余量。",
      "根据你说的精力不错",
    );
  const remaining = items.filter((i) => !ended(i) && i.time >= clock.time);
  const active = remaining.filter((i) => i.kind !== "rest" && i.kind !== "stay");
  if (active.length >= 3 && !remaining.some((i) => i.kind === "rest"))
    return make(
      "今天还有 " + active.length + " 项安排，想给自己留一段空白吗？",
      "保留今天的固定预约，在剩余行程里留出一段休息，并说明会调整哪些活动。",
      "根据今天尚未开始的安排",
    );
  return null;
}
