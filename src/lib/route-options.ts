import { minutesOf } from "./adjust/tags";
import { MODE_KEYS, MODES, mobilityRules, type MobilityRules, type TransportMode } from "./companion";
import { readyAfterArrival } from "./trip-timing";
import type { ItineraryActivity, JourneyTripDraft } from "./journey-types";
import type { CheckIn } from "./adjust/types";

export type RouteFact = {
  toActivityId: string;
  fromActivityId?: string;
  fromActivityName?: string;
  origin?: string;
  destination?: string;
  km?: number;
  walkMinutes?: number;
  walkMeters?: number;
  transitMinutes?: number;
  transitWalkMeters?: number;
  transitWalkMinutes?: number;
  transfers?: number;
  transitCostCny?: number;
  taxiMinutes?: number;
  taxiCostCny?: number;
  checkedAt?: string;
};
export type RouteChoice = {
  mode: TransportMode;
  minutes?: number;
  cost?: number;
  walking?: number;
  transfers?: number;
  note: string;
  blockers: string[];
  score: number;
  allowance: number;
};
export function travelRules(
  settings?: MobilityRules,
  senses: string[] = [],
  turn?: MobilityRules,
  instruction = "",
  check?: Partial<CheckIn>,
): MobilityRules {
  const merged = mobilityRules(
    {
      avoid: [...(settings?.avoid ?? []), ...(turn?.avoid ?? [])],
      traits: [...(settings?.traits ?? []), ...(turn?.traits ?? [])],
      budget: turn?.budget === "save" ? "save" : settings?.budget,
      maxWalk: turn?.maxWalk ? Math.min(settings?.maxWalk ?? 20000, turn.maxWalk) : settings?.maxWalk,
    },
    senses,
    instruction,
  );
  const traits = new Set(merged.traits);
  if ((check?.fatigue ?? 0) >= 4 || check?.tags?.some((t) => t === "legs_tired" || t === "still_tired"))
    traits.add("lessWalk");
  if (check?.tags?.some((tag) => ["want_quiet", "irritable"].includes(tag))) traits.add("quiet");
  if (check?.tags?.includes("poor_sleep")) traits.add("fewTransfers");
  if (check?.tags?.includes("energetic") && !traits.has("lessWalk")) traits.add("scenery");
  return { ...merged, traits: [...traits] };
}
/** Default time is an editable personal allowance, never a map estimate for waiting or access. */
export const ALLOWANCE = { walk: 5, transit: 10, taxi: 15 };
export function routeChoices(
  fact: RouteFact,
  rules: MobilityRules,
  available?: number,
  allowance: Partial<Record<TransportMode, number>> = {},
): RouteChoice[] {
  const traits = new Set(rules.traits);
  const easy =
    traits.has("lessWalk") || traits.has("luggage") || traits.has("elders") || traits.has("family");
  return MODE_KEYS.filter((mode) => !rules.avoid?.includes(mode))
    .map((mode) => {
      const walk = mode === "walk",
        bus = mode === "transit",
        taxi = mode === "taxi";
      const minutes = walk ? fact.walkMinutes : bus ? fact.transitMinutes : fact.taxiMinutes;
      const cost = walk ? undefined : bus ? fact.transitCostCny : fact.taxiCostCny;
      const transfers = bus ? fact.transfers : undefined;
      const walking = walk ? fact.walkMeters : bus ? fact.transitWalkMeters : undefined;
      const extra = allowance[mode] ?? ALLOWANCE[mode];
      const blockers: string[] = [];
      if (minutes === undefined) blockers.push("未查到时长");
      if (rules.maxWalk && (walking === undefined || walking > rules.maxWalk))
        blockers.push(walking === undefined ? "步行距离未核实" : "超过 " + rules.maxWalk + " 米上限");
      if (traits.has("stepFree")) blockers.push("无台阶通行待核实");
      if (traits.has("seated"))
        blockers.push(bus ? "等车和座位待核实" : walk ? "中途座椅待核实" : "上车前能否坐等需核实");
      if (available !== undefined && minutes !== undefined && minutes + extra > available)
        blockers.push("按预留时间还差 " + Math.ceil(minutes + extra - available) + " 分钟");
      let score = (minutes ?? 180) + extra;
      if (rules.budget === "save") score += taxi ? 50 + (cost ?? 10) : bus ? (cost ?? 3) : 0;
      if (rules.budget === "treat" && taxi) score -= 8;
      if (easy) score += walk ? (minutes ?? 30) * 1.8 : bus ? (walking === undefined ? 24 : walking / 35) : 8;
      if (bus) score += (transfers ?? 1) * (traits.has("fewTransfers") || easy ? 17 : 5);
      if (traits.has("motion")) score += taxi ? 40 : bus ? 12 : 0;
      if (traits.has("shade")) score += walk ? 25 : bus ? 8 : 0;
      if (traits.has("quiet")) score += bus ? 16 : 0;
      if (traits.has("scenery") && walk && !easy) score -= 14;
      const note =
        mode === "taxi"
          ? "行车段不含等车和下车后到入口的路。" +
            (traits.has("motion") ? "容易晕车的话，也看看其他走法。" : "")
          : routeTip(mode, rules);
      return { mode, minutes, cost, transfers, walking, note, blockers, score, allowance: extra };
    })
    .sort((a, b) => Number(!!a.blockers.length) - Number(!!b.blockers.length) || a.score - b.score);
}

