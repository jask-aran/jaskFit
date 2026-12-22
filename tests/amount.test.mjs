import { test } from "node:test";
import assert from "node:assert/strict";
import { nameOf } from "../src/domain/recipeName.ts";
import { fromFood, fromRecipe, normalAmount } from "../src/domain/entry.ts";
import { amountText, otherReading, potEntry, unitChoices, currentUnit, stepOf, stepped, typeKey } from "../src/domain/amount.ts";
import { at } from "./fixtures.mjs";
import { readFile } from "node:fs/promises";
import { readFood } from "../src/domain/codec.ts";
import { createFoodDatabase, readFoodDb } from "../src/services/foods.ts";

const loadFoodDb = createFoodDatabase(async () =>
  JSON.parse(await readFile(new URL("../public/foods-db.json", import.meta.url), "utf8")));

const yog = { id: "y", name: "Yoghurt", base: "g", per: { kcal: 58, p: 10, c: 4, f: 0.5 }, units: [{ label: "pot", amt: 170 }, { label: "tbsp", amt: 20 }] };
const lib = (events = [], recipes = []) => ({ foods: [yog], recipes, events });

test("a food goes in by weight at its normal amount, reads in its units too, and steps by a tenth of that", () => {
  const e = fromFood(yog);
  assert.equal(e.amt, 100);
  assert.equal(amountText(e, lib()), "100 g");
  assert.equal(currentUnit(e, unitChoices(e, lib())).label, "g");
  assert.equal(otherReading(e, unitChoices(e, lib())), "0.59 pots");
  assert.equal(stepOf(e, currentUnit(e, unitChoices(e, lib())), unitChoices(e, lib())), 10);
  const pot = { ...e, amt: 170, unit: "pot", unitAmt: 170 };
  assert.equal(amountText(pot, lib()), "1 pot");
  assert.equal(otherReading(pot, unitChoices(pot, lib())), "170 g");
});

test("the normal amount is the round number of grams nearest a typical portion's energy", () => {
  assert.equal(normalAmount(8.84), 10);
  assert.equal(normalAmount(0.94), 100);
  assert.equal(normalAmount(0, [{ label: "pinch", amt: 0.4 }, { label: "tsp", amt: 6 }]), 1);
  assert.equal(normalAmount(0), 100);
  const oil = { id: "o", name: "Oil", base: "g", per: { kcal: 884, p: 0, c: 0, f: 100 }, units: [{ label: "tbsp", amt: 14 }, { label: "cup", amt: 224 }] };
  const lib1 = { foods: [oil], recipes: [], events: [] };
  const e = fromFood(oil);
  assert.equal(e.amt, 10);
  assert.equal(stepOf(e, { label: "g", amt: 1 }, unitChoices(e, lib1)), 1);
  assert.equal(otherReading(e, unitChoices(e, lib1)), "0.71 tbsp");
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
});

test("a recipe goes in as one serving", () => {
  const r = { id: "r", name: "Oats", ingredients: [{ ...fromFood(yog), amt: 400, unit: undefined, unitAmt: undefined }], yieldG: 800, serves: 4 };
  const e = fromRecipe(r);
  assert.equal(amountText(e, lib([], [r])), "1 serving");
});

test("every food in the shipped database is valid to save, including the zero-weight tablet row", async t => {
  const all = await loadFoodDb();
  assert.ok(Object.isFrozen(all));
  let count = 0;
  for (const f of all) {
    assert.ok(Object.isFrozen(f.per) && Object.isFrozen(f.units));
    const saved = readFood(f);
    assert.equal(saved.id, f.id);
    assert.deepEqual(saved.units, f.units);
    count += f.units.length;
  }
  t.diagnostic(all.length + " foods, " + count + " named units");
  const powder = all.find(f => f.id === "gen-fdc-2710269");
  assert.ok(powder.units.some(u => u.label === "individual packet"));
  assert.ok(powder.units.every(u => u.amt > 0));
});

test("a broken database fails before publication and concurrent requests share the next retry", async () => {
  const valid = [11, "Oats", 395, 12, 65, 7, [["cup", 100]]];
  for (const foods of [[], [valid, valid], [[1, "bad"]], [[1, "bad", 0, -3, 0, 0]],
    [[-1, "bad", 0, 0, 0, 0]], [[1, "bad", 0, 0, 0, 0, [["cup", -1]]]]]) {
    assert.throws(() => readFoodDb({ foods }));
  }
  let attempts = 0;
  const load = createFoodDatabase(async () => {
    if (++attempts === 1) throw new Error("temporary failure");
    return { foods: attempts === 2 ? [valid, valid] : [valid] };
  });
  const first = load();
  assert.equal(load(), first);
  await assert.rejects(first, /temporary failure/);
  await assert.rejects(load(), /Duplicate/);
  const [a, b] = await Promise.all([load(), load()]);
  assert.equal(a, b);
  assert.equal(a[0].id, "gen-fdc-11");
  assert.equal(attempts, 3);
});

