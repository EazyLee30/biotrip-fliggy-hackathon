import type { ItineraryActivity, JourneyTripDraft, MoveMode } from "./journey-types";

export const TRIP_INTENTS = ["安静恢复", "慢慢探索", "补充活力", "城市随心漫游", "未指定"] as const;
export function experienceLabel(intent?: string) {
  return intent === "补充活力"
    ? "自然感官之旅"
    : intent === "慢慢探索"
      ? "平衡探索"
      : intent === "安静恢复"
        ? "静心修复"
        : (intent ?? "未指定");
}
export const STYLES = {
  structured: { name: "安排到点", note: "列清每一站、出发时间和转场，提前看备选。" },
  outline: { name: "定个框架", note: "每天定一两件重要的事，其他安排留出弹性。" },
  flexible: { name: "随走随看", note: "先看下一站和必要预约，其他地方到了再选。" },
} as const;
export type PlanningStyle = keyof typeof STYLES;
export const STYLE_KEYS = Object.keys(STYLES) as PlanningStyle[];
export const SENSE_GROUPS = [
  ["声音与空间", "安静少噪", "人少宽松", "想听自然声", "喜欢热闹", "独处空间"],
  ["光线与环境", "自然气息", "柔和光线", "开阔视野", "避开暴晒", "室内避雨", "通风凉快", "温暖室内"],
  ["气味与感受", "避开浓香", "无烟环境", "喜欢茶香", "慢节奏", "少走路", "方便坐下"],
];
export const SENSES = SENSE_GROUPS.flatMap(([, ...values]) => values);
export const MODES = { walk: "步行", transit: "公共交通", taxi: "打车" } as const;
export type TransportMode = Exclude<MoveMode, "none">;
export const MODE_KEYS = Object.keys(MODES) as TransportMode[];
export const TRAITS = {
  lessWalk: "少走路",
  fewTransfers: "少换乘",
  shade: "避晒避雨",
  quiet: "避开拥挤",
  luggage: "带行李",
  family: "带孩子",
  elders: "陪长辈",
  motion: "容易晕车",
  scenery: "想看沿途风景",
  stepFree: "必须无台阶",
  seated: "不能久站",
} as const;
export type Trait = keyof typeof TRAITS;
export const TRAIT_KEYS = Object.keys(TRAITS) as Trait[];
export const PRIORITIES = { must: "必去", like: "想去", maybe: "顺路看看" } as const;
export type Priority = keyof typeof PRIORITIES;
export type MobilityRules = {
  avoid?: TransportMode[];
  traits?: Trait[];
  budget?: "save" | "balanced" | "treat";
  maxWalk?: number;
};
export type Companion = MobilityRules & {
  arrival?: { date: string; time: string; buffer: number; service?: string };
  days?: Record<string, PlanningStyle>;
  wishes?: Array<{ name: string; priority: Priority }>;
  priorities?: Record<string, Priority>;
  reminders?: "all" | "essential" | "off";
  quietFrom?: string;
  quietTo?: string;
};
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const clock = (value: unknown) => typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const validDate = (value: unknown) =>
  typeof value === "string" &&
  /^\d{4}-\d\d-\d\d$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;
const stringIn = (value: unknown, list: readonly string[]) =>
  typeof value === "string" && list.includes(value);
const allIn = (value: unknown, list: readonly string[]) =>
  Array.isArray(value) &&
  value.length <= list.length &&
  value.every((entry) => stringIn(entry, list)) &&
  new Set(value).size === value.length;
const only = (value: Record<string, unknown>, keys: string[]) =>
  Object.keys(value).every((k) => keys.includes(k));
const compact = (value: unknown, limit: number) =>
  typeof value === "string" && !!value.trim() && value.length <= limit && !/[\r\n|]/.test(value);
