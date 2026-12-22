import test from "node:test";
import assert from "node:assert/strict";
import { BURGER, HANDS, LIKE, byBurgers, byHands, byMenu, byWeight, isEstimate } from "../src/domain/estimate.ts";
import { macrosOf, quickAdd } from "../src/domain/entry.ts";
import { amountText } from "../src/domain/amount.ts";
import { readEntry } from "../src/domain/codec.ts";

const lib = { foods: [], recipes: [], events: [] };

test("an estimate by weight gives its richness times its grams, and macros that add up to it", () => {
  for (const x of LIKE) {
    assert.equal(x.split.p + x.split.c + x.split.f, 100, x.name);
    const e = byWeight("Dinner out", 400, x.per, x.split), m = macrosOf(e);
    assert.ok(Math.abs(m.kcal - 400 * x.per) < 3, `${x.name}: ${m.kcal}`);
    assert.ok(Math.abs(m.p * 4 + m.c * 4 + m.f * 9 - m.kcal) < m.kcal * 0.02 + 3, `${x.name} macros give ${m.p * 4 + m.c * 4 + m.f * 9} of ${m.kcal}`);
    assert.equal(amountText(e, lib), "400 g");
  }
});

test("cheeseburgers are about 300 kcal each, read back as cheeseburgers, and survive saving", () => {
  const e = byBurgers("Pub", 2.5, BURGER.split);
  assert.ok(Math.abs(macrosOf(e).kcal / 2.5 - 297) < 2);
  assert.equal(amountText(e, lib), "2.5 cheeseburgers");
  assert.deepEqual(readEntry(JSON.parse(JSON.stringify(e))), e);
});

test("a guess is an estimate; figures typed off a label aren't", () => {
  assert.ok(isEstimate(byBurgers("x", 1, BURGER.split)));
  assert.ok(!isEstimate(quickAdd("Bar", { kcal: 200, p: 20, c: 10, f: 8 })));
});

test("a menu's energy is kept as it is and only split", () => {
  const e = byMenu("Pad thai", 3200 / 4.184, { p: 20, c: 45, f: 35 }), m = macrosOf(e);
  assert.equal(Math.round(m.kcal), 765);
  assert.ok(Math.abs(m.p * 4 + m.c * 4 + m.f * 9 - 765) < 4);
  assert.equal(amountText(e, lib), "1 menu item");
  assert.ok(isEstimate(readEntry(JSON.parse(JSON.stringify(e)))));
});

test("a plate in hands adds up its portions", () => {
  const m = macrosOf(byHands("Plate", { palm: 2, cup: 2, thumb: 1, fist: 1 }));
  assert.deepEqual([m.p, m.c, m.f], [57.5, 61, 20]);
  assert.equal(HANDS.length, 4);
  assert.ok(isEstimate(byHands("Plate", { palm: 1, cup: 0, thumb: 0, fist: 0 })));
});

test("no two dishes split alike", () => {
  assert.equal(new Set(LIKE.map(x => Object.values(x.split).join())).size, LIKE.length);
});
