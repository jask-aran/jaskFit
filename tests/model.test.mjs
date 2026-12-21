import { test } from "node:test";
import assert from "node:assert/strict";
import { readEvent, readGoal, readSettings } from "../src/domain/codec.ts";
import { DEFAULT_SETTINGS } from "../src/domain/types.ts";

const T = Date.UTC(2026, 11, 22, 8);
const goal = { id: "g1", kind: "goal", at: T, from: "2026-12-22", kcal: 2800, split: { p: 30, c: 45, f: 25 } };

test("goals saved before periods still read unchanged", () => {
  assert.deepEqual(readGoal(goal), { ...goal, baseline: undefined });
});

test("a goal period keeps its phase, pace, strength, lifts, sessions and links", () => {
  const g = readGoal({ ...goal, targetKg: 82, targetDate: "2027-04-01", baseline: { kg: 80, maintenance: 2626, strength: 100 },
    phase: "gain", pacePct: 0.25, path: "percent", strength: { kind: "grow", pctPerMonth: 2.4 },
    lifts: [{ exercise: "Bench press, barbell", kg: 100, reps: 5, by: "2027-04-01" }], sessionsPerWeek: 4, revises: "g0", after: "g0" });
  assert.equal(g.phase, "gain"); assert.equal(g.pacePct, 0.25); assert.deepEqual(g.strength, { kind: "grow", pctPerMonth: 2.4 });
  assert.equal(g.lifts[0].kg, 100); assert.equal(g.sessionsPerWeek, 4); assert.equal(g.baseline.strength, 100); assert.equal(g.after, "g0");
  assert.equal(readGoal({ ...goal, strength: { kind: "hold", bandPct: 3 } }).strength.bandPct, 3);
});

test("a bad period field refuses the goal instead of dropping it", () => {
  assert.throws(() => readGoal({ ...goal, phase: "bulk" }));
  assert.throws(() => readGoal({ ...goal, strength: { kind: "grow" } }));
  assert.throws(() => readGoal({ ...goal, until: "soon" }));
  assert.throws(() => readGoal({ ...goal, pacePct: 9 }));
});

test("weigh-ins keep their context; older ones have none", () => {
  const w = { id: "w1", kind: "weigh", at: T, kg: 80.2, photos: [] };
  assert.equal(readEvent(w).context, undefined);
  assert.equal(readEvent({ ...w, context: "bed" }).context, "bed");
  assert.throws(() => readEvent({ ...w, context: "noon" }));
});

test("settings keep body fat source, readings, waist, wake time and the nudge", () => {
  const s = readSettings({ ...DEFAULT_SETTINGS, bodyFat: 15, bodyFatSource: "guide", waistCm: 84, wakeTime: "06:45",
    weighNudge: { on: true, time: "07:00" }, bodyFatReadings: [{ at: T, pct: 14.2, method: "dexa" }] });
  assert.equal(s.bodyFatSource, "guide"); assert.equal(s.waistCm, 84); assert.equal(s.wakeTime, "06:45");
  assert.deepEqual(s.weighNudge, { on: true, time: "07:00" }); assert.equal(s.bodyFatReadings[0].method, "dexa");
  assert.throws(() => readSettings({ ...DEFAULT_SETTINGS, wakeTime: "25:00" }));
  assert.equal(readSettings(DEFAULT_SETTINGS).weighNudge, undefined);
});
