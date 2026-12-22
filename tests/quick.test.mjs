import { test } from "node:test";
import assert from "node:assert/strict";
import { dueIn, usualAt } from "../src/domain/quick.ts";
import { fromFood } from "../src/domain/entry.ts";
import { at, day, food } from "./fixtures.mjs";

const oats = food(), eggs = { ...food(150), id: "eggs", name: "Eggs" };
const eat = (i, hour, f, amt) => ({ id: `m${i}-${hour}-${f.id}`, kind: "meal", at: at(i, hour), items: [{ ...fromFood(f), amt }] });
const log = events => ({ events, foods: [oats, eggs], recipes: [] });

test("the usual at a meal is what you have there most, at the amount you last had", () => {
  const l = log([eat(1, 7, oats, 40), eat(2, 7, oats, 60), eat(2, 8, eggs, 100), eat(3, 19, eggs, 100), eat(4, 19, eggs, 100)]), b = { day: day(5), band: "Breakfast" };
  assert.deepEqual(usualAt(l, b, new Set()).map(e => [e.name, e.amt]), [["Oats", 60], ["Eggs", 100]]);
  assert.deepEqual(usualAt(l, b, new Set(), 2).map(e => e.name), ["Oats"]);
  assert.deepEqual(usualAt(l, b, new Set(["food"]), 2), []);
});
test("the usual ignores what's older than eight weeks, later than the day, or no longer saved", () => {
  const b = { day: day(70), band: "Breakfast" };
  assert.deepEqual(usualAt(log([eat(1, 7, oats, 40), eat(71, 7, oats, 40)]), b, new Set()), []);
  assert.deepEqual(usualAt({ ...log([eat(69, 7, oats, 40)]), foods: [] }, b, new Set()), []);
});
test("a planned workout is due today, later this week, or never", () => {
  // 2026-05-01 is a Friday; Monday is day 0.
  assert.deepEqual([[4], [5], [0], [0, 4], undefined, []].map(days => dueIn({ days }, "2026-05-01")), [0, 1, 3, 0, 7, 7]);
});
