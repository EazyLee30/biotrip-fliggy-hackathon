import test from "node:test";
import assert from "node:assert/strict";
import { validCompanion, dayStyle, priorityOf, mobilityRules, STYLE_KEYS } from "./companion.ts";
import { proposedMove, departureFor, offlineText, readDay, recentCheckIn, quietTime } from "./day-guide.ts";
import { freshHealthMetrics } from "./current-health.ts";
import {
  routeChoices,
  travelFocus,
  routeTip,
  routeQuestion,
  travelRules,
  previousStop,
  transferWindow,
  localTravelTip,
  directionUrl,
  freshRoute,
  choiceSummary,
} from "./route-options.ts";
import { issueRoute, openRoute } from "./route-receipt.ts";
import { sensoryFit } from "./sensory-fit.ts";
import { proactiveSuggestion } from "./agent/proactive.ts";
import { contextAccessFromText, searchPolicyFromText } from "./agent/search-policy.ts";
import { resolveTripTiming } from "./trip-timing.ts";
import { validateAdjustmentRequest, adjustmentDraft, adjustmentScope } from "./adjust/request.ts";

const date = "2027-05-08",
  now = Date.parse(date + "T04:00:00Z");
const stamp = (diff = 0) => new Date(now + diff * 60_000).toISOString();
const base = {
  destinationTimezone: "Asia/Shanghai",
  departureTimezone: "Asia/Shanghai",
  departureDate: date,
  returnDate: "2027-05-10",
  destinationCity: "杭州",
};
const row = (time, id, extra = {}) => ({ id, time, date, name: id, durationMin: 20, fixed: false, ...extra });
const journey = (rows, companion = {}, planningStyle = "outline") => ({
  id: "trip",
  status: "active",
  planCurrent: true,
  version: 7,
  draft: { trip: { ...base, planningStyle, companion } },
  plan: { plan: { itinerary: rows } },
});
const fact = {
  toActivityId: "museum",
  fromActivityId: "park",
  checkedAt: stamp(-1),
  walkMinutes: 33,
  walkMeters: 2300,
  transitMinutes: 19,
  transitWalkMeters: 260,
  transfers: 0,
  transitCostCny: 2,
  taxiMinutes: 10,
  taxiCostCny: 28,
};
const taxi = {
  basis: "amap",
  mode: "taxi",
  minutes: 10,
  allowance: 15,
  fromActivityId: "park",
  checkedAt: stamp(-1),
};