/** Only pass the public itinerary stop. Edited addresses, device data and unverified fares stay out of chat. */
export function routeQuestion(
  stop: Pick<ItineraryActivity, "name" | "time">,
  mode?: TransportMode,
  blocked = false,
  estimate?: Pick<RouteChoice, "transfers" | "walking">,
) {
  const direct = estimate?.transfers === 0;
  const walk = estimate?.walking;
  const options = {
    walk: ["帮我找沿途的歇脚点", "我想慢慢走，路上哪儿可以歇一会儿？"],
    transit: direct
      ? walk
        ? [
            "帮我看看怎么少走点",
            `公共交通能直达，预计还要走 ${walk} 米。帮我看看进出站怎么少走点，找不到合适的站口就提醒我核对。`,
          ]
        : ["帮我核对进出站的路", "公共交通能直达，帮我核对一下进出站要走多远。"]
      : ["帮我看看怎么少换乘", "想坐公共交通，尽量少换乘、少走路，帮我算上进出站的时间。"],
    taxi: ["帮我留出等车时间", "想打车去。下车点离入口远吗？请把等车和步行的时间也算上。"],
  };
  const [label, intent] = blocked
    ? ["帮我换个安排", "这段路不太合适，帮我按出行偏好换个轻松的走法。"]
    : mode
      ? options[mode]
      : ["帮我留出路上的时间", "想走得从容点，帮我看看路上要多留多久。"];
  return {
    label,
    prompt: `我想 ${stop.time} 到「${stop.name}」。${intent}保留必去和预约，先给我看看建议。`,
  };
}

/** Before a lookup we can describe the user's priorities, never the conditions on a route. */
export function travelFocus(rules: MobilityRules) {
  const has = (trait: NonNullable<MobilityRules["traits"]>[number]) => rules.traits?.includes(trait);
  if (has("stepFree")) return "需要无台阶通行，进出站和最后一段要单独核实。";
  if (has("seated")) return "不方便久站，等车和休息的位置要单独核实。";
  if (rules.maxWalk !== undefined) return "每段最多走 " + rules.maxWalk + " 米，步行不明的先不选。";
  if (has("lessWalk"))
    return has("quiet") ? "想少走也怕挤，先看看接驳步行和换乘。" : "想省点脚力，我会留意进出站要走多远。";
  if (has("motion")) return "容易晕车，先看步行距离和换乘。";
  if (has("elders") || has("family") || has("luggage")) return "先找少走路、少换乘的方式。";
  if (has("fewTransfers")) return "少折腾，优先看换乘次数。";
  if (has("quiet")) return "想安静些，尽量避开拥挤的时段。";
  if (has("shade")) return "想避晒避雨，路上有没有遮挡要再确认。";
  if (rules.budget === "save") return "尽量省些路费，也给路上留点时间。";
  if (has("scenery")) return "时间够的话，看看能不能慢慢走。";
  return "一起看步行、换乘和出发时间。";
}

