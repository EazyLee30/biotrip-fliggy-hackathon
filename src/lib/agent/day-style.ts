import { dayStyle, priorityOf, STYLES, type PlanningStyle } from "../companion";
import { destinationClock } from "../adjust/request";
import type { Journey } from "../journey-types";

export function styleInMessage(message: string): PlanningStyle | undefined {
  const text = message.replace(/\s/g, "");
  if (/不要|不想|别|不当|不是|不用|并非|不做/.test(text)) return;
  const choices: PlanningStyle[] = [];
  if (/安排到点|精确到分钟|按时间排|[jJ]人/.test(text)) choices.push("structured");
  if (/定个框架|只定大框|保留框架|只看重点|大致安排/.test(text)) choices.push("outline");
  if (/随走随看|随性一点|随便逛逛|走到哪算哪|只看下一站|[pP]人/.test(text)) choices.push("flexible");
  return choices.length === 1 ? choices[0] : undefined;
}

/** Only a whole, unambiguous display request takes the local shortcut. */
export function dayStyleCommand(journey: Journey | null, message: string, now = new Date()) {
  if (!journey?.planCurrent || !journey.plan || journey.status === "completed") return;
  const text = message.replace(/[\s，,。！!]/g, "");
  const match = text.match(
    /^(?:我|把|请|帮我|请把|我想|请帮我把|能不能把)*(今天|明天|后天|第(?:\d{1,2}|[一二三]?十[一二三四五六七八九]?|[一二三四五六七八九])天)(?:的|只|我|想|希望|按|用|当|做|切换|改|设|换|为|成|到|模式|节奏|行程|显示|就|是)*(安排到点|定个框架|随走随看|只看下一站|只看重点|[jJpP]人)(?:怎么过|模式|一点|吧|就好|即可)?$/,
  );
  const style = styleInMessage(text);
  if (!match || !style) return;
  const dates = [
    ...new Set(journey.plan.plan.itinerary.map((i) => i.date).filter((d): d is string => !!d)),
  ].sort();
  const clock = destinationClock(journey.draft.trip?.destinationTimezone ?? "Asia/Shanghai", now);
  const local = clock.date;
  const day = match[1];
  const offset = ["今天", "明天", "后天"].indexOf(day);
  const ordinal = day.slice(1, -1);
  const digit = (char: string) => (char ? "一二三四五六七八九".indexOf(char) + 1 : 0);
  const [tens, ones] = ordinal.split("十");
  const number =
    Number(ordinal) || (ones === undefined ? digit(tens) : (digit(tens) || 1) * 10 + digit(ones));
  const date =
    offset < 0
      ? dates[number - 1]
      : new Date(Date.parse(local + "T12:00:00Z") + offset * 86400000).toISOString().slice(0, 10);
  if (!date || date < local || !dates.includes(date))
    return { reply: "这一天没有待安排的行程。想看旅程里的哪一天？" };
  if (dayStyle(journey.draft.trip, date) === style)
    return { reply: day + "已经是「" + STYLES[style].name + "」了。" + STYLES[style].note };
  const anchor = journey.plan.plan.itinerary.find(
    (item) =>
      item.date === date &&
      (date > local || item.time >= clock.time) &&
      (item.fixed || priorityOf(item, journey.draft.trip?.companion) === "must") &&
      !["completed", "skipped"].includes(item.progress?.state ?? ""),
  );
  const approach =
    style === "flexible"
      ? "先看下一站，其他的到了再挑。"
      : style === "outline"
        ? "先看几件要紧的事，给临时起意留点空。"
        : "把每一站按时间展开，转场也一起看。";
  return {
    reply: day + approach + (anchor ? anchor.time + " 的「" + anchor.name + "」我会单独标出来。" : ""),
    action: { type: "day_style" as const, journeyId: journey.id, version: journey.version, date, style },
  };
}