test("all nine combinations of planning certainty and physical pace preserve one-day overrides", () => {
  for (const planningStyle of STYLE_KEYS)
    for (const paceLevel of ["active", "balanced", "gentle"]) {
      const trip = { ...base, planningStyle, paceLevel, companion: { days: { [date]: "flexible" } } };
      assert.equal(dayStyle(trip, date), "flexible");
      assert.equal(dayStyle(trip, "2027-05-09"), planningStyle);
      assert.equal(trip.paceLevel, paceLevel);
    }
});
test("out-of-range times, bogus day keys, malformed rules and extra fields are rejected", () => {
  assert.ok(
    validCompanion({
      maxWalk: 600,
      avoid: ["taxi"],
      days: { [date]: "outline" },
      quietFrom: "22:00",
      quietTo: "07:00",
      arrival: { date, time: "21:00", buffer: 35 },
    }),
  );
  for (const v of [
    { maxWalk: 0 },
    { maxWalk: 15.3 },
    { traits: ["magic"] },
    { avoid: ["walk", "walk"] },
    { quietTo: "24:00" },
    { days: { "2027-02-30": "outline" } },
    { priorities: { constructor: "must" } },
    { arrival: { date, time: "08:00", buffer: -1 } },
    { latitude: 33 },
    { wishes: [{ name: " ", priority: "must" }] },
  ])
    assert.equal(validCompanion(v), false);
});
test("arrival uses destination time and actual elapsed buffer, including cross-midnight and DST", () => {
  const make = (t = base, d = date, time = "23:50", buffer = 45) =>
    resolveTripTiming({ trip: { ...t, companion: { arrival: { date: d, time, buffer } } } });
  assert.equal(make().arrivalLocal, "2027-05-09T00:35");
  assert.throws(() => make({ ...base, returnDate: date }), /抵达/);
  assert.equal(
    make(
      {
        ...base,
        destinationTimezone: "America/New_York",
        departureDate: "2027-03-13",
        returnDate: "2027-03-15",
      },
      "2027-03-14",
      "01:40",
      40,
    ).arrivalLocal,
    "2027-03-14T03:20",
  );
});
test("explicit row choices override a wish, and flexible days keep appointments and must-sees", () => {
  const rows = [
    row("12:05", "lunch"),
    row("13:10", "walk"),
    row("15:00", "rock", { name: "参观灵隐寺" }),
    row("17:30", "sunset", { fixed: true }),
    row("18:00", "night"),
  ];
  const settings = { wishes: [{ name: "灵隐寺", priority: "must" }] };
  assert.equal(priorityOf(rows[2], { ...settings, priorities: { rock: "maybe" } }), "maybe");
  const day = readDay(journey(rows, settings, "flexible"), now);
  assert.deepEqual(
    day.main.map((i) => i.id),
    ["lunch", "rock", "sunset"],
  );
  assert.deepEqual(
    day.pool.map((i) => i.id),
    ["walk", "night"],
  );
  assert.equal(readDay(journey(rows, settings, "structured"), now).main.length, 5);
});
test("today includes late stops, separates missed from skipped, keeps an in-progress item in front", () => {
  const rows = Array.from({ length: 7 }, (_, i) =>
    row("0" + (i + 3) + ":00", "r" + i, { progress: { state: "completed" } }),
  );
  rows.push(
    row("10:00", "skipped", { progress: { state: "skipped" } }),
    row("10:30", "forgot"),
    row("11:00", "active", { progress: { state: "in_progress" } }),
    row("12:20", "museum"),
  );
  const day = readDay(journey(rows), now);
  assert.equal(day.next.id, "active");
  assert.equal(day.transfer.id, "museum");
  assert.deepEqual(
    day.missed.map((i) => i.id),
    ["forgot"],
  );
  assert.equal(readDay(journey(rows.slice(0, 9).concat(rows.at(-1))), now).next.id, "museum");
});
test("a stationary rest leaves the origin intact but consumes travel time", () => {
  const park = row("11:00", "park", { progress: { state: "completed" } }),
    rest = row("12:00", "seat", { kind: "rest", name: "坐下来歇一会儿" }),
    museum = row("12:40", "museum", { move: taxi });
  const rows = [park, rest, museum];
  assert.equal(previousStop(rows, museum), park);
  const day = readDay(journey(rows), now);
  assert.equal(day.next, rest);
  assert.equal(day.transfer, museum);
  assert.equal(day.departure.time, "12:15");
  const window = transferWindow(rows, museum, { date, time: "12:05" });
  assert.equal(window.available, 20);
  assert.match(
    routeChoices(fact, {}, window.available).find((c) => c.mode === "taxi").blockers[0],
    /差 5 分钟/,
  );
  assert.equal(departureFor(rows, museum, now).time, "12:15");
  assert.equal(departureFor(rows, museum, now, { avoid: ["taxi"] }), null);
  assert.equal(departureFor(rows, museum, now, { maxWalk: 500 }).blocked, true);
  assert.equal(
    departureFor([park, { ...rest, sourceUrl: "https://example.org" }, museum], museum, now),
    null,
  );
});
test("fatigue, price, avoiding a taxi and hard walking limits influence different decisions", () => {
  assert.equal(routeChoices(fact, travelRules({}, [], undefined, "", { fatigue: 5 }))[0].mode, "taxi");
  const rules = travelRules(
    { maxWalk: 600 },
    ["安静少噪"],
    undefined,
    "不要推荐打车，步行最多 300 米，少换乘，省钱",
  );
  assert.equal(rules.maxWalk, 300);
  assert.ok(rules.traits.includes("fewTransfers") && rules.traits.includes("quiet"));
  const choices = routeChoices(fact, rules);
  assert.deepEqual(
    choices.map((c) => c.mode),
    ["transit", "walk"],
  );
  assert.match(choiceSummary(choices[0]), /步行 260 米 · 直达/);
  assert.match(choices[1].blockers[0], /上限/);
  assert.ok(routeChoices(fact, { maxWalk: 150 }).every((choice) => choice.blockers.length));
  assert.equal(routeChoices(fact, { avoid: ["walk", "transit", "taxi"] }).length, 0);
});
test("uncertain accessibility, waiting, incomplete data and seating cannot silently become feasible", () => {
  for (const phrase of ["轮椅出行", "不能久站", "我想要无障碍"]) {
    const choices = routeChoices(fact, mobilityRules({}, [], phrase));
    assert.ok(choices.every((choice) => choice.blockers.length));
  }
  assert.ok(
    routeChoices({ toActivityId: "a" }, {}).every((choice) => choice.blockers.includes("未查到时长")),
  );
  assert.match(choiceSummary(routeChoices(fact, {}).find((c) => c.mode === "taxi")), /步行待核实/);
  assert.equal(routeChoices(fact, {}, 12, { taxi: 1 })[0].mode, "taxi");
});
test("city and place-specific hints do not assume door-to-door access or leak notes into maps", () => {
  assert.match(localTravelTip("重庆", "洪崖洞").note, /电梯/);
  assert.match(localTravelTip("杭州", "灵隐寺").note, /接驳/);
  assert.match(localTravelTip("桐乡", "乌镇").note, /石板路/);
  assert.match(localTravelTip("福州", "机场").note, /安检/);
  assert.equal(directionUrl(fact, "A", "B", "walk"), null);
  const url = new URL(
    directionUrl(
      { ...fact, origin: "120,30", destination: "121,31", note: "private" },
      "博物馆 & A",
      "车站",
      "transit",
    ),
  );
  assert.equal(url.searchParams.get("mode"), "bus");
  assert.equal(url.searchParams.get("from"), "120,30,博物馆 & A");
  assert.doesNotMatch(url.href, /private/);
});
test("signed map evidence is bound to account, trip, itinerary version and 30 minute freshness", () => {
  const secret = "local-test-only-test-only-for-receipt-provenance",
    receipt = { journeyId: "j", version: 3, from: "park", to: "museum", fact };
  const token = issueRoute("owner", receipt, secret);
  assert.deepEqual(openRoute("owner", token, "j", 3, now, secret), receipt);
  for (const args of [
    ["other", token, "j", 3, now],
    ["owner", token, "j", 4, now],
    ["owner", token, "other", 3, now],
    ["owner", token, "j", 3, now + 30 * 60_000],
    ["owner", "z" + token.slice(1), "j", 3, now],
  ])
    assert.equal(openRoute(...args, secret), null);
  assert.equal(freshRoute(stamp(-30), now), true);
  assert.equal(freshRoute(stamp(5), now), false);
});
test("quiet hours cross midnight, essential reminders respect saved route age and dismissal keys use local date", () => {
  assert.equal(quietTime({}, "22:01"), true);
  assert.equal(quietTime({}, "07:59"), true);
  assert.equal(quietTime({}, "08:00"), false);
  assert.equal(quietTime({ quietFrom: "12:00", quietTo: "14:00" }, "12:01"), true);
  const rows = [
    row("11:00", "park", { progress: { state: "completed" } }),
    row("12:40", "museum", { move: taxi }),
  ];
  assert.equal(proactiveSuggestion(journey(rows), new Date(now)), null);
  rows[1].move = { ...taxi, checkedAt: stamp(-6) };
  const tip = proactiveSuggestion(journey(rows), new Date(now));
  assert.match(tip.text, /15 分钟/);
  assert.match(tip.text, /上车/);
  assert.doesNotMatch(tip.text, /再看一眼/);
  assert.equal(tip.key, "trip:" + date);
  assert.equal(proactiveSuggestion(journey(rows, { reminders: "off" }), new Date(now)), null);
  assert.equal(
    proactiveSuggestion(journey(rows, { quietFrom: "11:00", quietTo: "14:00" }), new Date(now)),
    null,
  );
  rows[1].move = { ...taxi, checkedAt: stamp(-45) };
  assert.equal(proactiveSuggestion(journey(rows), new Date(now)), null);
});
test("offline copy omits notes, body records, preferences, skipped items and disallowed transport", () => {
  const rows = [
    row("11:00", "park", { detail: "private", progress: { state: "skipped" } }),
    row("12:40", "museum", { detail: "private", fixed: true, move: taxi }),
  ];
  const j = journey(rows, { avoid: ["taxi"], traits: ["motion"] });
  j.draft.bodyFeedback = "private";
  const text = offlineText(j, now);
  assert.match(text, /12:40  museum  固定/);
  assert.doesNotMatch(text, /private|park|打车|motion/);
});
test("self-report expires at 4h, device freshness uses observation time not sync time, zero stays distinct from missing", () => {
  assert.equal(recentCheckIn({ recordedAt: stamp(-240) }, now), null);
  assert.equal(recentCheckIn({ recordedAt: stamp(2) }, now), null);
  assert.equal(recentCheckIn({ recordedAt: stamp(-239), fatigue: 1 }, now).fatigue, 1);
  const records = {
    retrievedAt: stamp(),
    recoveries: [
      { created_at: stamp(-2161), score: { recovery_score: 42 } },
      { created_at: stamp(-2), score_state: "PENDING_SCORE", score: { recovery_score: 67 } },
    ],
    workouts: [{ secret: 1 }],
  };
  assert.equal(freshHealthMetrics(records, now), undefined);
  const output = freshHealthMetrics(
    { ...records, cycles: [{ start: stamp(-10), score: { strain: 0, metadata: "secret" } }] },
    now,
  );
  assert.deepEqual(output, { cycles: [{ measured_at: stamp(-10), score: { strain: 0 } }] });
});
test("private adjustment drops stored mood, body, memory and check-ins even if the request includes them", () => {
  const j = journey([row("13:10", "lunch")]);
  Object.assign(j.draft, { bodyFeedback: "secret", moodFeedback: "secret", profileMemoryNotes: "secret" });
  const a = validateAdjustmentRequest(
    {
      journeyId: "trip",
      mode: "adjust",
      expectedVersion: 7,
      consent: true,
      includeMemory: false,
      includeWhoop: true,
      includeBody: false,
      stance: "balanced",
      scope: { date, fromTime: "12:00", throughDate: date },
      checkIn: { fatigue: 5, stress: 2, tags: ["legs_tired"] },
    },
    j,
    new Date(now),
  );
  assert.equal(a.includeWhoop, false);
  assert.deepEqual(a.checkIn, { fatigue: null, stress: null, tags: [] });
  assert.doesNotMatch(JSON.stringify(adjustmentDraft(j, a)), /secret/);
});
test("privacy clauses and search limits are enforced for common requests", () => {
  assert.deepEqual(contextAccessFromText("别看身体记录和旅行记忆"), { memory: false, body: false });
  assert.equal(contextAccessFromText("这次别记住，去逛一下").memory, false);
  assert.equal(contextAccessFromText("不要打车，别看WHOOP").body, false);
  assert.equal(contextAccessFromText("今天只想随便走走").memory, true);
  assert.equal(searchPolicyFromText("只查一次去景区的路线").maxQueries, 1);
  assert.equal(searchPolicyFromText("不用联网，帮我确认下一站").maxQueries, 0);
});
test("sensory clues prefer retrieved names, reject marketing certainty and warn about mismatches", () => {
  const fake = sensoryFit({ name: "甲", category: "其他", reason: "安静少噪的森林公园茶室" }, [
    "自然气息",
    "喜欢茶香",
  ]);
  assert.equal(fake.matched.length, 0);
  assert.match(sensoryFit({ name: "龙井茶室", category: "茶馆" }, ["喜欢茶香"]).cue, /茶/);
  assert.ok(sensoryFit({ name: "夜市", category: "演出" }, ["安静少噪"]).warning);
});

