import { test } from "node:test";
import assert from "node:assert/strict";
import { budgetNotice, liveCard, plannedNudges, workoutCard, WORKOUT_ID } from "../src/domain/notify.ts";
import { DEFAULT_SETTINGS } from "../src/domain/types.ts";

const day = (h, m = 0, d = 22) => new Date(2026, 11, d, h, m).getTime();
test("meal nudges come at each window you set and skip meals already logged", () => {
  const meal = { id: "m", kind: "meal", at: day(8), items: [{ id: "i" }] };
  const plan = plannedNudges([meal], DEFAULT_SETTINGS, day(6));
  const today = plan.filter(p => p.at < day(0, 0, 23));
  assert.deepEqual(today.filter(p => p.kind === "meal").map(p => p.title), ["Lunch time", "Dinner time"]);
  assert.equal(today.find(p => p.kind === "weigh").at, day(7, 15));
  const off = plannedNudges([], { ...DEFAULT_SETTINGS, notify: { meals: false }, weighNudge: { on: false } }, day(6));
  assert.equal(off.length, 0);
  const late = plannedNudges([], { ...DEFAULT_SETTINGS, notify: { mealTimes: { Lunch: "13:15" } } }, day(6));
  assert.equal(late.find(p => p.title === "Lunch time").at, day(13, 15));
  const weighed = plannedNudges([{ id: "w", kind: "weigh", at: day(6, 30), kg: 80, photos: [] }], DEFAULT_SETTINGS, day(6, 40));
  assert.ok(!weighed.some(p => p.kind === "weigh" && p.at < day(0, 0, 23)));
  const ids = plan.map(p => p.id); assert.equal(new Set(ids).size, ids.length);
});
test("the budget notice says how much it moved and why, only when it moved", () => {
  const n = budgetNotice([{ date: "2026-12-21", kcal: 2400, reason: "start" }, { date: "2026-12-22", kcal: 2370, reason: "burn" }], "2026-12-22");
  assert.match(n.title, /down to 2,370/); assert.match(n.body, /−30.*burn estimate/);
  const kj = budgetNotice([{ date: "2026-12-21", kcal: 2400, reason: "start" }, { date: "2026-12-22", kcal: 2300, reason: "burn" }], "2026-12-22", k => Math.round(k * 4.184) + " kJ");
  assert.match(kj.title, /9623 kJ/); assert.match(kj.body, /−418 kJ/);
  assert.equal(budgetNotice([{ date: "2026-12-21", kcal: 2400, reason: "start" }, { date: "2026-12-22", kcal: 2400, reason: "burn" }], "2026-12-22"), undefined);
});
test("the workout notification shows what's next and the rest", () => {
  const w = { id: "w", kind: "workout", name: "Push", at: day(17), status: "running", since: day(17), activeMs: 0, sets: [] };
  const c = workoutCard(w, { exercise: "Bench press, barbell", set: 2 }, day(17, 10), day(17, 9));
  assert.equal(c.title, "Push"); assert.match(c.body, /Bench press, barbell, set 2 · Rest until/);
});
test("no dated notification can share the workout's id, in any year", () => {
  for (const y of [2026, 2027, 2029, 2030]) for (const p of plannedNudges([], DEFAULT_SETTINGS, new Date(y, 0, 1, 1).getTime())) assert.ok(p.id > 100000 && p.id !== WORKOUT_ID);
});
test("the live workout says the set to do with its load, counts from when it really started, and holds the clock while paused", () => {
  const w = { id: "w", kind: "workout", name: "Push", at: day(17), status: "running", since: day(17, 20), activeMs: 600000, sets: [] }, next = { move: "Bench press", set: "2", of: 3, load: "60 × 8" };
  const c = liveCard(w, next, 1, 9, { until: 5, total: 90 });
  assert.equal(c.title, "Bench press"); assert.equal(c.text, "Set 2 of 3 · 60 × 8"); assert.equal(c.next, "Bench press · Set 2 of 3 · 60 × 8"); assert.equal(c.since, day(17, 10)); assert.equal(c.restUntil, 5);
  assert.equal(liveCard({ ...w, status: "paused" }, next, 1, 9).since, 0); assert.equal(liveCard(w, undefined, 9, 9).title, "All sets done"); assert.equal(liveCard(w, undefined, 0, 0).text, "No exercises yet");
});
