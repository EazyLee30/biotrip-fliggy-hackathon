import test from "node:test";
import assert from "node:assert/strict";
import { compactDifferences, adjustmentDifferences, describeChoice } from "./preview.ts";
const stop = {
  id: "walk",
  date: "2026-10-19",
  time: "15:00",
  name: "湖边散步",
  detail: "慢慢走",
  fixed: false,
  durationMin: 60,
};
test("preview separates additions, removals and transport changes without inventing benefits", () => {
  const reservation = { ...stop, id: "booking", time: "17:00", name: "茶馆预约", fixed: true };
  const removed = { ...stop, id: "extra", time: "19:00" };
  const before = [stop, reservation, removed];
  const after = [
    { ...stop, move: { mode: "taxi", minutes: 12, basis: "amap" } },
    reservation,
    { ...stop, id: "rest", name: "坐下休息", durationMin: 20 },
  ];
  const diff = adjustmentDifferences(before, after);
  assert.deepEqual(
    diff.map((d) => [d.id, d.kind]),
    [
      ["walk", "changed"],
      ["extra", "removed"],
      ["rest", "added"],
    ],
  );
  assert.match(diff[0].after, /打车 12 分钟/);
  assert.equal(diff[1].after, null);
  assert.equal(diff[2].before, null);
  assert.equal(before[0].move, undefined);
  assert.deepEqual(adjustmentDifferences(before, before), []);
});

test("a transport-only selection cannot promise a rest stop, and unverified modes read as intentions", () => {
  const ride = {
    title: "看看公共交通",
    reason: "步行和换乘待核实。",
    angle: "mobility",
    templates: [{ type: "swap_move", mode: "transit", basis: "unverified" }],
  };
  const pause = {
    title: "坐下歇一会儿",
    reason: "原地休息。",
    angle: "pace",
    templates: [{ type: "add_stop", kind: "rest" }],
  };
  const one = describeChoice([ride]);
  assert.equal(one.title, ride.title);
  assert.equal(one.subtitle, ride.reason);
  assert.equal(one.routePending, true);
  const both = describeChoice([ride, pause]);
  assert.match(both.title, /先歇/);
  assert.match(both.subtitle, /公共交通/);
  const diff = adjustmentDifferences([stop], [{ ...stop, move: { mode: "transit", basis: "unverified" } }]);
  assert.match(diff[0].after, /意向，路线待查/);
  const verified = adjustmentDifferences(
    [stop],
    [{ ...stop, move: { mode: "transit", basis: "amap", minutes: 18, allowance: 10, walking: 260 } }],
  );
  assert.match(verified[0].after, /另留 10 分钟 · 步行 260 米/);
});

test("mobile preview shows the shared stop once without hiding a change of date or route", () => {
  const place = {
    ...stop,
    name: "梅家坞 · 一区",
    move: { mode: "transit", minutes: 21, walking: 420, basis: "amap", allowance: 10 },
  };
  const taxi = { ...place, move: { mode: "taxi", basis: "unverified" } };
  const [leg] = compactDifferences([place], [taxi], stop.date);
  assert.equal(leg.heading, "15:00 梅家坞 · 一区 · 60 分钟");
  assert.match(leg.before, /公共交通 21 分钟 · 另留 10 分钟 · 步行 420 米/);
  assert.equal(leg.after, "打车意向，路线待查");
  const [date] = compactDifferences([place], [{ ...taxi, date: "2026-10-20" }], stop.date);
  assert.equal(date.heading, "");
  assert.match(date.after, /2026-10-20 15:00/);
  const [detail] = compactDifferences([stop], [{ ...stop, detail: "早点休息" }], stop.date);
  assert.equal(detail.before, "慢慢走");
  assert.equal(detail.after, "早点休息");
});