import { dayStyleCommand, styleInMessage } from "./agent/day-style.ts";
test("day style uses the destination date, distinguishes a display request from a mixed instruction and cannot change past days", () => {
  const rows = [row("13:15", "park"), row("09:00", "temple", { date: "2027-05-09" })],
    j = journey(rows);
  assert.equal(dayStyleCommand(j, "我今天想当P人", new Date(now)).action.style, "flexible");
  assert.equal(dayStyleCommand(j, "明天我想当J人", new Date(now)).action.date, "2027-05-09");
  assert.equal(dayStyleCommand(j, "今天随走随看，删掉公园", new Date(now)), undefined);
  assert.equal(dayStyleCommand(j, "第一天切换成P人", new Date(now + 86400000)).action, undefined);
  assert.equal(styleInMessage("我不是P人"), undefined);
  assert.equal(styleInMessage("我是J人，同行是P人"), undefined);
});

test("first transfers cannot start before the destination arrival buffer, including overnight", () => {
  const trip = { ...base, companion: { arrival: { date, time: "23:50", buffer: 45 } } };
  const first = row("00:45", "station", { date: "2027-05-09" });
  const clock = { date, time: "10:00" };
  const window = transferWindow([first], first, clock, trip);
  assert.equal(window.available, 10);
  assert.ok(
    routeChoices(fact, {}, window.available).every((c) => c.blockers.some((s) => s.includes("还差"))),
  );
  assert.equal(transferWindow([first], first, { date: first.date, time: "00:40" }, trip).available, 5);
  const previous = row("00:37", "stop", { date: first.date, durationMin: 6 });
  assert.equal(transferWindow([previous, first], first, clock, trip).available, 2);
});

