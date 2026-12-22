import test from "node:test";
import assert from "node:assert/strict";
import { readBackup, readCustomExercise, readEvent, readPreset, readSettings } from "../src/domain/codec.ts";
import { withExtras } from "../src/domain/catalog.ts";
import { fmtPair, setFromRow } from "../src/domain/training.ts";
import { session } from "../src/domain/progress.ts";

const split = { p: 30, c: 40, f: 30 }, future = { shiny: [1, { a: 2 }] };
test("fields from a newer version survive reading events, goals, sets, settings and saved workouts", () => {
  const at = Date.UTC(2027, 0, 5), set = { id: "s", exercise: "Row", kind: "strength", reps: 5, loadKg: 60, ...future };
  const rows = [{ id: "a", kind: "weigh", at, kg: 80, photos: [] }, { id: "b", kind: "discard", at, cookId: "c", g: 5 }, { id: "c", kind: "intakeStatus", at, status: "partial" },
    { id: "d", kind: "goal", at, from: "2027-01-05", kcal: 2000, split }, { id: "e", kind: "workout", at, name: "W", activeMs: 1000, status: "completed", endedAt: at + 2000, sets: [set] }, { id: "f", kind: "meal", at, items: [] }];
  for (const e of rows) assert.deepEqual(readEvent({ ...e, ...future }).shiny, future.shiny, e.kind);
  assert.deepEqual(readEvent(rows[4]).sets[0].shiny, future.shiny);
  assert.deepEqual(readSettings({ ...future }).shiny, future.shiny);
  assert.deepEqual(readPreset({ id: "p", name: "P", exercises: [], ...future }).shiny, future.shiny);
  // And through a backup and back.
  assert.deepEqual(readBackup(JSON.parse(JSON.stringify(readBackup({ version: 1, events: [{ ...rows[0], ...future }] })))).events[0].shiny, future.shiny);
});
test("old field names are read, not carried along as unknown", () => {
  const m = readEvent({ id: "m", kind: "meal", at: 1, name: "Oats", per100: { kcal: 380, p: 13, c: 67, f: 7 }, g: 50, foodId: "f1" });
  assert.deepEqual(Object.keys(m).sort(), ["at", "id", "items", "kind"]);
  assert.equal(Object.hasOwn(readEvent({ id: "w", kind: "weigh", at: 1, kg: 80, photos: [], warm: undefined }), "warm"), false);
});
test("rest times are read from settings and refused when they make no sense", () => {
  assert.deepEqual(readSettings({ rest: { "bench press, barbell": 150 } }).rest, { "bench press, barbell": 150 });
  assert.throws(() => readSettings({ rest: { x: -1 } }), /rest time/);
});
test("your own exercise keeps its equipment, grip and what it records", () => {
  const mine = readCustomExercise({ id: "x", name: "Wall sit", part: "legs", equip: "machine", gear: "Smith", grip: "Wide", tracks: "time", createdAt: 1 });
  const { variant } = withExtras(undefined, [mine]).variant("Wall sit");
  assert.deepEqual([variant.label, variant.gear, variant.grip, variant.tracks], ["Smith", "Smith", "Wide", "time"]);
  assert.equal(readCustomExercise({ ...mine, tracks: "telepathy" }).tracks, undefined);
});
test("holds and reps-only sets have no weight", () => {
  const hold = setFromRow({ id: "s", reps: 45, kg: 20 }, "Wall sit", false, "time");
  assert.equal(hold.loadKg, 0); assert.equal(fmtPair(hold, "time"), "45 s"); assert.equal(fmtPair(hold, "reps"), "45 reps");
  assert.equal(setFromRow({ id: "s" }, "Wall sit", false, "time"), "Add the seconds first");
  assert.equal(session("w", 0, [hold]).most, 45); assert.equal(session("w", 0, [hold]).e1rm, undefined);
});
