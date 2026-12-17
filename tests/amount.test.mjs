import { test } from "node:test";
import assert from "node:assert/strict";
import { fromFood, fromRecipe } from "../src/domain/entry.ts";
import { amountText, facts, otherReading, potEntry, unitChoices, currentUnit, stepOf } from "../src/domain/amount.ts";
import { at } from "./fixtures.mjs";

const yog = { id: "y", name: "Yoghurt", base: "g", per: { kcal: 58, p: 10, c: 4, f: 0.5 }, units: [{ label: "pot", amt: 170 }, { label: "tbsp", amt: 20 }] };
const lib = (events = [], recipes = []) => ({ foods: [yog], recipes, events });

test("a food reads in its own unit with grams under it, and grams read back as its unit", () => {
  const e = fromFood(yog);
  assert.equal(amountText(e, lib()), "1 pot");
  assert.equal(otherReading(e, unitChoices(e, lib())), "170 g");
  const g = { ...e, amt: 255, unit: undefined, unitAmt: undefined };
  assert.equal(currentUnit(g, unitChoices(g, lib())).label, "g");
  assert.equal(otherReading(g, unitChoices(g, lib())), "1.5 pots");
  assert.equal(stepOf(g, currentUnit(g, unitChoices(g, lib()))), 10);
  assert.deepEqual(facts(e, lib()).map(r => [r.k, r.g, Math.round(r.kcal)]), [["1 pot", 170, 99], ["1 tbsp", 20, 12], ["Per 100 g", 100, 58]]);
});

test("a pot goes in a portion at a time, never more than is left, and its menu offers what's left", () => {
  const pot = { id: "c", kind: "cook", at: at(0), name: "Curry", cookedG: 1600, serves: 4, ingredients: [fromFood(yog, 1600, { label: "g", amt: 1 })] };
  const ate = { id: "m", kind: "meal", at: at(0, 12), items: [{ ...potEntry(pot, lib([pot])), amt: 1300 }] };
  const e = potEntry(pot, lib([pot]));
  assert.equal(e.amt, 400);
  assert.equal(amountText(e, lib([pot])), "1 portion");
  const after = potEntry(pot, lib([pot, ate]));
  assert.equal(after.amt, 300);
  assert.deepEqual(unitChoices(after, lib([pot, ate])).map(u => [u.label, u.amt]), [["portion", 400], ["all of it", 300], ["g", 1]]);
  assert.equal(facts(after, lib([pot, ate]))[1].g, 300);
});

test("a recipe's facts give a serving, the whole and per 100 g", () => {
  const r = { id: "r", name: "Oats", ingredients: [{ ...fromFood(yog), amt: 400, unit: undefined, unitAmt: undefined }], yieldG: 800, serves: 4 };
  const e = fromRecipe(r);
  assert.equal(amountText(e, lib([], [r])), "1 serving");
  assert.deepEqual(facts(e, lib([], [r])).map(r => [r.k, r.g]), [["1 serving", 200], ["Whole recipe", 800], ["Per 100 g", 100]]);
});

test("search matches word starts and ranks staples, then plain names", async () => {
  const { matches, queryOf, searchCommon, loadFoodDb } = await import("../src/domain/foodSearch.ts");
  assert.equal(matches("Potato, boiled", queryOf("oil")), false);
  assert.equal(matches("Chicken thigh, cooked", queryOf("chick thi")), true);
  const { readFile } = await import("node:fs/promises");
  const db = await loadFoodDb(async () => JSON.parse(await readFile(new URL("../public/foods-db.json", import.meta.url), "utf8")));
  assert.ok(db.length > 10000);
  const oil = searchCommon(db, "oil").map(f => f.name);
  assert.ok(!oil.some(n => /boiled/i.test(n)) && oil.includes("Olive oil") && oil.some(n => /canola/i.test(n)), oil.join(" | "));
  const sushi = searchCommon(db, "sushi");
  assert.ok(sushi.length >= 5 && sushi[0].units.some(u => u.label === "piece"), sushi.map(f => f.name).join(" | "));
});