test("spoken walking limits handle kilometres, narrow access and mixed requests without relaxing saved constraints", () => {
  const parse = (text, maxWalk) => mobilityRules({ maxWalk }, [], text);
  assert.equal(parse("我有点走不动了，最多再走半公里，不想打车").maxWalk, 500);
  assert.equal(parse("接驳步行最好不要超过０.３公里").maxWalk, 300);
  assert.equal(parse("最多走 1 km，这段只能走 40 米").maxWalk, 40);
  assert.equal(parse("上限是1公里", 200).maxWalk, 200);
  assert.equal(parse("今天已经走了 1.2 公里了").maxWalk, undefined);
  assert.ok(parse("脚疼，站不久").traits.includes("seated"));
  assert.ok(parse("脚疼，站不久").traits.includes("lessWalk"));
  assert.ok(routeChoices(fact, parse("这段步行最多 0 米")).length === 0);
});

test("the adjustment window honours the same arrival allowance as initial planning and route comparison", () => {
  const arrival = { date, time: "23:50", buffer: 45 };
  const trip = journey([row("01:15", "hotel", { date: "2027-05-09" })], { arrival });
  assert.equal(adjustmentScope(trip, new Date(now)).fromTime, "00:35");
  assert.equal(adjustmentScope(trip, new Date("2027-05-08T17:05:00Z")).fromTime, "01:05");
});
test("local day commands work across all thirty days and mention only upcoming commitments", () => {
  const rows = Array.from({ length: 30 }, (_, i) =>
    row("14:00", "stop-" + i, {
      date: new Date(now + i * 86400000).toISOString().slice(0, 10),
      fixed: true,
    }),
  );
  const plan = journey(rows);
  for (const [label, index] of [
    ["第一天", 0],
    ["第十天", 9],
    ["第十八天", 17],
    ["第20天", 19],
    ["第三十天", 29],
  ]) {
    const answer = dayStyleCommand(plan, label + "想当P人", new Date(now));
    assert.equal(answer.action.date, rows[index].date);
    assert.ok(answer.reply.includes(rows[index].name));
  }
  rows[0].progress = { state: "completed" };
  assert.doesNotMatch(dayStyleCommand(plan, "今天当P人", new Date(now)).reply, /stop-0/);
});

