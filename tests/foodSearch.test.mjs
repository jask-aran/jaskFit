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
    base: (parts.length - 1) * 40 + ws.length * 8 + f.name.length * 0.1 + (Number(f.id.replace("gen-fdc-", "")) < 2_000_000 ? 15 : 0) }; });
function plainly(q, limit) {
  const query = queryOf(q), hits = names.map(n => ({ n, hit: query.filter(t => matches(n.f.name, [t])) })).filter(x => x.hit.length), all = hits.filter(x => x.hit.length === query.length);
  const score = ({ n, hit }) => { const said = hit.join(" "); return (query.length - hit.length) * 10000 + (n.whole === said ? -1000 : n.first === said ? -500 : hit.some(t => n.subject.some(w => w.startsWith(t))) ? 0 : 1000) + n.base; };
  return { exact: all.length > 0, foods: (all.length ? all : hits).map(x => ({ f: x.n.f, i: x.n.i, s: score(x) })).sort((a, b) => a.s - b.s || a.i - b.i).slice(0, limit).map(x => x.f.name) };
}
test("the index finds what reading every name finds, in the same order", () => {
  let seed = 7; const pick = n => (seed = seed * 48271 % 2147483647) % n, queries = ["ch", "egg", "Eggs, scrambled", "takeaway sushi", "chiken rice", "rice rice", "crème", "oil o", "zzzz"];
  while (queries.length < 60) { const { name } = db[pick(db.length)], ws = queryOf(name), some = () => ws[pick(ws.length)].slice(0, 2 + pick(6)); queries.push([name, some(), `${some()} ${some()}`, `${some()} qq`][pick(4)]); }
  for (const q of queries) if (queryOf(q).join("").length > 1) for (const limit of [30, 400]) { const got = searchCommon(db, q, limit); assert.deepEqual({ exact: got.exact, foods: got.foods.map(f => f.name) }, plainly(q, limit), q); }
});
test("a search doesn't wait for the index to be built in its own time", () => {
  const fresh = [...db]; assert.equal(indexMore(fresh), false); assert.deepEqual(searchCommon(fresh, "chicken"), searchCommon(db, "chicken")); assert.equal(indexMore(fresh), true);
});
