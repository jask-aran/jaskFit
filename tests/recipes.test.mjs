import { test } from "node:test";
import assert from "node:assert/strict";
import { copy, entryUnits, fromCook, fromFood, fromRecipe, fmtQty, qtyOf, recipeUnits, sumOf, withQty, withUnit } from "../src/domain/entry.ts";
import { readEntry } from "../src/domain/codec.ts";
import { oneItemMeal, mealTotal } from "../src/domain/calc.ts";
import { food, recipe, at, localStore } from "./fixtures.mjs";

test("both branches of a shared subrecipe refresh before a parent, through a reload", async () => {
  const store = await localStore();
  await store.putFood(food());
  const child = recipe("child", fromFood(food()));
  const a = recipe("a", fromRecipe(child));
  const b = recipe("b", fromRecipe(child));
  const parent = recipe("parent", fromRecipe(a), fromRecipe(b));
  for (const r of [child, a, b, parent]) await store.putRecipe(r);
  await store.putEvent(oneItemMeal(at(0), fromRecipe(parent)));
  await store.putFood(food(350));
  await store.startStore();
  const updated = store.state.recipes.find(r => r.id === "parent");
  assert.equal(sumOf(updated.ingredients).kcal, 700);
  assert.equal(mealTotal(store.state.events[0]).kcal, 400);
});

test("reject indirect recipe cycles before changing either stored recipe", async () => {
  const store = await localStore();
  const a = recipe("a", fromFood(food()));
  const b = recipe("b", fromRecipe(a));
  await store.putRecipe(a);
  await store.putRecipe(b);
  await assert.rejects(store.putRecipe(recipe("a", fromRecipe(b))), /cycle/i);
  await store.startStore();
  assert.equal(store.state.recipes.find(r => r.id === "a").ingredients[0].src.kind, "food");
});

test("units, deleted sources and base changes leave recipe quantities meaningful", async () => {
  const store = await localStore();
  const oats = food();
  await store.putFood(oats);
  await store.putRecipe(recipe("porridge", fromFood(oats, 20)));
  await store.putFood({ ...food(500), base: "serving" });
  assert.equal(sumOf(store.state.recipes[0].ingredients).kcal, 40);
  await store.deleteFood(oats.id);
  await store.startStore();
  assert.equal(sumOf(store.state.recipes[0].ingredients).kcal, 40);
});

test("logged servings retain their original conversion while templates follow corrected units", async () => {
  const store = await localStore();
  const slices = { ...food(), units: [{ label: "slice", amt: 30 }] };
  const pair = fromFood(slices, 2, slices.units[0]);
  await store.putFood(slices);
  await store.putRecipe(recipe("pair", pair));
  const pot = { kind: "cook", id: "toast", at: at(0), name: "Toast", cookedG: 50, ingredients: [pair] };
  await store.putEvents([oneItemMeal(at(0), pair), pot]);
  await store.putFood({ ...slices, units: [{ label: "slice", amt: 40 }] });
  await store.startStore();
  const saved = store.state.events.find(e => e.kind === "meal").items[0];
  const raw = store.state.events.find(e => e.kind === "cook").ingredients[0];
  assert.equal(saved.amt, 60);
  assert.equal(raw.amt, 60);
  assert.equal(sumOf([saved]).kcal, 120);
  assert.equal(fmtQty(saved, entryUnits(saved, store.state.foods)), "2 × slice");
  const corrected = store.state.recipes[0].ingredients[0];
  assert.equal(corrected.amt, 80);
  assert.equal(corrected.unitAmt, 40);
  assert.equal(fmtQty(corrected, entryUnits(corrected, store.state.foods)), "2 × slice");
  await store.deleteFood(slices.id);
  const restored = JSON.parse(store.exportData());
  const clean = await localStore();
  await clean.importData(restored);
  const old = clean.state.events.find(e => e.kind === "meal").items[0];
  assert.equal(fmtQty(old, entryUnits(old, [])), "2 × slice");
  assert.equal(fmtQty(fromCook(pot, 24.5), [{ label: "g", amt: 1 }]), "24.5 g");
});

test("a nested serving follows yield corrections while logged portions stay fixed", async () => {
  const store = await localStore();
  const source = { ...recipe("rice", fromFood(food())), yieldG: 250, serves: 2 };
  const serving = fromRecipe(source);
  const quarter = withQty(serving, 25, recipeUnits(source)[0]);
  const weighed = withUnit(quarter, { label: "g", amt: 1 });
  assert.equal(weighed.amt, 62.5);
  assert.equal(weighed.unitAmt, undefined);
  assert.equal(weighed.unit, undefined);
  await store.putRecipe(source);
  await store.putRecipe(recipe("bowl", serving, copy(quarter), copy(weighed)));
  await store.putEvent({ kind: "meal", id: "earlier", at: at(0), items: [serving] });
  await store.putRecipe({ ...source, yieldG: 600, serves: 3 });
  await store.startStore();
  const saved = store.state.events[0].items[0];
  assert.equal(fmtQty(saved, entryUnits(saved, [], store.state.recipes)), "1 × serving");
  assert.equal(saved.amt, 125);
  assert.equal(sumOf([saved]).kcal, 100);
  const current = store.state.recipes.find(r => r.id === "bowl");
  assert.deepEqual(current.ingredients.map(i => i.amt), [200, 150, 62.5]);
  assert.equal(fmtQty(current.ingredients[1], entryUnits(current.ingredients[1], [], [])), "25% of recipe");
  await store.deleteRecipe(source.id);
  assert.equal(fmtQty(saved, entryUnits(saved, [], store.state.recipes)), "1 × serving");
});

test("old entries still resolve labels and new malformed unit amounts fail before writing", () => {
  const oats = { ...food(), units: [{ label: "cup", amt: 30 }] };
  const old = readEntry({ ...fromFood(oats, 2, oats.units[0]), unitAmt: undefined });
  assert.equal(qtyOf(old, entryUnits(old, [oats])).n, 2);
  assert.equal(fmtQty(old, entryUnits(old, [])), "60 g");
  assert.equal(entryUnits(old, [{ ...oats, base: "serving" }]).length, 1);
  assert.throws(() => readEntry({ ...old, unitAmt: 0 }), /unit amount/);
  assert.throws(() => readEntry({ ...old, unit: undefined, unitAmt: 3 }), /named entry unit/);
  const tiny = withUnit(fromFood(food(), 1), { label: "pack", amt: 1000 });
  assert.equal(qtyOf(tiny, entryUnits(tiny, [])).n, 0.001);
});