test("the itinerary tab uses the selected day without carrying an in-progress stop across dates", () => {
  const tomorrow = "2027-05-09";
  const trip = journey(
    [
      row("11:30", "tea", { progress: { state: "in_progress" } }),
      row("13:00", "west-lake"),
      row("09:00", "market", { date: tomorrow }),
      row("13:00", "museum", { date: tomorrow }),
      row("17:00", "sunset", { date: tomorrow, fixed: true }),
    ],
    { days: { [tomorrow]: "flexible" } },
    "structured",
  );
  assert.equal(readDay(trip, now).current.id, "tea");
  const view = readDay(trip, now, tomorrow);
  assert.equal(view.current, undefined);
  assert.deepEqual(
    view.main.map((i) => i.id),
    ["market", "sunset"],
  );
  assert.deepEqual(
    view.pool.map((i) => i.id),
    ["museum"],
  );
  assert.deepEqual(
    readDay(trip, now + 2 * 86400000, tomorrow).missed.map((i) => i.id),
    ["market", "museum", "sunset"],
  );
});

test("transport intentions appear only while unverified and allowed, without an inferred departure",()=>{
  const item = {move:{mode:"taxi",basis:"unverified",minutes:12}};
  assert.equal(proposedMove(item),"taxi");
  assert.equal(proposedMove(item,{avoid:["taxi"]}),null);
  assert.equal(departureFor([item],item,Date.now()),null);
  assert.equal(proposedMove({move:{mode:"walk",basis:"amap"}}),null);
  assert.equal(proposedMove({move:{mode:"none",basis:"unverified"}}),null);
});