export function validCompanion(raw: unknown): raw is Companion {
  if (
    !record(raw) ||
    !only(raw, [
      "avoid",
      "traits",
      "budget",
      "maxWalk",
      "arrival",
      "days",
      "wishes",
      "priorities",
      "reminders",
      "quietFrom",
      "quietTo",
    ])
  )
    return false;
  if (raw.avoid !== undefined && !allIn(raw.avoid, MODE_KEYS)) return false;
  if (raw.traits !== undefined && !allIn(raw.traits, TRAIT_KEYS)) return false;
  if (
    raw.maxWalk !== undefined &&
    (!Number.isInteger(raw.maxWalk) || Number(raw.maxWalk) < 1 || Number(raw.maxWalk) > 20000)
  )
    return false;
  if (raw.budget !== undefined && !stringIn(raw.budget, ["save", "balanced", "treat"])) return false;
  if (raw.reminders !== undefined && !stringIn(raw.reminders, ["all", "essential", "off"])) return false;
  if ([raw.quietFrom, raw.quietTo].some((time) => time !== undefined && !clock(time))) return false;
  const a = raw.arrival;
  if (
    a !== undefined &&
    (!record(a) ||
      !only(a, ["date", "time", "buffer", "service"]) ||
      !validDate(a.date) ||
      !clock(a.time) ||
      !Number.isInteger(a.buffer) ||
      Number(a.buffer) < 0 ||
      Number(a.buffer) > 240 ||
      (a.service !== undefined && !compact(a.service, 48)))
  )
    return false;
  if (
    raw.days !== undefined &&
    (!record(raw.days) ||
      Object.keys(raw.days).length > 30 ||
      !Object.entries(raw.days).every(([date, style]) => validDate(date) && stringIn(style, STYLE_KEYS)))
  )
    return false;
  if (
    raw.priorities !== undefined &&
    (!record(raw.priorities) ||
      Object.keys(raw.priorities).length > 180 ||
      !Object.entries(raw.priorities).every(
        ([id, value]) =>
          /^[\w:-]{1,120}$/.test(id) &&
          !["__proto__", "constructor", "prototype"].includes(id) &&
          stringIn(value, Object.keys(PRIORITIES)),
      ))
  )
    return false;
  const w = raw.wishes;
  return (
    w === undefined ||
    (Array.isArray(w) &&
      w.length <= 12 &&
      w.every(
        (row) =>
          record(row) &&
          only(row, ["name", "priority"]) &&
          compact(row.name, 80) &&
          stringIn(row.priority, Object.keys(PRIORITIES)),
      ))
  );
}
export function dayStyle(trip: JourneyTripDraft | undefined, date: string): PlanningStyle {
  return trip?.companion?.days?.[date] ?? trip?.planningStyle ?? "outline";
}
export function priorityOf(item: Pick<ItineraryActivity, "id" | "name">, settings?: Companion): Priority {
  if (item.id && settings?.priorities && Object.hasOwn(settings.priorities, item.id))
    return settings.priorities[item.id];
  const normalize = (text: string) =>
    text.replace(/[\s，、·｜|•：:()（）]/g, "").replace(/(?:去|在|边看|看一场|看看|参观|游览|欣赏)/g, "");
  const match = settings?.wishes?.find(
    (w) =>
      w.name.trim() === item.name.trim() ||
      (normalize(w.name).length >= 2 && normalize(item.name).includes(normalize(w.name))),
  );
  return match?.priority ?? "like";
}
export function mobilityRules(
  settings: MobilityRules = {},
  senses: readonly string[] = [],
  instruction = "",
): MobilityRules {
  const avoid = new Set(settings.avoid),
    traits = new Set(settings.traits);
  const has = (v: string) => senses.includes(v);
  if (
    has("少走路") ||
    has("慢节奏") ||
    /少走|腿酸|脚累|脚痛|腿累|走不动|不想多走|不想走太远|膝盖不舒服|脚疼|腿疼/.test(instruction)
  )
    traits.add("lessWalk");
  if (has("安静少噪") || has("人少宽松") || /怕挤|避开人群|安静/.test(instruction)) traits.add("quiet");
  if (has("避开暴晒") || has("室内避雨") || /避雨|怕晒|怕热/.test(instruction)) traits.add("shade");
  if (/不(?:能|想|要)?(?:走|爬|上|下)(?:楼梯|台阶)|必须无台阶|轮椅|无障碍/.test(instruction))
    traits.add("stepFree");
  if (/不能久站|站不久|必须有座|一定要有座/.test(instruction)) traits.add("seated");
  if (/晕车/.test(instruction)) traits.add("motion");
  if (/带着?行李|拉杆箱|拖箱/.test(instruction)) traits.add("luggage");
  if (/带娃|婴儿车|带孩子/.test(instruction)) traits.add("family");
  if (/长辈|爸妈|父母/.test(instruction)) traits.add("elders");
  if (/少换乘/.test(instruction)) traits.add("fewTransfers");
  if (/沿途风景|想散步/.test(instruction)) traits.add("scenery");
  if (
    /(?:别|不(?:要|想|能|用|考虑|允许|愿意)?|拒绝|禁止|避免)(?:再|给我|推荐|安排|坐|乘|乘坐|\s)*(?:打车|叫车|打的|出租车|网约车|滴滴)|no taxis?/i.test(
      instruction,
    )
  )
    avoid.add("taxi");
  if (
    /(?:别|不(?:要|想|能|用|考虑|愿意)?|拒绝|避免)(?:再|推荐|坐|乘|搭|乘坐|\s)*(?:公交|地铁|公共交通|巴士)/.test(
      instruction,
    )
  )
    avoid.add("transit");
  if (/(?:别|不(?:要|想|能|用|考虑)?|避免)(?:再|推荐|安排|\s)*(?:步行|走路|徒步)/.test(instruction))
    avoid.add("walk");
  if (/(?:不想|不能|不要|不|别)坐车|只(?:想|能|要)?步行/.test(instruction)) {
    avoid.add("taxi");
    avoid.add("transit");
  }
  // Recognise constraints, not descriptions like “已经走了两公里”.
  const distances = instruction
    .normalize("NFKC")
    .matchAll(
      /(?:最多|不超过|不能超过|不要超过|别超过|至多|上限|只能走|最多能走)\s*(?:为|是|走路|步行|再走|走|能走|走到)?\s*(\d{1,5}(?:\.\d{1,3})?|半)\s*(公里|千米|km|米|m(?![a-z]))/gi,
    );
  let maxWalk = settings.maxWalk;
  for (const [, amount, unit] of distances) {
    const meters = Math.floor(
      (amount === "半" ? 0.5 : Number(amount)) * (/公里|千米|km/i.test(unit) ? 1000 : 1),
    );
    if (meters < 1) {
      for (const mode of MODE_KEYS) avoid.add(mode); // All three may involve access on foot.
    } else if (meters <= 20000) {
      maxWalk = Math.min(maxWalk ?? 20000, meters);
    }
  }
  const budget = /省钱|预算有限|少花|便宜|节省|省一点/.test(instruction)
    ? "save"
    : (settings.budget ?? "balanced");
  return { avoid: [...avoid], traits: [...traits], budget, ...(maxWalk ? { maxWalk } : {}) };
}
export function guidance(settings: Companion = {}) {
  const rules = mobilityRules(settings);
  return [
    ...rules.avoid!.map((m) => "禁止安排" + MODES[m]),
    ...rules.traits!.map((t) => TRAITS[t]),
    ...(rules.maxWalk ? ["每段累计步行最多 " + rules.maxWalk + " 米"] : []),
    ...(rules.budget === "save" ? ["优先省钱"] : rules.budget === "treat" ? ["愿意为方便多花一点"] : []),
    ...(settings.wishes ?? []).map((w) => PRIORITIES[w.priority] + " · " + w.name),
  ];
}
