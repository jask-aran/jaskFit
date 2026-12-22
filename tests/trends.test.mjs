import test from "node:test";
import assert from "node:assert/strict";
import { byWeekday, goalWeeks, logVsScale, longest, macroDays, weekly, outlook } from "../src/domain/trends.ts";
import { signed } from "../src/ui/charts.ts";

test("a change that rounds to nothing has no direction", () => assert.deepEqual([0.04, -0.04, 0.06, -1].map(v => signed(v)), ["±0.0", "±0.0", "+0.1", "−1.0"]));
test("the outlook averages the scale and your eating, and widens when they disagree", () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ${b}`), o = outlook(-0.4, -0.2);
  near(o.mid, -0.3); near(o.spread, 0.18); near(outlook(-0.4, -0.4).spread, 0.08); near(outlook(-0.4).mid, -0.4);
});
test("goal weeks count down what's left, losing or gaining, and up again after a bad week", () => {
  const kg = { "2027-01-08": 79, "2027-01-15": 79.5, "2027-01-18": 78 };
  assert.deepEqual(goalWeeks(d => kg[d], "2027-01-01", 80, 76, "2027-01-18"), [{ date: "2027-01-01", left: 4 }, { date: "2027-01-08", left: 3 }, { date: "2027-01-15", left: 3.5 }, { date: "2027-01-18", left: 2 }]);
  assert.deepEqual(goalWeeks(() => 81, "2027-01-01", 80, 84, "2027-01-08").map(w => w.left), [4, 3]);
  assert.deepEqual(goalWeeks(() => 75, "2027-01-01", 80, 76, "2027-01-08").map(w => w.left), [4, 0]);
});
test("the log's predicted change counts logged days only", () => {
  const d = logVsScale([{ eaten: 2000, burn: 2770, trend: 80, logged: true }, { eaten: 900, burn: 2770, logged: false }, { eaten: 2000, burn: 2770, trend: 79.5, logged: true }], 7700);
  assert.deepEqual(d.map(q => +q.log.toFixed(3)), [-0.1, -0.1, -0.2]); assert.deepEqual(d.map(q => q.scale), [0, undefined, -0.5]);
});
test("macro days, weekly averages, the longest run and weekday rates", () => {
  const target = { kcal: 2000, p: 100, c: 200, f: 60 }, day = (p, c, f, logged = true) => ({ total: { kcal: 0, p, c, f }, target, logged });
  assert.deepEqual(macroDays([day(90, 180, 70), day(150, 230, 60), day(100, 200, 60, false)]), { p: 2, c: 1, f: 1, of: 2 });
  assert.deepEqual(weekly([10, undefined, 1, 1, 1, 1, 1, 1, 8]), [{ i: 0, v: 10 }, { i: 2, v: 2 }]);
  const h = ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-11"].map((date, i) => ({ date, food: i !== 2, weight: false, training: false }));
  assert.equal(longest(h, "food"), 2); assert.deepEqual(byWeekday(h, "food").slice(0, 3), [1, 1, 0]);
});
