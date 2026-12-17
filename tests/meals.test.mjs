import assert from "node:assert/strict";
import { test } from "node:test";
import { atHour, bandOf, bandTime, dateKey, dayView, fridge, oneItemMeal } from "../src/domain/calc.ts";
import { findMeal, mealAtOf } from "../src/domain/meals.ts";
import { fromCook, fromFood } from "../src/domain/entry.ts";
import { at, day, food, localStore, meal } from "./fixtures.mjs";

test("band defaults and boundaries keep the correct local civil date", () => {
  for (const date of ["2026-03-08", "2026-04-05", "2026-10-04", "2026-11-01"]) {
    for (const [hour, name] of [[0, "Dinner"], [3.99, "Dinner"], [4, "Breakfast"], [10.5, "Lunch"],
      [14.5, "Snack"], [17, "Dinner"], [23.5, "Dinner"]]) {
      assert.equal(bandOf(atHour(date, hour)).name, name);
      const time = bandTime(date, name);
      assert.equal(dateKey(time), date);
      assert.equal(bandOf(time).name, name);
    }
    assert.equal(new Date(bandTime(date, "Lunch")).getMinutes(), 30);
  }
  assert.throws(() => bandTime(day(0), "Brunch"), /Invalid meal/);
  assert.throws(() => bandTime("2026-02-30", "Lunch"), /Invalid meal/);
});

test("a stale meal id never redirects an add to a different lunch or resurrects an old meal", async () => {
  const store = await localStore();
  const first = meal(0, 100, 11), second = meal(0, 300, 13);
  const original = mealAtOf(first);
  await store.putEvents([first, second]);
  await store.deleteEvent(first);
  assert.equal(findMeal(store.state.events, original), undefined);
  assert.equal(findMeal(store.state.events, { day: day(0), band: "Lunch" }).id, second.id);
  await assert.rejects(store.addToMeal(original, [fromFood(food())]), /meal has changed/);
  await assert.rejects(store.addToMeal({ day: day(1), band: "Lunch" }, [fromFood(food())], second.id), /meal has changed/);
  assert.equal(dayView(store.state.events, day(0)).total.kcal, 300);
  assert.equal(store.state.events.length, 1);
});

test("an add captures its destination and entry, and stale move or item Undo is refused", async () => {
  const store = await localStore();
  const destination = { day: day(0), band: "Lunch" };
  const item = fromFood(food());
  const adding = store.addToMeal(destination, [item]);
  destination.band = "Dinner";
  item.amt = 777;
  const saved = await adding;
  assert.equal(saved.at, bandTime(day(0), "Lunch"));
  assert.equal(saved.items[0].amt, 100);
  const original = saved.items[0];
  const edited = { ...original, amt: 125 };
  const edits = new Map([[original.id, edited]]);
  const changing = store.changeMealItems(saved.id, edits, [original]);
  edits.clear();
  edited.amt = 555;
  await changing;
  await assert.rejects(store.removeFromMeal(saved.id, [original.id], [original]), /meal has changed/);
  await assert.rejects(store.changeMealItems(saved.id, new Map([[original.id, fromFood(food())]])), /change id/);
  await store.moveMeal(saved.id, at(0, 19), saved.at);
  await assert.rejects(store.addToMeal(mealAtOf(saved), [fromFood(food())]), /meal has changed/);
  await assert.rejects(store.moveMeal(saved.id, saved.at, at(0, 14)), /meal has changed/);
  assert.equal(store.state.events[0].at, at(0, 19));
  assert.equal(store.state.events[0].items[0].amt, 125);
  await assert.rejects(store.addToMeal(destination, []), /Choose an item/);
});
