import assert from "node:assert/strict";
import { test } from "node:test";
import { createDiary, remainingAfterMeal, dayView, rangeView, goalHistory, energyHistory, trend, weighIns,
  gramsFromSplit, PRESETS, MAX_WEEKLY_CHANGE } from "../src/domain/calc.ts";
import { HOLD_PCT, adjustMacro, asWeightGoal, endOn, moveMacroBoundary, openGoal, projectGoal, signedPace, withPace } from "../src/machines/goal.ts";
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

test("a fixed deadline survives changes of weight and a round trip through the editor", async () => {
  const store = await localStore();
  const reading = { ...weigh(0, 80), photos: ["photo-id"] };
  await store.putEvents([goal, reading]);
  const base = energyHistory(store.state.events, store.state.settings)(day(0));
  const editor = openGoal(store.state.events, at(0, 15), base);
  const preview = patch => projectGoal({ ...editor.initial, ...patch }, day(0), base, store.state.settings);
  assert.equal(editor.initial.currentKg, 80);
  assert.deepEqual(editor.initial.schedule, { kind: "date", date: day(70) });
  assert.equal(preview({}).date, day(70));
  assert.equal(preview({ targetKg: 77, currentKg: 81.5 }).date, day(70));
  assert.equal(preview({ schedule: { kind: "rate", percent: 0.5 } }).date, day(88));
  assert.equal(preview({ targetKg: 79.8, schedule: { kind: "rate", percent: 1 } }).date, day(7));
  assert.equal(preview({ targetKg: 80.1 }).byDate, false);
  assert.ok(preview({ targetKg: 85 }).pace > 0);
  assert.ok(preview({ targetKg: 75 }).pace < 0);
  for (const patch of [{ currentKg: 0 }, { currentKg: NaN }, { targetKg: undefined }, { targetKg: -1 },
    { schedule: { kind: "date", date: "2026-02-31" } }, { schedule: { kind: "date", date: day(6) } },
    { schedule: { kind: "rate", percent: 0 } }, { mode: "byIntake", intake: undefined }]) {
    const result = preview(patch);
    assert.equal(result.valid, false);
    assert.ok(Number.isFinite(result.kcal) && Number.isFinite(result.weeks) && Number.isFinite(result.rate));
  }
  const submit = editor.build({ ...editor.initial, currentKg: 81, targetKg: 77 }, base, store.state.settings);
  await store.saveGoal(submit);
  await store.startStore();
  const saved = dayView(store.state.events, day(0));
  assert.equal(saved.goal.targetDate, day(70));
  assert.equal(saved.goal.baseline.kg, 81);
  assert.equal(saved.goal.id, goal.id);
  assert.equal(saved.weigh.at, reading.at);
  assert.equal(saved.weigh.kg, 81);
  assert.deepEqual(saved.weigh.photos, ["photo-id"]);
  assert.equal(store.state.events.length, 2);
});

test("an estimate alone never creates an observation or a stored goal baseline", async () => {
  const store = await localStore();
  const estimate = energyHistory([], DEFAULT_SETTINGS)(day(0));
  const editor = openGoal([], at(0), estimate);
  assert.equal(editor.initial.currentKg, undefined);
  assert.throws(() => editor.build(editor.initial, estimate, DEFAULT_SETTINGS), /Incomplete/);
  const manual = { ...editor.initial, mode: "byIntake", intake: 2000 };
  await store.saveGoal(editor.build(manual, estimate, DEFAULT_SETTINGS));
  assert.equal(store.state.events.length, 1);
  assert.equal(store.state.events[0].baseline, undefined);
  assert.equal(store.state.events[0].targetKg, undefined);
  await assert.rejects(store.saveGoal(editor.build({ ...manual, intake: 2250 }, estimate, DEFAULT_SETTINGS)), /goal has changed/);
  assert.equal(store.state.events[0].kcal, 2000);
});

test("a newer reading blocks the entire goal edit and an unchanged reading is never logged twice", async () => {
  const store = await localStore();
  const logs = [weigh(0, 80), weigh(1, 81)];
  await store.putEvents(logs);
  const estimate = energyHistory(logs, DEFAULT_SETTINGS)(day(2));
  const editor = openGoal(store.state.events, at(2), estimate);
  assert.equal(editor.initial.currentKg, 81);
  assert.notEqual(estimate.kg, editor.initial.currentKg);
  const next = editor.build(editor.initial, estimate, DEFAULT_SETTINGS);
  assert.equal(next.reading, undefined);
  await store.putEvent(weigh(2, 79));
  await assert.rejects(store.saveGoal(next), /weigh-in has changed/);
  assert.equal(store.state.events.length, 3);
  assert.equal(dayView(store.state.events, day(2)).goal, undefined);
});

