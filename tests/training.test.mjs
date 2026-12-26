import { test } from "node:test";
import assert from "node:assert/strict";
import { readWorkout, setTimes } from "../src/domain/workout.ts";
import { LIBRARY, findExercise, sameName } from "../src/domain/exercises.ts";
import {
  bestYet, emptyPlan, exerciseOrder, fill, fmtClock, fmtDur, isCardio, newRows, planFrom, previousFor, rowsFor,
  setFromRow, volume,
} from "../src/domain/training.ts";

const T = Date.UTC(2026, 11, 10, 8);
const done = (id, at, sets) => readWorkout({ id, kind: "workout", name: "Push", at, status: "completed", endedAt: at + 3600e3, activeMs: 3600e3, sets });
const bench = (id, loadKg, reps, extra = {}) => ({ id, exercise: "Bench press, barbell", kind: "strength", loadKg, reps, ...extra });

test("the exercise list has unique names and matches names loosely", () => {
  assert.equal(new Set(LIBRARY.map(e => e.name.toLowerCase())).size, LIBRARY.length);
  assert.ok(sameName("  bench  press, BARBELL", "Bench press, barbell"));
  assert.equal(findExercise("treadmill")?.cardio, true);
  assert.ok(isCardio("Treadmill") && !isCardio("Bench press, barbell"));
});

test("a row becomes a set only when it has what the log needs", () => {
  assert.equal(typeof setFromRow({ id: "a", kg: 60 }, "Bench press, barbell", false), "string");
  assert.equal(typeof setFromRow({ id: "a", kg: 60, reps: 2.5 }, "Bench press, barbell", false), "string");
  assert.deepEqual(setFromRow({ id: "a", reps: 10 }, "Pull-up", false), { id: "a", exercise: "Pull-up", kind: "strength", reps: 10, loadKg: 0 });
  assert.deepEqual(setFromRow({ id: "a", kg: 60, reps: 8, warm: true }, "Bench", false), { id: "a", exercise: "Bench", kind: "strength", reps: 8, loadKg: 60, warmup: true });
  assert.deepEqual(setFromRow({ id: "c", min: 20.5, km: 4.2 }, "Treadmill", true), { id: "c", exercise: "Treadmill", kind: "cardio", durationSec: 1230, distanceM: 4200 });
  assert.equal(typeof setFromRow({ id: "c" }, "Treadmill", true), "string");
});

test("last time comes from the latest finished session before this one, and fills an empty row", () => {
  const events = [done("w1", T, [bench("a", 60, 8)]), done("w2", T + 86400e3, [bench("b", 62.5, 8), bench("c", 62.5, 6)])];
  const prev = previousFor(events, "bench press, barbell", T + 2 * 86400e3);
  assert.equal(prev.length, 2);
  assert.equal(prev[0].loadKg, 62.5);
  assert.deepEqual(previousFor(events, "Bench press, barbell", T + 1), [bench("a", 60, 8)]);
  assert.equal(previousFor(events, "Bench press, barbell", T), undefined);
  assert.deepEqual(fill({ id: "r", reps: 5 }, prev[0]), { id: "r", kg: 62.5, reps: 5 });
  assert.equal(newRows(prev).length, 2);
  assert.equal(newRows(undefined).length, 3);
});

test("rows show the plan, then any saved set the plan doesn't know", () => {
  const w = readWorkout({ id: "w", kind: "workout", name: "Push", at: T, status: "running", since: T, activeMs: 0, sets: [bench("s1", 60, 8)] });
  const plan = emptyPlan();
  assert.deepEqual(exerciseOrder(w, plan), ["Bench press, barbell"]);
  assert.deepEqual(rowsFor(w, plan, "Bench press, barbell"), [{ id: "s1", kg: 60, reps: 8 }]);
  plan.ex = ["Squat, barbell"]; plan.rows["Squat, barbell"] = [{ id: "q" }];
  assert.deepEqual(exerciseOrder(w, plan), ["Squat, barbell", "Bench press, barbell"]);
  assert.deepEqual(rowsFor(w, plan, "squat, barbell"), [{ id: "q" }]);
});

test("doing a workout again copies its exercises and numbers with new ids, nothing ticked", () => {
  const old = done("w1", T, [bench("a", 60, 8, { warmup: true }), bench("b", 80, 5), { id: "t", exercise: "Treadmill", kind: "cardio", durationSec: 600 }]);
  const plan = planFrom(old);
  assert.deepEqual(plan.ex, ["Bench press, barbell", "Treadmill"]);
  assert.deepEqual(plan.rows["Bench press, barbell"].map(({ id, ...r }) => r), [{ kg: 60, reps: 8, warm: true }, { kg: 80, reps: 5 }]);
  assert.ok(plan.rows["Bench press, barbell"].every(r => !["a", "b"].includes(r.id)));
  assert.deepEqual(plan.rows.Treadmill.map(({ id, ...r }) => r), [{ min: 10 }]);
});