test("route cards reflect personal priorities without promising access or seats", () => {
  const tired=travelRules({},[],undefined,"",{fatigue:4,tags:["want_quiet"]});
  assert.match(travelFocus(tired),/少走.*怕挤/);
  assert.match(routeTip("taxi",tired),/下车/);
  assert.match(routeTip("transit",tired),/座位待确认/);
  assert.match(travelFocus({...tired,maxWalk:300}),/300 米/);
  assert.match(travelFocus({traits:["stepFree","lessWalk"]}),/无台阶.*核实/);
  assert.match(travelFocus({traits:["seated"]}),/久站/);
  const fact={taxiMinutes:11,transitMinutes:22,taxiCostCny:18,transitCostCny:2,transitWalkMeters:550};
  assert.match(routeTip("taxi",{},routeChoices(fact,{})),/¥16/);
  assert.doesNotMatch(routeTip("taxi",{},routeChoices(fact,{maxWalk:500})),/¥/);
  assert.doesNotMatch(routeTip("taxi",{},routeChoices({...fact,transitCostCny:undefined},{})),/¥/);
});

test("travel questions carry the public stop, time and mode, even when a lookup fails", () => {
  const stop = { name: "茶叶博物馆", time: "15:30", address: "私人门牌", note: "私人备注" };
  for (const [mode, detail] of [["walk", /歇/], ["taxi", /等车/], ["transit", /换乘/]]) {
    const { label, prompt } = routeQuestion(stop, mode);
    assert.match(label, detail);
    assert.match(prompt, detail);
    assert.match(prompt, /15:30.*茶叶博物馆.*保留必去和预约/);
    assert.doesNotMatch(prompt, /私人|¥/);
  }
});
test("a blocked mode never gets requested again in a prepared question", () => {
  const stop = { name: "西湖", time: "17:30" };
  assert.match(routeQuestion(stop, "walk", true).prompt, /按出行偏好换/);
  assert.doesNotMatch(routeQuestion(stop, "taxi", true).prompt, /打车|等车/);
  assert.doesNotMatch(routeQuestion(stop, "transit", true).prompt, /公共交通/);
});

test("a direct bus prompts for station access, not fewer transfers or a guessed distance", () => {
  const stop = { name: "西湖", time: "10:30" };
  const direct = routeQuestion(stop, "transit", false, { transfers: 0, walking: 420 });
  assert.match(direct.prompt, /直达.*420 米.*进出站/);
  assert.doesNotMatch(direct.label, /换乘/);
  const unknown = routeQuestion(stop, "transit", false, { transfers: 0 });
  assert.doesNotMatch(unknown.prompt, /[0-9]+ 米|换乘/);
  const blocked = routeQuestion(stop, "transit", true, { transfers: 0, walking: 420 });
  assert.doesNotMatch(blocked.prompt, /420|直达/);
});

test("local tips stay with the selected mode and never nudge a non-taxi traveller to ask a driver", () => {
  for (const [city, stop] of [["重庆", "洪崖洞"], ["杭州", "灵隐寺"], ["桐乡", "乌镇"], ["成都", "机场"]]) {
    for (const mode of [undefined, "transit", "walk"]) {
      const tip = localTravelTip(city, stop, mode);
      assert.doesNotMatch(tip.title + tip.note, /司机|打车|下客|下车/);
    }
  }
  assert.match(localTravelTip("重庆", "洪崖洞", "walk").note, /爬坡.*电梯/);
  assert.match(localTravelTip("重庆", "洪崖洞", "transit").note, /出口.*电梯/);
  assert.match(localTravelTip("重庆", "洪崖洞", "taxi").note, /司机.*同一层/);
  assert.match(localTravelTip("杭州", "西湖", "taxi").note, /下客点/);
});