test("macro adjustments preserve the total and avoid negative shares at boundaries", () => {
  for (const start of [...Object.values(PRESETS), { p: 0, c: 0, f: 100 }]) {
    for (const delta of [-200, -5, 5, 200]) {
      const splits = ["p", "c", "f"].map(key => adjustMacro(start, key, delta));
      for (const index of [0, 1]) splits.push(moveMacroBoundary(start, index, delta));
      for (const split of splits) {
        assert.equal(split.p + split.c + split.f, 100);
        assert.ok(Object.values(split).every(value => value >= 0));
      }
    }
  }
});

test("the pace holds your weight or your date, and covers losing, holding and gaining", () => {
  const from = "2027-01-01", est = { kg: 80, kcal: 2600, confidence: 1 }, P = { sex: "m", age: 30, heightCm: 180, activity: 1.375 };
  const see = f => projectGoal(f, from, est, P), split = { p: 30, c: 40, f: 30 };
  let f = { mode: "byDate", currentKg: 80, targetKg: 76, schedule: { kind: "date", date: "2027-02-26" }, split };
  assert.ok(Math.abs(signedPace(f, see(f)) - -0.625) < 1e-9);
  f = { ...f, ...withPace(f, see(f), -1, from, "weight") };
  assert.equal(f.targetKg, 76); assert.equal(see(f).date, "2027-02-05"); assert.equal(signedPace(f, see(f)), -1);
  // A held weight never moves, however far the bar is dragged; the pace stops short of maintenance.
  for (const pct of [-0.5, 0, 0.8]) { const g = { ...f, ...withPace(f, see(f), pct, from, "weight") }; assert.equal(g.targetKg, 76); assert.ok(signedPace(g, see(g)) <= -HOLD_PCT); }
  // A held date lets the weight cross over.
  const g = { ...f, ...withPace(f, see(f), 0.5, from, "date") };
  assert.equal(g.targetKg, 82); assert.equal(see(g).date, "2027-02-05"); assert.ok(signedPace(g, see(g)) > 0);
  const h = { ...f, ...withPace(f, see(f), 0, from, "date") };
  assert.equal(h.targetKg, 80); assert.equal(see(h).byDate, false); assert.equal(signedPace(h, see(h)), 0); assert.equal(endOn(h, see(h), from), "2027-02-05"); assert.equal(see(h).kcal, 2600);
});
test("a fixed-intake goal opens as the weight it leads to", () => {
  const from = "2027-01-01", est = { kg: 80, kcal: 2600, confidence: 1 }, P = { sex: "m", age: 30, heightCm: 180, activity: 1.375 };
  const old = { mode: "byIntake", currentKg: 80, intake: 2050, schedule: { kind: "rate", percent: 0.75 }, split: { p: 30, c: 40, f: 30 } };
  const f = asWeightGoal(old, projectGoal(old, from, est, P), from), now = projectGoal(f, from, est, P);
  assert.equal(f.mode, "byDate"); assert.equal(f.targetKg, 74); assert.ok(Math.abs(now.kcal - 2050) < 15);
});
test("a weight older than two weeks is asked for again, and saved even if it's the same", () => {
  const at = new Date(2027, 1, 1, 9).getTime(), old = { id: "w", kind: "weigh", at: at - 30 * 864e5, kg: 80, photos: [] }, est = { kg: 80, kcal: 2600, confidence: 1 };
  const e = openGoal([old], at, est); assert.equal(e.initial.currentKg, undefined);
  const P = { sex: "m", age: 30, heightCm: 180, activity: 1.375 };
  assert.equal(e.build({ ...e.initial, currentKg: 80 }, est, P).reading.kg, 80);
});
test("a maintenance period reopens as holding a weight until its date", () => {
  const at = new Date(2027, 0, 10, 9).getTime();
  const goal = { id: "g", kind: "goal", at: at - 5 * 864e5, from: "2027-01-05", kcal: 2600, split: { p: 30, c: 40, f: 30 }, phase: "maintain", until: "2027-03-30" };
  const { initial } = openGoal([goal], at, { kg: 80, kcal: 2600, confidence: 1 });
  assert.equal(initial.mode, "byDate"); assert.equal(initial.targetKg, 80); assert.deepEqual(initial.schedule, { kind: "date", date: "2027-03-30" });
});
