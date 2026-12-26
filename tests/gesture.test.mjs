import { test } from "node:test";
import assert from "node:assert/strict";
import { SWIPE, lockDirection, release, slotFor } from "../src/ui/gesture.ts";
import { emptyPlan, insertAt, moveTo, restFor, REST_CHOICES } from "../src/domain/training.ts";

test("a drag decides its direction after 12 px, within 30 degrees of horizontal", () => {
  assert.equal(lockDirection(-8, 2), undefined);
  assert.equal(lockDirection(-14, 3), "sideways");
  assert.equal(lockDirection(-14, 10), "scroll");
  assert.equal(lockDirection(2, 20), "scroll");
});

test("a released row snaps open, deletes on a long drag or flick, or springs back", () => {
  assert.equal(release(-20, 0, 360), "close");
  assert.equal(release(-SWIPE.openPx, 0, 360), "open");
  assert.equal(release(-200, 0, 360), "delete");
  assert.equal(release(-40, -0.8, 360), "delete");
  assert.equal(release(-10, -0.8, 360), "close");
  assert.equal(release(-60, 0.6, 360), "close");
});

test("a lifted item lands after the others whose centres sit above the pointer", () => {
  assert.equal(slotFor(50, [100, 200, 300]), 0);
  assert.equal(slotFor(250, [100, 200, 300]), 2);
  assert.equal(slotFor(900, [100, 200, 300]), 3);
});

test("rest is off unless the workout or your default sets it", () => {
  const plan = emptyPlan();
  assert.equal(restFor(plan, "Bench press, barbell"), 0);
  assert.equal(restFor(plan, "Bench press, barbell", { "bench press, barbell": 120 }), 120);
  plan.rest["Bench press, barbell"] = 90;
  assert.equal(restFor(plan, "Bench press, barbell", { "Bench press, barbell": 120 }), 90);
  assert.equal(restFor(plan, "Bench press, barbell #2", { "Bench press, barbell": 120 }), 120);
  assert.deepEqual([...REST_CHOICES], [0, 60, 90, 120, 150, 180]);
});

test("moving and restoring keep the others in order", () => {
  assert.deepEqual(moveTo(["a", "b", "c", "d"], 0, 2), ["b", "c", "a", "d"]);
  assert.deepEqual(moveTo(["a", "b", "c", "d"], 3, 0), ["d", "a", "b", "c"]);
  assert.deepEqual(moveTo(["a", "b"], 5, 0), ["a", "b"]);
  assert.deepEqual(insertAt(["a", "c"], 1, "b"), ["a", "b", "c"]);
  assert.deepEqual(insertAt(["a"], 9, "b"), ["a", "b"]);
});

import { setFromRow, stamp, rowFromSet } from "../src/domain/training.ts";
test("a ticked set records drop or failure, when it was ticked, and body weight for bodyweight lifts", () => {
  const s = setFromRow({ id: "a", kg: 20, reps: 8, type: "drop" }, "Bench press, barbell", false);
  assert.equal(s.type, "drop"); assert.equal(rowFromSet(s).type, "drop");
  assert.equal(setFromRow({ id: "a", kg: 20, reps: 8, type: "drop", warm: true }, "Bench press, barbell", false).type, undefined);
  const bw = stamp(setFromRow({ id: "b", kg: 10, reps: 6 }, "Pull-up, weighted", false), "bodyweight", { doneAt: 5, doneMs: 3 }, 80.04);
  assert.equal(bw.bodyKg, 80); assert.equal(bw.doneAt, 5); assert.equal(bw.doneMs, 3);
  const as = stamp(setFromRow({ id: "c", kg: 25, reps: 8 }, "Pull-up, assisted", false), "assisted", { doneAt: 5 }, 80);
  assert.equal(as.assistKg, 25);
  assert.equal(stamp(setFromRow({ id: "d", kg: 60, reps: 5 }, "Bench press, barbell", false), "load", { doneAt: 5 }, 80).bodyKg, undefined);
});

import { layoutOf, withLayout, emptyPlan as ep } from "../src/domain/training.ts";
test("a workout's layout saves to the log and rebuilds the plan where the plan is missing", () => {
  const w = { id: "w", kind: "workout", name: "Push", at: 0, status: "completed", endedAt: 1, activeMs: 1,
    sets: [{ id: "a", exercise: "Bench press, barbell", kind: "strength", reps: 5, loadKg: 60 }, { id: "b", exercise: "Bench press, barbell", kind: "strength", reps: 5, loadKg: 60 }, { id: "c", exercise: "Dip", kind: "strength", reps: 8, loadKg: 0 }] };
  const plan = ep(); plan.ex = ["Dip", "Bench press, barbell"]; plan.rows = { "Dip": [{ id: "c" }], "Bench press, barbell": [{ id: "b" }, { id: "a" }, { id: "x" }] }; plan.rest = { "Dip": 90 };
  const blocks = layoutOf(w, plan);
  assert.deepEqual(blocks, [{ key: "Dip", sets: ["c"], rest: 90 }, { key: "Bench press, barbell", sets: ["b", "a"] }]);
  const rebuilt = withLayout({ ...w, blocks }, ep());
  assert.deepEqual(rebuilt.ex, ["Dip", "Bench press, barbell"]);
  assert.deepEqual(rebuilt.rows["Bench press, barbell"].map(r => r.id), ["b", "a"]);
  assert.equal(withLayout({ ...w, blocks }, plan), plan);
});
