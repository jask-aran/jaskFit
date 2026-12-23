import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "./register.mjs";

const { readFoodDb } = await import("../src/services/foods.ts"), { indexMore, matches, queryOf, searchCommon } = await import("../src/domain/foodSearch.ts");
const db = readFoodDb(JSON.parse(readFileSync(new URL("../public/foods-db.json", import.meta.url))));

// The plain way: score every name there is, and sort them.
const cut = part => part.split(/\s(?:with|in|or|and|on|from)\s/i)[0];
const names = db.map((f, i) => { const parts = f.name.split(","), ws = queryOf(f.name), one = queryOf(cut(parts[0]));
  return { f, i, whole: ws.join(" "), first: queryOf(parts[0]).join(" "), subject: one.length === 1 && parts[1] ? [...one, ...queryOf(cut(parts[1]))] : one,
    raw: queryOf(f.name).some(w => w === "raw" || w === "uncooked") && !/^milk\b/i.test(f.name) || /, dried$/.test(f.name),
    base: (parts.length - 1) * 8 + ws.length * 6 + f.name.length * 0.1 + Math.log2(i + 1) * 35 }; });
function plainly(q, limit, forRecipe) {
  const query = queryOf(q), hits = names.map(n => ({ n, hit: query.filter(t => matches(n.f.name, [t])) })).filter(x => x.hit.length), all = hits.filter(x => x.hit.length === query.length);
  const score = ({ n, hit }) => { const said = hit.join(" "); return (query.length - hit.length) * 10000 + (n.whole === said ? -1000 : n.first === said ? -500 : hit.some(t => n.subject.some(w => matches(w, [t]))) ? 0 : 1000) - (forRecipe && n.raw ? 150 : 0) + n.base; };
  return { exact: all.length > 0, foods: (all.length ? all : hits).map(x => ({ f: x.n.f, i: x.n.i, s: score(x) })).sort((a, b) => a.s - b.s || a.i - b.i).slice(0, limit).map(x => x.f.name) };
}
test("the index finds what reading every name finds, in the same order", () => {
  let seed = 7; const pick = n => (seed = seed * 48271 % 2147483647) % n, queries = ["ch", "egg", "Eggs, scrambled", "takeaway sushi", "tomatoes", "peas", "uncooked rice", "yogurt", "chiken rice", "rice rice", "crème", "oil o", "zzzz"];
  while (queries.length < 60) { const { name } = db[pick(db.length)], ws = queryOf(name), some = () => ws[pick(ws.length)].slice(0, 2 + pick(6)); queries.push([name, some(), `${some()} ${some()}`, `${some()} qq`][pick(4)]); }
  for (const q of queries) if (queryOf(q).join("").length > 1) for (const limit of [30, 400]) for (const forRecipe of [false, true]) { const got = searchCommon(db, q, limit, forRecipe); assert.deepEqual({ exact: got.exact, foods: got.foods.map(f => f.name) }, plainly(q, limit, forRecipe), q); }
});
test("a search doesn't wait for the index to be built in its own time", () => {
  const fresh = [...db]; assert.equal(indexMore(fresh), false); assert.deepEqual(searchCommon(fresh, "chicken"), searchCommon(db, "chicken")); assert.equal(indexMore(fresh), true);
});
test("what you'd shop for comes first, by the words you'd use", () => {
  const top = (q, forRecipe = true) => searchCommon(db, q, 5, forRecipe).foods.map(f => f.name);
  for (const [q, name] of [["rice", "Rice, white, uncooked"], ["uncooked rice", "Rice, white, uncooked"], ["raw rice", "Rice, white, uncooked"], ["chicken thigh", "Chicken, thigh, lean, raw"], ["tomatoes", "Tomato, raw"], ["eggs", "Egg, chicken, whole, raw"], ["beef mince", "Beef, mince, raw"], ["onions", "Onion, mature, peeled, raw"], ["pasta", "Pasta, white, plain, dry, uncooked"], ["greek yogurt", "Yoghurt, natural, greek style (~10% fat)"]]) assert.equal(top(q)[0], name, q);
  assert.equal(top("rice", false)[0], "Rice, white, cooked");
  assert.ok(top("tomato paste").every(n => n.startsWith("Tomato, paste")) && top("black beans").includes("Bean, black, canned, drained"));
  assert.ok(!top("peas").some(n => /peanut|pear|peach/i.test(n)) && !top("chicken").some(n => /skin|fat/.test(n)), top("chicken").join(" | "));
});
