import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { STAPLES, staples, starters } from "../src/domain/starters.ts";
import { fromRecipe, macrosOf } from "../src/domain/entry.ts";
import { readFoodDb } from "../src/services/foods.ts";

const db = readFoodDb(JSON.parse(await readFile(new URL("../public/foods-db.json", import.meta.url), "utf8")));

test("every staple and starter recipe is in the bundled foods", () => {
  assert.equal(staples(db).length, STAPLES.length);
  assert.equal(starters(db).length, 4);
  for (const s of starters(db)) {
    const { kcal } = macrosOf(fromRecipe({ id: "", name: s.name, serves: s.serves, ingredients: s.ingredients }));
    assert.ok(kcal > 250 && kcal < 900, `${s.name}: ${kcal} kcal a serving`);
  }
});

test("a starter whose foods aren't all there is left out", () => assert.deepEqual(starters([]), []));
