import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { STAPLES, everyday, staples, starters } from "../src/domain/starters.ts";
import { fromRecipe, macrosOf } from "../src/domain/entry.ts";
import { groupCommon, memberName, searchCommon } from "../src/domain/foodSearch.ts";
import { ringParts } from "../src/domain/ring.ts";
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

test("everyday foods have plain names", () => {
  const names = everyday(db).map(f => f.name);
  assert.ok(names.includes("Egg") && names.includes("Olive oil"));
});

test("a dish listed by every filling and fat is one row, plainest first, its kinds named by what sets them apart", () => {
  const rows = groupCommon(searchCommon(db, "omelet", 400).foods, "omelet"), dish = rows.filter(r => "members" in r && r.name === "Egg omelet or scrambled egg");
  assert.equal(dish.length, 1);
  const { name, members } = dish[0], short = members.map(m => memberName(name, m.name));
  assert.equal(members[0].name, name);
  assert.ok(short.slice(0, 8).includes("Made with oil") && short.slice(0, 8).includes("No added fat"));
  assert.ok(!short.some(n => /NS as to/.test(n)) && new Set(short).size === short.length);
  assert.ok(!rows.some(r => "food" in r && /as ingredient in/.test(r.food.name)));
  // One-word foods keep their separate groups: beef isn't one row.
  assert.ok(groupCommon(searchCommon(db, "beef", 400).foods, "beef").length > 5);
});

test("the gaps in a ring have parallel edges, one width from the inner rim to the outer", () => {
  const ends = ringParts([30, 50, 20], 12, 10, 2.2, 1.2).map(d => d.match(/-?[\d.]+ -?[\d.]+(?=[ALZ])/g).map(p => p.split(" ").map(Number)));
  const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  ends.forEach(([, outEnd, inEnd], k) => { const [outStart, , , inStart] = ends[(k + 1) % 3];
    assert.ok(Math.abs(far(outEnd, outStart) - 1.2) < 0.01 && Math.abs(far(inEnd, inStart) - 1.2) < 0.01, `gap ${k}: ${far(outEnd, outStart)} outside, ${far(inEnd, inStart)} inside`); });
  assert.equal(ringParts([1], 12, 10, 2, 1).length, 1);
});
