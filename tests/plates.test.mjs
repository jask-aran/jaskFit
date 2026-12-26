import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_PLATES, barFor, loaded, platesFor } from "../src/domain/plates.ts";

test("plates for one end of the bar", () => {
  assert.deepEqual(platesFor(100, 20), { side: [20, 20], short: 0 });
  assert.deepEqual(platesFor(62.5, 20), { side: [20, 1.25], short: 0 });
  assert.deepEqual(platesFor(61, 20), { side: [20], short: 1 });
  assert.deepEqual(platesFor(15, 20), { side: [], short: -5 });
  assert.deepEqual(platesFor(120, 0), { side: [20, 20, 20], short: 0 });
  assert.equal(loaded([25, 15], 20), 100);
});

test("a weight made before is drawn with the plates it was made with", () => {
  const yours = [{ kg: 100, plates: [25, 15] }];
  assert.deepEqual(platesFor(100, 20, yours), { side: [25, 15], short: 0 });
  assert.deepEqual(platesFor(90, 20, yours), { side: [20, 10, 5], short: 0 });
});

test("oversized weights never expand into thousands of plates", () => {
  const full = 20 + 2 * 20 * MAX_PLATES;
  assert.equal(platesFor(full, 20).side.length, MAX_PLATES);
  for (const kg of [full + 2.5, 999999, Number.MAX_SAFE_INTEGER, Infinity]) {
    const count = platesFor(kg, 20);
    assert.equal(count.tooMany, true);
    assert.deepEqual(count.side, []);
  }
});

test("which exercises take plates", () => {
  assert.equal(barFor("Bench press, barbell", "barbell"), 20);
  assert.equal(barFor("Skull crusher, EZ bar", "barbell"), 10);
  assert.equal(barFor("Back squat, Smith", "machine"), 20);
  assert.equal(barFor("Leg press", "machine"), 0);
  assert.equal(barFor("Lateral raise, dumbbell", "dumbbell"), null);
});
