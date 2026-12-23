import { test } from "node:test";
import assert from "node:assert/strict";
import { lately, session } from "../src/domain/progress.ts";

const DAY = 864e5, T = Date.UTC(2026, 11, 20, 9);
const lift = (daysAgo, loadKg, reps = 1) => session("w" + daysAgo, T - daysAgo * DAY, [{ id: "s", kind: "strength", exercise: "Bench press, barbell", loadKg, reps }]);

test("the figure is the best of the latest week, so a light day isn't a loss", () => {
  const l = lately([lift(35, 95), lift(30, 90), lift(4, 100), lift(0, 70)]);
  assert.equal(l.unit, "kg"); assert.equal(l.now, 100);
  assert.deepEqual(l.change, { by: 5, days: 30 });
});
test("a real drop shows as one", () => assert.deepEqual(lately([lift(28, 100), lift(0, 92)]).change, { by: -8, days: 28 }));
test("under a month it's against the first session, and under a week there's no change to give", () => {
  assert.deepEqual(lately([lift(14, 80), lift(0, 84)]).change, { by: 4, days: 14 });
  assert.equal(lately([lift(5, 80), lift(0, 84)]).change, undefined);
  assert.equal(lately([lift(0, 84)]).now, 84);
  assert.equal(lately([]), undefined);
});
test("without a weight it's reps, and a run is its distance", () => {
  assert.deepEqual([lately([lift(0, 0, 12)]).unit, lately([lift(0, 0, 12)]).now], ["reps", 12]);
  const run = session("r", T, [{ id: "r", kind: "cardio", exercise: "Run", durationSec: 1800, distanceM: 5200 }]);
  assert.deepEqual([lately([run]).unit, lately([run]).now], ["km", 5.2]);
});