test("search matches word starts, ranks plain names first, and offers the nearest foods for anything else", async () => {
  const { matches, queryOf, searchCommon } = await import("../src/domain/foodSearch.ts");
  assert.equal(matches("Potato, boiled", queryOf("oil")), false);
  assert.equal(matches("Chicken thigh, cooked", queryOf("chick thi")), true);
  const db = await loadFoodDb();
  assert.ok(db.length > 10000);
  const oil = searchCommon(db, "oil").foods.map(f => f.name);
  assert.ok(!oil.some(n => /boiled/i.test(n)) && oil.some(n => /olive/i.test(n)) && oil.some(n => /canola/i.test(n)), oil.join(" | "));
  const sushi = searchCommon(db, "sushi");
  assert.ok(sushi.exact && sushi.foods.length >= 5 && sushi.foods[0].units.some(u => u.label === "piece"), sushi.foods.map(f => f.name).join(" | "));
  const takeaway = searchCommon(db, "takeaway sushi");
  assert.ok(!takeaway.exact && /sushi/i.test(takeaway.foods[0].name), takeaway.foods.slice(0, 3).map(f => f.name).join(" | "));
});

test("similar common foods fold into one row; different foods stay apart", async () => {
  const { searchCommon, groupCommon } = await import("../src/domain/foodSearch.ts");
  const db = await loadFoodDb();
  const show = (rows) => rows.map(r => "members" in r ? `[${r.name} · ${r.members.length}]` : r.food.name).join(" | ");
  const oil = groupCommon(searchCommon(db, "oil", 400).foods, "oil");
  const oils = oil.find(r => "members" in r && r.name === "Oil");
  assert.ok(oils && oils.members.length > 20 && oils.members.some(m => /canola/i.test(m.name)) && oils.members.some(m => /olive/i.test(m.name)), show(oil));
  assert.ok(!oils.members.some(m => /margarine|spread|dressing|plantain/i.test(m.name)), oils.members.map(m => m.name).join(" | "));
  const rice = groupCommon(searchCommon(db, "rice", 400).foods, "rice");
  for (const r of rice) if ("members" in r) assert.ok(!(r.members.some(m => /^rice cake/i.test(m.name)) && r.members.some(m => /flour/i.test(m.name))), show(rice));
  const banana = groupCommon(searchCommon(db, "banana", 400).foods, "banana");
  assert.ok(banana.some(r => "members" in r && r.members.some(m => m.name === "Banana, raw")), show(banana));
  assert.ok(!banana.some(r => "members" in r && r.members.some(m => /split/i.test(m.name)) && r.members.some(m => /raw/i.test(m.name))), show(banana));
});

test("typing letter by letter finds what a fresh search finds, forwards and back", async () => {
  const { searchCommon } = await import("../src/domain/foodSearch.ts");
  const db = await loadFoodDb();
  const typed = ["ch", "chi", "chic", "chick", "chicken", "chicken b", "chicken br", "chicken b", "chicken", "chick", "cheese", "oil ol", "oil o", "zzq", "zzqx"];
  for (const q of typed) {
    const fresh = searchCommon([...db], q);
    assert.deepEqual(searchCommon(db, q), { foods: fresh.foods, exact: fresh.exact }, q);
  }
});

test("the number pad types six characters at most, with one point and no leading zeros", () => {
  const type = keys => [...keys].reduce(typeKey, "");
  assert.equal(type("137"), "137");
  assert.equal(type(".5"), "0.5");
  assert.equal(type("007"), "7");
  assert.equal(type("1.2.5x"), "1.25");
  assert.equal(type("12345678"), "123456");
  assert.equal(type("12⌫⌫⌫"), "");
});

test("a press of + or - in a list lands on a round amount, by more once it's big, and never reaches zero", () => {
  const rice = { id: "r", name: "Rice", base: "g", per: { kcal: 130, p: 3, c: 28, f: 0 }, units: [] }, l = { foods: [rice], recipes: [], events: [] };
  const go = (amt, dir) => stepped({ ...fromFood(rice), amt }, l, dir);
  assert.deepEqual([go(100, 1), go(100, -1), go(104, 1), go(104, -1)], [110, 90, 110, 100]);
  assert.deepEqual([go(900, 1), go(900, -1), go(1530, 1)], [950, 850, 1550]);
  assert.equal(go(10, -1), 10);
});

test("an unnamed recipe takes the names of its two biggest ingredients", () => {
  const f = (name, kcal) => ({ ...fromFood({ id: name, name, base: "g", per: { kcal, p: 0, c: 0, f: 0 }, units: [] }), amt: 100 });
  assert.equal(nameOf([f("Olive oil", 90), f("Rice, cooked", 130), f("Chicken thigh", 177)]), "Chicken thigh and rice");
  assert.equal(nameOf([f("Oats, raw", 379)]), "Oats");
  assert.equal(nameOf([]), "");
});
