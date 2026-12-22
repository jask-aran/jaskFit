import test from "node:test";
import assert from "node:assert/strict";
import { CATALOG } from "../src/domain/catalog.ts";
import { readPreset, readSettings } from "../src/domain/codec.ts";
import { findExercise } from "../src/domain/exercises.ts";
import { GROUPS, MAX_SESSION, MAX_SETS, balance, pickLifts, setTargets, setsPerWeek, suggestSplit, trim, weekOf, weekSets, worked } from "../src/domain/program.ts";

const at = (d) => Date.parse(d + "T12:00:00"), today = "2027-03-31";
const done = (day, exercise, n, x = {}) => ({ id: day + exercise, kind: "workout", status: "completed", at: at(day), name: "W", activeMs: 1, endedAt: at(day) + 5, sets: Array.from({ length: n }, (_, i) => ({ id: `${day}${exercise}${i}`, exercise, kind: "strength", reps: 8, loadKg: 50, ...x })) });
const make = (days, rate, focus = [], events = [], fixed) => { const split = suggestSplit(days.length), w = weekOf(days, split).map(q => ({ ...q, lifts: pickLifts(q.slots, events, today, CATALOG, focus) })); return balance(trim(w, setTargets(rate, focus), CATALOG), setTargets(rate, focus), CATALOG, fixed); };

test("a set counts whole for the main muscle and half for the rest", () => {
  assert.deepEqual([...worked("Bench press, barbell", CATALOG)], [["Chest", 1], ["Shoulders", 0.5], ["Triceps", 0.5]]);
  const events = [done("2027-03-30", "Bench press, barbell", 4), done("2027-03-10", "Bench press, barbell", 4), done("2027-03-02", "Bench press, barbell", 9), done("2027-03-29", "Bench press, barbell", 3, { warmup: true })];
  assert.equal(setsPerWeek(events, today, CATALOG).get("Chest"), 2);
});
test("stronger goals and focus muscles ask for more sets, weaker ones no fewer than holding", () => {
  const lo = (rate, focus = []) => setTargets(rate, focus).find(t => t.group === "Chest").lo;
  assert.deepEqual([lo(-4), lo(0), lo(3), lo(0, ["Chest"])], [6, 6, 9, 10]);
});
test("days pick the split, and workouts come round again when there are more days", () => {
  assert.deepEqual([1, 3, 4, 5].map(suggestSplit), ["full", "full", "upper", "ppl"]);
  assert.deepEqual(weekOf([4, 0, 1, 2, 3], "ppl").map(w => [w.name, w.days]), [["Push", [0, 3]], ["Pull", [1, 4]], ["Legs", [2]]]);
  assert.deepEqual(weekOf([], "ppl"), []);
});
test("workouts use the lifts you do, and library ones for the rest", () => {
  const push = weekOf([0], "ppl")[0].slots, events = [done("2027-03-20", "Bench press, dumbbell", 6), done("2027-03-20", "Bench press, barbell", 2)];
  assert.equal(pickLifts(push, events, today, CATALOG)[0], "Bench press, dumbbell");
  assert.equal(pickLifts(push, [done("2026-10-20", "Bench press, dumbbell", 6)], today, CATALOG)[0], "Bench press, barbell");
  for (const split of ["full", "upper", "ppl"]) for (const w of weekOf([0, 1, 2, 3, 4], split)) { const l = pickLifts(w.slots, [], today, CATALOG); assert.equal(l.length, w.slots.length); l.forEach(n => assert.ok(findExercise(n), n)); }
});
test("a holding week of three to six days puts every muscle in its range, inside the caps", () => {
  for (const days of [[0, 2, 4], [0, 1, 3, 4], [0, 1, 2, 3, 4], [0, 1, 2, 3, 4, 5]]) {
    const week = make(days, 0), sums = weekSets(week, CATALOG);
    for (const t of setTargets(0, [])) assert.ok(Math.round(sums.get(t.group)) >= t.lo - 1 && sums.get(t.group) <= t.hi + 3, `${days.length} days, ${t.group}: ${sums.get(t.group)} for ${t.lo}-${t.hi}`);
    for (const w of week) { assert.ok(w.exercises.reduce((n, x) => n + x.sets, 0) <= MAX_SESSION); assert.ok(w.exercises.every(x => x.sets >= 2 && x.sets <= MAX_SETS)); }
  }
});
test("trimming never touches a workout whose lifts you chose", () => {
  const w = weekOf([0, 1, 2, 3, 4], "ppl").map(q => ({ ...q, lifts: pickLifts(q.slots, [], today, CATALOG) })), t = setTargets(0, []);
  assert.ok(trim(w, t, CATALOG).flatMap(q => q.lifts).length < w.flatMap(q => q.lifts).length);
  assert.deepEqual(trim(w, t, CATALOG, () => true), w);
});
test("a focus muscle reaches its higher target from three days a week up", () => {
  for (const days of [[0, 2, 4], [0, 1, 3, 4], [0, 1, 2, 3, 4]]) for (const g of GROUPS) { const n = weekSets(make(days, 0, [g]), CATALOG).get(g), t = setTargets(0, [g]).find(q => q.group === g); assert.ok(n >= t.lo && n <= t.hi + 1, `${days.length} days, ${g}: ${n} for ${t.lo}-${t.hi}`); }
});
test("asking for more strength adds sets, and counts set by hand stay", () => {
  const sum = w => [...weekSets(w, CATALOG).values()].reduce((a, b) => a + b, 0);
  assert.ok(sum(make([0, 1, 3, 4], 4)) > sum(make([0, 1, 3, 4], 0)));
  const fixed = (w, x) => w === "Upper A" && x === "Bench press, barbell" ? 1 : undefined;
  for (const rate of [0, 6]) assert.equal(make([0, 1, 3, 4], rate, [], [], fixed)[0].exercises[0].sets, 1);
  assert.equal(GROUPS.length, 8);
});
test("the plan is read back from settings and saved workouts, and nonsense is refused", () => {
  const training = { days: [3, 0], split: "upper", focus: ["Chest", "Neck"], rate: 1.5 };
  assert.deepEqual(readSettings({ training }).training, { days: [0, 3], split: "upper", focus: ["Chest"], rate: 1.5 });
  assert.throws(() => readSettings({ training: { ...training, days: [7] } })); assert.throws(() => readSettings({ training: { ...training, days: [1, 1] } })); assert.throws(() => readSettings({ training: { ...training, split: "toString" } }));
  const p = { id: "p", name: "Push", exercises: [], days: [0], plan: true }; assert.deepEqual(readPreset(p), p);
});
