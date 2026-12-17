import assert from "node:assert/strict";
import { test } from "node:test";
import { toFood, fromFood, scaleMacros, labelValid } from "../src/domain/label.ts";

test("A label is saved per 100 whatever amount it is printed for, with its serving as a unit", () => {
  const per30 = { kcal: 120, p: 3, perUnit: "g", perAmt: 30, servingUnit: "g", serving: 30 };
  const a = toFood(per30);
  assert.equal(a.base, "g");
  assert.equal(scaleMacros(per30, a.scale).kcal, 400);
  assert.deepEqual(a.units, [{ label: "serving (30 g)", amt: 30 }]);
  const can = { kcal: 1, perUnit: "serving", servingUnit: "ml", serving: 375 };
  const b = toFood(can);
  assert.equal(b.base, "ml");
  assert.ok(Math.abs(scaleMacros(can, b.scale).kcal - 100 / 375) < 1e-9);
  assert.deepEqual(toFood({ kcal: 200, perUnit: "serving", servingUnit: "g" }), { base: "serving", scale: 1, units: [] });
  assert.deepEqual(fromFood({ base: "ml", units: [{ label: "serving (375 ml)", amt: 375 }, { label: "pack", amt: 2250 }] }), { perAmt: 100, perUnit: "ml", serving: 375, servingUnit: "ml" });
  assert.equal(labelValid({ kcal: 10, perUnit: "g", perAmt: 0, servingUnit: "g" }), false);
  assert.equal(labelValid({ perUnit: "g", servingUnit: "g" }), false);
});
