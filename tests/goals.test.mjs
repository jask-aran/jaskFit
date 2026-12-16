import assert from "node:assert/strict";
import { test } from "node:test";
import { createDiary, remainingAfterMeal, dayView, rangeView, goalHistory, energyHistory, trend, weighIns,
  gramsFromSplit, PRESETS, MAX_WEEKLY_CHANGE } from "../src/domain/calc.ts";
import { DEFAULT_SETTINGS } from "../src/domain/types.ts";
import { localStore, meal, weigh, at, day, range } from "./fixtures.mjs";

const fixed = {
  kind: "goal", at: at(0), from: day(0), id: "g", kcal: 1880,
  split: PRESETS.Balanced, baseline: { maintenance: 2430, kg: 80 },
};
const goal = { ...fixed, targetKg: 75, targetDate: day(70) };
const logs = [...range(70, i => meal(i, 2650)), ...range(71, i => weigh(i))];

test("Set my intake is fixed, Weight by date adjusts on weekly boundaries", () => {
  const manual = rangeView([...logs, fixed], day(0), 80);
  assert.ok(manual.every(d => d.target.kcal === 1880));
  const diary = createDiary([...logs, goal]);
  const after = diary.day(day(21));
  assert.notEqual(after.target.kcal, 1880);
  assert.equal(after.goal.kcal, 1880);
  assert.equal(diary.day(day(-1)).target, undefined);
  assert.equal(diary.day(day(0)).target.kcal, 1880);
  for (let i = 1; i < 80; i++) {
    const before = diary.day(day(i - 1)).target.kcal;
    const now = diary.day(day(i)).target;
    if (i % 7 !== 0 || i >= 70) assert.equal(now.kcal, before);
    assert.ok(Math.abs(now.kcal - before) <= MAX_WEEKLY_CHANGE);
    assert.deepEqual(now, { kcal: now.kcal, ...gramsFromSplit(now.kcal, fixed.split) });
  }
  assert.equal(diary.day(day(21)).target.kcal, after.target.kcal);
});

test("a past target ignores later observations and review freezes when evidence stops", () => {
  const partial = logs.filter(e => e.at <= at(21));
  const paused = createDiary([...partial, goal]);
  const target = paused.day(day(21)).target;
  assert.deepEqual(paused.day(day(56)).target, target);
  const events = [goal, ...partial, weigh(24, 101), meal(23, 5000)];
  assert.deepEqual(dayView(events, day(21)).target, target);
  assert.equal(dayView([goal, weigh(1), weigh(22)], day(30)).target.kcal, 1880);
});

test("a new period overrides the old budget and preserves the original pace", () => {
  const next = { ...fixed, id: "next", at: at(28), from: day(28), kcal: 2100 };
  const events = [...logs, next, goal];
  const diary = createDiary(events);
  assert.equal(diary.day(day(27)).goal.id, "g");
  assert.equal(diary.day(day(28)).target.kcal, 2100);
  const history = goalHistory(events, energyHistory(events, DEFAULT_SETTINGS), trend(weighIns(events)));
  assert.equal(history[1].target, -0.5);
  assert.equal(history[1].actual, 0);
  assert.equal(history[1].to, day(28));
});

test("dated budgets use the existing minimum, never escalate into an end-of-period cut", () => {
  const hard = { ...goal, targetDate: day(35), targetKg: 50 };
  const days = rangeView([...logs, hard], day(0), 50);
  assert.ok(days.every(d => d.target.kcal >= 1500));
  assert.equal(days.at(-1).target.kcal, days[28].target.kcal);
});

test("the live diary updates 'Left today' exactly once for a saved meal", async () => {
  const store = await localStore();
  const { diary } = await import("../src/store/derived.ts");
  const logged = meal(0, 400);
  await store.putEvent(fixed);
  await store.putEvent(logged);
  await store.putEvent(meal(0, 300));
  const edit = { ...meal(0, 500), id: logged.id };
  assert.equal(remainingAfterMeal(diary().day(day(0)), edit).kcal, 1080);
  assert.equal(remainingAfterMeal(diary().day(day(1)), edit).kcal, 1380);
  await store.putEvent(edit);
  assert.equal(diary().day(day(0)).total.kcal, 800);
  assert.equal(remainingAfterMeal(diary().day(day(0)), edit).kcal, 1080);
});