test("volume leaves out warm-ups; best yet needs an earlier session to beat", () => {
  const first = done("w1", T, [bench("a", 40, 10, { warmup: true }), bench("b", 80, 5)]);
  assert.equal(volume(first), 400);
  assert.equal(bestYet([first], first, "Bench press, barbell"), false);
  const second = done("w2", T + 86400e3, [bench("c", 82.5, 5)]);
  assert.equal(bestYet([first, second], second, "Bench press, barbell"), true);
  const third = done("w3", T + 2 * 86400e3, [bench("d", 80, 5)]);
  assert.equal(bestYet([first, second, third], third, "Bench press, barbell"), false);
});

test("clock and duration read like a stopwatch", () => {
  assert.equal(fmtClock(65e3), "1:05");
  assert.equal(fmtClock(3725e3), "1:02:05");
  assert.equal(fmtDur(45 * 60e3), "45 min");
  assert.equal(fmtDur(75 * 60e3), "1 h 15");
});

test("an exercise can come twice: each block keeps its own sets", async () => {
  const { exerciseOrder, rowsFor, nextBlock, blockName, emptyPlan } = await import("../src/domain/training.ts");
  const set = (id, kg) => ({ id, exercise: "Bench press, barbell", kind: "strength", reps: 8, loadKg: kg });
  const w = { id: "w", kind: "workout", name: "W", at: 0, status: "running", sets: [set("a", 60), set("b", 50), set("c", 40)] };
  const plan = emptyPlan();
  plan.ex = ["Bench press, barbell", nextBlock(["Bench press, barbell"], "Bench press, barbell")];
  plan.rows[plan.ex[0]] = [{ id: "a" }];
  plan.rows[plan.ex[1]] = [{ id: "b" }];
  assert.equal(plan.ex[1], "Bench press, barbell #2");
  assert.equal(blockName(plan.ex[1]), "Bench press, barbell");
  assert.deepEqual(exerciseOrder(w, plan), plan.ex);
  // The first block takes the set no block holds; the second keeps only its own.
  assert.deepEqual(rowsFor(w, plan, plan.ex[0]).map(r => r.id), ["a", "c"]);
  assert.deepEqual(rowsFor(w, plan, plan.ex[1]).map(r => r.id), ["b"]);
});

test("a finished workout saves as a preset and starts again with the same blocks, numbers and rest", async () => {
  const { presetFrom, planFromPreset, nextBlock } = await import("../src/domain/training.ts");
  const { readPreset } = await import("../src/domain/codec.ts");
  const set = (id, kg) => ({ id, exercise: "Bench press, barbell", kind: "strength", reps: 8, loadKg: kg });
  const w = { id: "w", kind: "workout", name: "Push", at: 0, status: "running", since: 0, activeMs: 0, sets: [set("a", 60), set("b", 50)] };
  const plan = emptyPlan();
  plan.ex = ["Bench press, barbell", nextBlock(["Bench press, barbell"], "Bench press, barbell"), "Dip"];
  plan.rows[plan.ex[0]] = [{ id: "a" }, { id: "x", kg: 70 }]; // x was never ticked: not in the preset
  plan.rows[plan.ex[1]] = [{ id: "b" }];
  plan.rows.Dip = [{ id: "d", reps: 10 }]; // nothing done: left out
  plan.rest[plan.ex[1]] = 120;
  const p = readPreset(presetFrom(w, plan, "p1"));
  assert.deepEqual(p, { id: "p1", name: "Push", exercises: [
    { name: "Bench press, barbell", sets: [{ kg: 60, reps: 8 }] },
    { name: "Bench press, barbell", sets: [{ kg: 50, reps: 8 }], rest: 120 },
  ] });
  const again = planFromPreset(p);
  assert.deepEqual(again.ex, ["Bench press, barbell", "Bench press, barbell #2"]);
  assert.deepEqual(again.rows["Bench press, barbell #2"].map(({ id, ...r }) => r), [{ kg: 50, reps: 8 }]);
  assert.equal(again.rest["Bench press, barbell #2"], 120);
  assert.throws(() => readPreset({ id: "p", name: "", exercises: [] }));
});

