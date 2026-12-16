import { test } from "node:test";
import assert from "node:assert/strict";
import { fromFood, fromRecipe, sumOf } from "../src/domain/entry.ts";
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
