import assert from "node:assert/strict";
import { test } from "node:test";
import { allocation, fridge, reconciliationEvents } from "../src/domain/fridge.ts";
import { canFinishCook, createCookPlan, makeDraft } from "../src/machines/cook.ts";
import { readEntry } from "../src/domain/codec.ts";
import { dayView } from "../src/domain/diary.ts";
import { fromFood } from "../src/domain/entry.ts";
import { at, day, food, localStore } from "./fixtures.mjs";

const pot = { kind: "cook", id: "pot", name: "Soup", at: at(0, 19), cookedG: 100, ingredients: [fromFood(food())] };
const split = { kind: "split", day: day(0), eaten: 10.2 };

test("split decisions require two positive portions and round fractional grams once", () => {
  assert.equal(allocation(20, undefined, split).phase, "weigh");
  assert.equal(allocation(20, -1, split).phase, "weigh");
  assert.equal(allocation(20, 30, split).phase, "excess");
  assert.equal(allocation(20, 20, split).phase, "unchanged");
  for (const eaten of [undefined, 0, -3, NaN, Infinity, 30, 12]) {
    const choice = { ...split, eaten };
    assert.equal(allocation(20, 8, choice).phase, "split");
    assert.throws(() => reconciliationEvents(pot, 20, 8, choice, at(1)), /Incomplete/);
  }
  assert.deepEqual(allocation(20, 8, split), { phase: "ready", gone: 12, eaten: 10.2, discarded: 1.8 });
  assert.deepEqual(allocation(0.3, 0, { ...split, eaten: 0.1 }),
    { phase: "ready", gone: 0.3, eaten: 0.1, discarded: 0.2 });
  for (const invalid of [day(-1), day(2), "2026-02-30"]) {
    assert.throws(() => reconciliationEvents(pot, 20, 8, { ...split, day: invalid }, at(1)), /meal date/);
  }
});

test("an earlier meal and today's discard can be saved, reloaded and undone together", async () => {
  const store = await localStore();
  await store.putEvent(pot);
  const made = await store.reconcileCook(pot, 100, 60.3, split, at(1));
  await store.startStore();
  const events = store.state.events, meal = dayView(events, day(0)).meals[0];
  assert.equal(meal.at, pot.at);
  assert.equal(meal.items[0].amt, 10.2);
  assert.equal(dayView(events, day(0)).total.kcal, 20.4);
  assert.equal(dayView(events, day(1)).discards[0].g, 29.5);
  assert.equal(dayView(events, day(1)).total.kcal, 0);
  assert.equal(fridge(events)[0].left, 60.3);
  await store.deleteEvents(made);
  await store.startStore();
  assert.equal(fridge(store.state.events)[0].left, 100);
  assert.equal(store.state.events.length, 1);
});

test("only the first adjustment based on a given balance can be committed", async () => {
  const store = await localStore();
  await store.putEvent(pot);
  const results = await Promise.allSettled([
    store.reconcileCook(pot, 100, 80, { kind: "threw" }, at(1)),
    store.reconcileCook(pot, 100, 60, split, at(1)),
  ]);
  assert.equal(results[0].status, "fulfilled");
  assert.equal(results[1].status, "rejected");
  assert.match(results[1].reason.message, /amount left has changed/);
  assert.equal(fridge(store.state.events)[0].left, 80);
  await store.putEvent({ ...pot, name: "Corrected" });
  await assert.rejects(store.reconcileCook(pot, 80, 50, split, at(1)), /cook has changed/);
  assert.equal(fridge(store.state.events)[0].left, 80);
});

test("a cook and its portion commit together or leave the old meal and library untouched", async () => {
  const store = await localStore();
  const draft = { ...makeDraft({ kind: "blank" }), name: "Soup", at: at(0),
    ingredients: pot.ingredients, cookedG: 100, eatNowG: 40 };
  const plan = createCookPlan();
  const where = { day: day(0), band: "Lunch", id: "gone" };
  await assert.rejects(store.saveCook(plan(draft, undefined, where)), /meal has changed/);
  assert.equal(store.state.events.length, 0);
  assert.equal(store.state.recipes.length, 0);
  assert.throws(() => plan(draft), /Choose a meal/);
  const other = fromFood(food());
  await store.putEvent({ id: "open", kind: "meal", at: at(0, 12), items: [other] });
  const result = plan(draft, undefined, { ...where, id: "open" });
  const { meal, item } = await store.saveCook(result);
  assert.equal(item.src.id, result.cook.id);
  assert.deepEqual(meal.items, [readEntry(other), readEntry(item)]);
  assert.equal(meal.id, "open");
  assert.equal(fridge(store.state.events)[0].left, 60);
  const edit = makeDraft({ kind: "cook", cook: result.cook });
  assert.equal(canFinishCook({ ...edit, cookedG: 39 }, 40), false);
  assert.equal(canFinishCook({ ...edit, cookedG: 40 }, 40), true);
  assert.throws(() => plan({ ...draft, eatNowG: 101 }), /Incomplete cook/);
});
