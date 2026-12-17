import { test } from "node:test";
import assert from "node:assert/strict";
import { copy, entryUnits, fromCook, fromFood, fromRecipe, fmtQty, qtyOf, recipeUnits, sumOf, withQty, withUnit } from "../src/domain/entry.ts";
import { readEntry } from "../src/domain/codec.ts";
import { oneItemMeal, mealTotal } from "../src/domain/calc.ts";
import { food, recipe, at, day, localStore, memoryStorage, weigh } from "./fixtures.mjs";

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

test("legacy cycles preserve the log, isolate dependent snapshots and admit repairs in stages", async () => {
  const disk = memoryStorage();
  const from = (id, child) => recipe(id, fromRecipe(recipe(child, fromFood(food()))));
  const templates = [
    from("a", "b"), from("b", "a"), from("parent", "a"), from("other", "other"),
    recipe("independent", fromFood(food())),
  ];
  const historical = oneItemMeal(at(0), fromRecipe(templates[0]));
  const raw = JSON.stringify({
    recipes: Object.fromEntries(templates.map(r => [r.id, r])),
    foods: { food: food(350) },
    root: { ["day-" + day(0)]: { events: [historical, weigh(0)] } },
  });
  disk.setItem("cal.v1", raw);
  const store = await localStore(disk);
  const status = store.storeStatus;
  const serving = id => sumOf(store.state.recipes.find(r => r.id === id).ingredients).kcal;
  assert.equal(status().access, "writable");
  assert.deepEqual(status().blockedRecipes, ["a", "b", "parent", "other"]);
  assert.ok(Object.isFrozen(status().blockedRecipes));
  assert.match(status().note, /Recipe cycle affecting 4 recipes/);
  assert.equal(disk.getItem("cal.v1"), raw);
  assert.equal(serving("independent"), 350);
  assert.equal(serving("parent"), 200);
  assert.equal(store.state.events.length, 2);
  await store.putEvent(weigh(1));
  await store.putFood(food(450));
  assert.equal(serving("independent"), 450);
  assert.equal(serving("a"), 200);
  const snapshot = store.exportData();
  await assert.rejects(store.putRecipe(from("a", "a")), /cycle/i);
  await assert.rejects(store.putRecipe(from("new", "b")), /cycle/i);
  await assert.rejects(store.importData({ recipes: [from("parent", "parent")] }), /cycle/i);
  assert.equal(store.exportData(), snapshot);
  await store.putRecipe(recipe("a", fromFood(food())));
  assert.deepEqual(status().blockedRecipes, ["other"]);
  assert.equal(serving("parent"), 450);
  await store.deleteRecipe("other");
  await store.startStore();
  assert.deepEqual(status().blockedRecipes, []);
  assert.doesNotMatch(status().note, /cycle/i);
  assert.equal(serving("b"), 450);
  assert.equal(mealTotal(store.state.events.find(e => e.kind === "meal")).kcal, 200);
  assert.equal(store.state.events.length, 3);
  const clean = await localStore();
  await assert.rejects(clean.importData(JSON.parse(snapshot)), /cycle/i);
  assert.equal(clean.state.events.length, 0);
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