test("progress: records, rep maxes and the PRs each session set", async () => {
  const { sessions, records, prsIn, doneExercises } = await import("../src/domain/progress.ts");
  const D = 86400e3;
  const w1 = done("w1", T, [bench("a", 60, 8), bench("b", 40, 10, { warmup: true })]);
  const w2 = done("w2", T + D, [bench("c", 70, 5), bench("d", 50, 12)]);
  const w3 = done("w3", T + 2 * D, [bench("e", 60, 8)]);
  const events = [w1, w2, w3];
  const s = sessions(events, "bench press, BARBELL");
  assert.deepEqual(s.map(x => x.workoutId), ["w1", "w2", "w3"]);
  assert.equal(s[0].volume, 480, "a warm-up is not volume");
  const r = records(s);
  assert.equal(r.heaviest.value, 70);
  assert.equal(r.e1rm.workoutId, "w2"); // 70×5 ≈ 81.7 beats 60×8 = 76
  assert.equal(r.volume.workoutId, "w2"); // 350 + 600
  assert.deepEqual(r.repMaxes.map(x => [x.reps, x.value]), [[5, 70], [8, 60], [12, 50]]);
  assert.deepEqual(prsIn(events, w1), [], "a first session has nothing to beat");
  // 5 and 12 reps are new rep counts: nothing to beat, so no rep PR.
  assert.deepEqual(prsIn(events, w2)[0].kinds.sort(), ["e1rm", "heaviest", "volume"]);
  const w4 = done("w4", T + 3 * D, [bench("f", 62.5, 8)]);
  assert.deepEqual(prsIn([...events, w4], w4)[0].kinds, ["reps"], "more weight for 8 reps than ever");
  assert.deepEqual(prsIn(events, w3), [], "matching a record is not a PR");
  assert.deepEqual(doneExercises(events).map(x => x.name), ["Bench press, barbell"]);
});

test("exercise history groups by day: two workouts and two blocks on one day are one entry, sets in order", async () => {
  const { sessions, byDay } = await import("../src/domain/progress.ts");
  const a = done("a", T, [bench("1", 60, 8), bench("2", 60, 8)]);
  const b = done("b", T + 3600e3 * 2, [bench("3", 70, 5)]);
  const c = done("c", T + 86400e3, [bench("4", 65, 6)]);
  const d = byDay(sessions([a, b, c], "Bench press, barbell"));
  assert.deepEqual(d.map(x => x.sets.map(s => s.id)), [["1", "2", "3"], ["4"]]);
  assert.equal(d[0].heaviest, 70);
});

test("a finished workout's plan keeps only ids, and its rows still read the saved figures", async () => {
  const { rowsFor } = await import("../src/domain/training.ts");
  const w = { id: "w", kind: "workout", name: "Evening", at: 1, status: "completed", activeMs: 0, sets: [{ id: "a", exercise: "Squat", kind: "strength", loadKg: 100, reps: 5 }] };
  const [row] = rowsFor(w, { ex: ["Squat"], rows: { Squat: [{ id: "a" }] }, rest: {} }, "Squat");
  assert.deepEqual([row.kg, row.reps], [100, 5]);
  // Something being typed over a logged set is still what shows.
  assert.equal(rowsFor(w, { ex: ["Squat"], rows: { Squat: [{ id: "a", kg: 102 }] }, rest: {} }, "Squat")[0].kg, 102);
});

test("each set takes the time since the tick before it, in whatever order the exercises were done", () => {
  const min = 60e3, at = (id, exercise, m, how = "doneMs") => ({ ...bench(id, 60, 8), exercise, [how]: how === "doneMs" ? m * min : T + m * min });
  const took = (sets, extra = {}) => { const t = setTimes({ ...done("w", T, sets), ...extra }); return Object.fromEntries([...t].map(([id, x]) => [id, x.ms / min])); };
  // Row and bench in turns, listed by exercise.
  assert.deepEqual(took([at("r1", "Row", 3), at("r2", "Row", 9), at("b1", "Bench", 5), at("b2", "Bench", 12)]), { r1: 3, b1: 2, r2: 4, b2: 3 });
  // Before the clock was kept, the time of day does, unless there was a pause in it.
  const old = [at("a", "Row", 3, "doneAt"), at("b", "Row", 7, "doneAt")];
  assert.deepEqual(took(old), { a: 3, b: 4 }); assert.deepEqual(took(old, { activeMs: 50 * min }), {});
  // Added after the workout was over: left out. Never timed: nothing to go by.
  assert.deepEqual(took([at("a", "Row", 3), at("late", "Row", 90, "doneAt")]), { a: 3 }); assert.deepEqual(took([at("a", "Row", 3), bench("x", 60, 8)]), {});
  // Both times survive the log, for cardio too.
  const run = { id: "c", exercise: "Treadmill", kind: "cardio", durationSec: 600, doneAt: T + min, doneMs: min }; assert.deepEqual(done("w", T, [run]).sets[0], run);
});
