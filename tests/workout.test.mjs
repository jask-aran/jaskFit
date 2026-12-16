import { test } from "node:test";
import assert from "node:assert/strict";
import { at, day, localStore, meal, weigh } from "./fixtures.mjs";
import { activeDuration, activeWorkout, trainingSummary, exerciseHistory, personalRecords, readWorkout } from "../src/domain/workout.ts";
import { beginWorkout, manualWorkout, transitionWorkout } from "../src/machines/workout.ts";
import { dayView, expenditure } from "../src/domain/calc.ts";
import { DEFAULT_SETTINGS } from "../src/domain/types.ts";

const set = { id: "a", exercise: "Squat", kind: "strength", loadKg: 70, reps: 8, rir: 2 };
const run = { id: "b", exercise: "Run", kind: "cardio", durationSec: 600, distanceM: 1500 };

test("running and paused workouts survive reload, exclude paused time, and count once on completion", async () => {
  const store = await localStore();
  const session = await store.startWorkout("Legs", at(0, 23));
  const act = (action) => store.updateWorkout(session.id, action);
  const read = () => activeWorkout(store.state.events);
  await act({ type: "putSet", set });
  await act({ type: "putSet", set: { ...set, id: "warm", warmup: true, reps: 15 } });
  await act({ type: "notes", text: " Felt good " });
  await store.startStore();
  assert.equal(read().status, "running");
  assert.equal(read().notes, "Felt good");
  await assert.rejects(store.startWorkout("Second session", at(1)), /Only one/);
  await act({ type: "pause", at: at(1, 0) });
  await store.startStore();
  assert.equal(activeDuration(read(), at(1, 2)), 3600000);
  assert.equal(trainingSummary(store.state.events, day(0), day(1)).sessions, 0);
  await act({ type: "resume", at: at(1, 1) });
  await act({ type: "putSet", set: run });
  await act({ type: "finish", at: at(1, 2), reportedKcal: 240 });
  await store.startStore();
  assert.equal(read(), undefined);
  const events = store.state.events;
  assert.equal(dayView(events, day(0)).workouts.length, 1);
  assert.equal(dayView(events, day(1)).workouts.length, 0);
  assert.equal(dayView(events, day(0)).total.kcal, 0);
  assert.deepEqual(trainingSummary(events, day(0), day(0)), {
    sessions: 1, activeMs: 7200000, workingSets: 1, reps: 8, volumeKg: 560,
    cardioSec: 600, distanceM: 1500, reportedKcal: 240, energyReports: 1,
  });
  assert.equal(personalRecords(events, "Squat").mostReps, 8);
  assert.equal(personalRecords(events, "run").furthestM, 1500);
  assert.equal(exerciseHistory(events, " SQUAT ")[0].sets.length, 2);
  await act({ type: "putSet", set: { ...set, loadKg: 75 } });
  assert.equal(trainingSummary(events, day(0), day(0)).volumeKg, 560);
  assert.equal(trainingSummary(store.state.events, day(0), day(0)).volumeKg, 600);
  await store.startStore();
  assert.equal(trainingSummary(store.state.events, day(0), day(0)).volumeKg, 600);
  await act({ type: "removeSet", id: "b" });
  assert.equal(exerciseHistory(events, "Run").length, 1);
  assert.equal(exerciseHistory(store.state.events, "Run").length, 0);
  await assert.rejects(act({ type: "resume", at: at(1, 4) }), /already completed/);
  const log = [weigh(0), meal(0, 2600)];
  assert.deepEqual(expenditure(events.concat(log), DEFAULT_SETTINGS, day(1)), expenditure(log, DEFAULT_SETTINGS, day(1)));
});

