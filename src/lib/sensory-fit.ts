import type { JourneyGeneratedPlan } from "./journey-types";
type Place = JourneyGeneratedPlan["plan"]["places"][number];
/** Name and category are retrieved fields. Generated reasons cannot prove venue features. */
const cues = [
  {
    words: /茶园|茶馆|茶室|茶艺|品茶|龙井茶|茗茶|茶文化/,
    senses: ["喜欢茶香", "慢节奏"],
    hint: "和茶有关，适合把品茶列为备选",
    check: "是否要预约、能坐多久",
  },
  {
    words: /溪流|湿地|植物园|森林|湖畔|公园|林场|花园|竹林|滨水|山林|绿道/,
    senses: ["自然气息", "想听自然声", "开阔视野"],
    hint: "有自然景观线索，可以留心风声和水声",
    check: "入口到休息点的距离、遮阴和人流",
  },
  {
    words: /展览|博物馆|美术馆|图书馆|艺术馆|室内/,
    senses: ["室内避雨", "避开暴晒", "通风凉快", "温暖室内", "柔和光线"],
    hint: "有室内活动线索，可以作为天气变化时的备选",
    check: "展区光线、排队和可坐的位置",
  },
  {
    words: /民宿|客房|酒店|住宿/,
    senses: ["独处空间", "安静少噪", "无烟环境"],
    hint: "可以提前向住宿方提出房间偏好",
    check: "临街噪声、无烟房和电梯",
  },
  {
    words: /茶馆|餐厅|咖啡|甜品|餐食|书吧/,
    senses: ["少走路", "方便坐下", "慢节奏"],
    hint: "可以考虑在这里歇脚",
    check: "是否有座位、排队多久、是否有低消",
  },
  {
    words: /夜市|音乐节|市集|演唱会|集市|演出/,
    senses: ["喜欢热闹"],
    hint: "有现场活动线索，适合想感受人气的时候",
    check: "人流、音量和中途离场方式",
  },
  {
    words: /观景台|江景|海景|湖景|山顶|观景|日落/,
    senses: ["开阔视野"],
    hint: "有眺望风景的线索",
    check: "到观景点的坡度和台阶",
  },
] as const;
const unknown: Record<string, string> = {
  安静少噪: "实际音量",
  人少宽松: "当时人流",
  独处空间: "能否独处",
  柔和光线: "灯光强弱",
  少走路: "最后一段步行",
  方便坐下: "是否有座",
  无烟环境: "是否无烟",
  避开浓香: "香氛和气味",
  避开暴晒: "是否遮阴",
  通风凉快: "通风和温度",
  温暖室内: "室温",
  室内避雨: "是否全程有遮挡",
  想听自然声: "现场声音",
};
export function sensoryFit(place: Pick<Place, "name" | "category">, preferences: string[]) {
  const evidence = place.name + " " + place.category;
  const matches = cues.filter((c) => c.words.test(evidence));
  const matched = [...new Set(matches.flatMap((c) => c.senses.filter((s) => preferences.includes(s))))];
  const best = matches.find((c) => c.senses.some((s) => preferences.includes(s))) ?? matches[0];
  const check = [...new Set(preferences.flatMap((s) => (unknown[s] ? [unknown[s]] : [])))];
  const busy =
    preferences.some((s) => ["安静少噪", "人少宽松", "独处空间"].includes(s)) &&
    /夜市|演出|派对|市集|音乐节/.test(evidence);
  const steep = preferences.includes("少走路") && /徒步|登山|爬山|长线|穿越/.test(evidence);
  const warning = busy ? "想安静的话，先核对人流和音量。" : steep ? "可能需要走较长一段，先查能否接驳。" : "";
  return {
    matched,
    score: Math.min(2, matched.length) - (warning ? 4 : 0),
    warning,
    cue: best?.words.exec(evidence)?.[0],
    hint: best?.hint ?? "现有资料只说明地点或服务类型。",
    check: check.length ? check.slice(0, 3).join("、") : (best?.check ?? "开放时间和出入口"),
  };
}
export function sensorySearch(city: string, preferences: string[], context?: string) {
  const wanted = preferences.length ? preferences.join("、") : "找一处可以坐下来、顺路的地方";
  return (
    "在" +
    city +
    (context ? "，以行程里的「" + context + "」为参照" : "") +
    "，我想要" +
    wanted +
    "。请找两处有来源的选择，分清来源写明的特点和现场待确认的信息，告诉我怎么过去，留出回程余量。先别改行程。"
  );
}