/** Keep advice specific to this leg, especially when an estimate excludes access or waiting. */
export function routeTip(mode: TransportMode, rules: MobilityRules, choices: RouteChoice[] = []) {
  const traits = new Set(rules.traits);
  if (mode === "walk") {
    if (traits.has("lessWalk")) return "走累了就停一停，别为了赶时间硬走。";
    if (traits.has("luggage")) return "拖着箱子，先确认台阶和路面。";
    if (traits.has("shade")) return "出发前再确认遮阴和避雨的地方。";
    if (traits.has("scenery")) return "想边走边看，可以多留几分钟。";
    return "可以随时停下，记得给过街留点时间。";
  }
  if (mode === "transit") {
    if (traits.has("quiet")) return "想清静些，尽量错峰。拥挤程度和座位待确认。";
    if (traits.has("lessWalk") || traits.has("elders") || traits.has("family") || traits.has("luggage"))
      return "先找近一点的出口，再看有没有电梯。";
    if (traits.has("fewTransfers")) return "少换乘更省心，出发前再看班次。";
    return "路上还要等车，出发前再看班次。";
  }
  if (traits.has("motion")) return "容易晕车的话，也看看其他走法。";
  if (traits.has("lessWalk") || traits.has("elders") || traits.has("family") || traits.has("luggage"))
    return "先和司机确认，在哪儿下车离入口近。";
  if (traits.has("quiet")) return "想避开人群，可以约在好找的上车点。";
  const bus = choices.find((c) => c.mode === "transit" && !c.blockers.length);
  const taxi = choices.find((c) => c.mode === "taxi" && !c.blockers.length);
  if (bus?.cost != null && taxi?.cost != null && taxi.cost > bus.cost)
    return "换公共交通，预计少花 ¥" + Number((taxi.cost - bus.cost).toFixed(2)) + "。";
  return "把等车和下车后走到入口的时间也留出来。";
}
export function choiceSummary(choice: RouteChoice) {
  return [
    MODES[choice.mode] + (choice.mode === "taxi" ? "行车段" : ""),
    choice.minutes === undefined ? "时长待查" : "约 " + choice.minutes + " 分钟",
    choice.walking === undefined ? "步行待核实" : "步行 " + choice.walking + " 米",
    choice.transfers === undefined
      ? ""
      : choice.transfers === 0
        ? "直达"
        : "换乘 " + choice.transfers + " 次",
    choice.cost !== undefined ? "约 ¥" + choice.cost : choice.mode === "walk" ? "" : "费用待查",
  ]
    .filter(Boolean)
    .join(" · ");
}
export function localTravelTip(city = "", name = "", mode?: TransportMode) {
  const byCar = mode === "taxi";
  if (/乌镇|西塘|周庄|同里|南浔|古镇|老街|步行街/.test(name + city))
    return {
      title: byCar ? "先找能下车的入口" : "留意桥面和石板路",
      note: byCar
        ? "巷子和石板路可能还得步行。拖箱子时先问住宿方能否接驳，再决定在哪一侧下车。"
        : "先看看进古镇要不要过桥、走台阶。拖着箱子走石板路费劲，可以先问住处能否寄存。",
    };
  if (/重庆/.test(city))
    return {
      title: byCar ? "先确认同层下车点" : mode === "walk" ? "留意坡道和台阶" : "先看出口在哪一层",
      note: byCar
        ? "先问司机能不能停在和入口同一层。还有高差的话，记得核对电梯位置。"
        : mode === "walk"
          ? "地图上离得近，也可能上下隔了几层。出发前看看有没有少爬坡的路或能用的电梯。"
          : "先看出口接哪层街道，再看离入口多远。带着行李时，别忘了核对电梯和最后一段台阶。",
      url: "https://ghzrzyj.cq.gov.cn/zwgk_186/jytablqk/202508/t20250805_14876960_wap.html",
    };
  if (/杭州/.test(city) && /西湖|灵隐|龙井|北山|飞来峰|苏堤|雷峰塔|断桥/.test(name))
    return {
      title: byCar ? "先查景区下客点" : mode === "walk" ? "先看离哪处入口近" : "先查景区接驳和入口",
      note: byCar
        ? "出发前核对当天通行公告和下客点，再看看下车后还要走多远。"
        : mode === "walk"
          ? "先核对当天开放的入口。沿湖想停一停的话，给自己留点时间再去下一站。"
          : "出发前核对当天公告、接驳点和到入口的步行距离。看清回程方向，少走回头路。",
      url: "https://zfgb.hangzhou.gov.cn/11/105220253/t117220253054/518894.shtml",
    };
  if (/机场|火车站|高铁站|东站|南站|北站|西站|航站楼/.test(name))
    return {
      title: "给站内找路留点时间",
      note: byCar
        ? "确认站名、航站楼和上下车区，再给取行李或安检留点时间。"
        : "先确认站名、航站楼和入口，取行李或安检的时间单独留出来。",
    };
  if (byCar) return { title: "下车后还要走多远？", note: "先确认能靠近哪个入口下车，再留点等车和步行时间。" };
  if (mode === "walk")
    return { title: "给途中歇脚留点时间", note: "先看入口和沿途的路面，想停下来时不用赶下一站。" };
  if (mode === "transit" || /北京|上海|广州|深圳|杭州|成都|武汉/.test(city))
    return {
      title: "先选离目的地近的出口",
      note: "换乘通道和站口到入口也要走。拖箱时核对电梯出口，比只比较车程更有用。",
    };
  return {
    title: "看看最后一段怎么走",
    note: "出发前核对实际开放的入口和最后一段步行距离，记得给找路留点时间。",
  };
}
export function directionUrl(fact: RouteFact, from: string, to: string, mode: TransportMode) {
  if (!fact.origin || !fact.destination) return null;
  const part = (point: string, label: string) => point + "," + encodeURIComponent(label.replace(/,/g, "，"));
  return (
    "https://uri.amap.com/navigation?from=" +
    part(fact.origin, from) +
    "&to=" +
    part(fact.destination, to) +
    "&mode=" +
    { walk: "walk", transit: "bus", taxi: "car" }[mode] +
    "&src=BioTrip&coordinate=gaode&callnative=1"
  );
}
export const ROUTE_AGE = 30 * 60 * 1000;
export function freshRoute(checkedAt?: string, now = Date.now()) {
  const elapsed = now - Date.parse(checkedAt ?? "");
  return Number.isFinite(elapsed) && elapsed >= -60000 && elapsed <= ROUTE_AGE;
}
export function stationaryPause(item: ItineraryActivity) {
  return (
    !item.sourceUrl &&
    ((item.kind === "rest" && ["坐下来歇一会儿", "安静地待一会儿"].includes(item.name)) ||
      (item.kind === "experience" && item.name === "在这里随心看看"))
  );
}
export function transferMinutes(item: ItineraryActivity | undefined) {
  if (!item?.move?.minutes) return 0;
  return item.move.minutes + (item.move.allowance ?? 0);
}
export function previousStop(items: readonly ItineraryActivity[], item: ItineraryActivity) {
  const index = items.findIndex((i) => i.id === item.id);
  return index > 0
    ? items
        .slice(0, index)
        .reverse()
        .find((i) => i.date === item.date && i.progress?.state !== "skipped" && !stationaryPause(i))
    : undefined;
}
/** A stationary break consumes time without changing the route origin. */
export function transferWindow(
  items: readonly ItineraryActivity[],
  item: ItineraryActivity,
  clock: { date: string; time: string },
  trip?: JourneyTripDraft,
) {
  const index = items.findIndex((row) => row.id === item.id);
  const earlier = items
    .slice(0, Math.max(0, index))
    .filter((row) => row.date === item.date && !["skipped", "completed"].includes(row.progress?.state ?? ""));
  const arrival = trip?.companion?.arrival;
  const ready =
    arrival && trip?.destinationTimezone ? readyAfterArrival(arrival, trip.destinationTimezone) : null;
  const arrivalBound =
    ready && item.date === ready.date
      ? minutesOf(ready.time)
      : ready && item.date && item.date < ready.date
        ? 1440
        : 0;
  const earliest = Math.max(
    arrivalBound,
    item.date === clock.date ? minutesOf(clock.time) : 0,
    ...earlier.map((row) => minutesOf(row.time) + (row.durationMin ?? 0)),
  );
  return { available: minutesOf(item.time) - earliest, uncertain: earlier.some((row) => !row.durationMin) };
}
export function routeStillMatches(items: readonly ItineraryActivity[], item: ItineraryActivity) {
  const move = item.move;
  if (!move?.fromActivityId) return !move?.fromActivityName || !previousStop(items, item);
  const from = previousStop(items, item);
  return from?.id === move.fromActivityId;
}