test("time transitions reject backwards clocks, duplicate actions and impossible durations", () => {
  const w = beginWorkout("Ride", at(0));
  assert.throws(() => transitionWorkout(w, { type: "resume", at: at(0, 9) }), /paused/);
  assert.throws(() => transitionWorkout(w, { type: "pause", at: at(0, 6) }), /backwards/);
  const paused = transitionWorkout(w, { type: "pause", at: at(0, 8) });
  assert.throws(() => transitionWorkout(paused, { type: "pause", at: at(0, 9) }), /running/);
  const done = transitionWorkout(paused, { type: "finish", at: at(0, 10) });
  assert.equal(done.activeMs, 3600000);
  assert.equal("pausedAt" in done || "since" in done, false);
  assert.throws(() => readWorkout({ ...done, activeMs: 86400000 }), /duration/);
  assert.throws(() => readWorkout({ ...done, sets: [set, set] }), /Duplicate/);
  for (const invalid of [{ ...set, reps: 0 }, { ...set, loadKg: -1 }, { ...set, reps: 2.5 },
    { ...run, distanceM: NaN }, { ...run, durationSec: 0 }, { ...set, kind: "unknown" }]) {
    assert.throws(() => transitionWorkout(w, { type: "putSet", set: invalid }));
  }
});

test("a finished workout can be entered later while a separate clock is running", async () => {
  const store = await localStore();
  const live = await store.startWorkout("Bike", at(4));
  const manual = await store.recordWorkout({ name: "Weights", at: at(0, 23), durationSec: 7200,
    sets: [set, { ...set, exercise: "Front  Squat", loadKg: 60 }, run], reportedKcal: 0, notes: "First week" });
  assert.equal(manual.status, "completed");
  assert.equal(manual.endedAt, at(1, 1));
  assert.equal(new Set(manual.sets.map(s => s.id)).size, 3);
  assert.equal(manualWorkout({ name: "Earlier", durationSec: 90 }, at(0)).at, at(0) - 90000);
  await store.startStore();
  assert.equal(activeWorkout(store.state.events).id, live.id);
  assert.equal(personalRecords(store.state.events, "front squat").heaviestKg, 60);
  const summary = trainingSummary(store.state.events, day(0), day(0));
  assert.equal(summary.volumeKg, 1040);
  assert.equal(summary.energyReports, 1);
  assert.equal(trainingSummary(store.state.events, day(1), day(4)).sessions, 0);
  await assert.rejects(store.cancelWorkout(manual.id), /already completed/);
  await store.cancelWorkout(live.id);
  await assert.rejects(store.cancelWorkout(live.id), /not found/);
  const copy = JSON.parse(store.exportData());
  const clean = await localStore();
  await clean.importData(copy);
  assert.deepEqual(clean.state.events, [manual]);
  assert.equal(activeWorkout(clean.state.events), undefined);
});

test("unknown commands, stale active backups and impossible clocks leave the workout intact", async () => {
  const store = await localStore();
  const live = await store.startWorkout("Walk", at(0));
  const baseline = store.exportData();
  for (const action of [null, { type: "bogus" }, { type: "pause" }, { type: "notes", text: 42 },
    { type: "removeSet" }, { type: "putSet", set: {} }, { type: "finish", at: at(1), reportedKcal: -2 }]) {
    await assert.rejects(store.updateWorkout(live.id, action));
    assert.equal(store.exportData(), baseline);
  }
  for (const bad of [{ ...live, activeMs: 0.5 }, { ...live, pausedAt: at(1) }, { ...live, reportedKcal: 100 }]) {
    await assert.rejects(store.importData({ events: [bad] }), /duration|state/);
  }
  await assert.rejects(store.recordWorkout({ name: "Ride", durationSec: -1 }), /duration/);
  await assert.rejects(store.recordWorkout({ name: "", durationSec: 30 }), /name/);
  assert.throws(() => trainingSummary([], day(1), day(0)), /range/);
  assert.throws(() => trainingSummary([], "2026-02-31", day(0)), /range/);
  const draft = { type: "putSet", set: { ...set } };
  const saving = store.updateWorkout(live.id, draft);
  draft.set.loadKg = 999;
  await saving;
  assert.equal(activeWorkout(store.state.events).sets[0].loadKg, 70);
  const finished = await store.updateWorkout(live.id, { type: "finish", at: at(1) });
  await assert.rejects(store.importData(JSON.parse(baseline)), /reopen/);
  await assert.rejects(store.putEvent(live), /reopen/);
  await store.startStore();
  assert.deepEqual(store.state.events, [finished]);
});
