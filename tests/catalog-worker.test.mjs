import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import worker, { publishFoods } from "../worker/catalog/index.js";
import { barcode, choose, plausible, readFood } from "../worker/catalog/foods.js";

// D1 and R2, as far as the Worker uses them, over node's SQLite and a Map.
function env() {
  const db = new DatabaseSync(":memory:"); db.exec(readFileSync(new URL("../worker/catalog/schema.sql", import.meta.url), "utf8"));
  const prepare = sql => { const s = db.prepare(sql); let args = [];
    const q = { bind(...a) { args = a; return q; }, async first() { return s.get(...args) ?? null; }, async all() { return { results: s.all(...args) }; }, async run() { return s.run(...args); } }; return q; };
  const files = new Map();
  return { files, db, DB: { prepare, batch: async qs => Promise.all(qs.map(q => q.all())) },
    B: { get: async k => files.has(k) ? { json: async () => JSON.parse(files.get(k)) } : null, put: async (k, v) => { files.set(k, v); }, delete: async k => { files.delete(k); } } };
}
const code = "9310072011691", food = (x = {}) => ({ id: "f1", barcode: code, name: "Oat bar", brand: "Acme", base: "g", per: { kcal: 400, p: 8, c: 60, f: 14 }, units: [{ label: "bar", amt: 35 }], ...x });
const post = (e, path, install, items) => worker.fetch(new Request("https://x" + path, { method: "POST", body: JSON.stringify({ install, app: "1", items }) }), e);
const rows = async (e) => { await publishFoods(e, 1000); const m = JSON.parse(e.files.get("jaskfit/foods.json")); return JSON.parse(e.files.get("jaskfit/" + m.url)).foods; };

test("a barcode must have a right check digit, and one product has one key", () => {
  assert.equal(barcode("036000291452"), "0036000291452"); assert.equal(barcode("0036000291452"), "0036000291452"); assert.equal(barcode("00036000291452"), "0036000291452");
  assert.equal(barcode("96385074"), "96385074"); assert.equal(barcode(code), code);
  for (const bad of ["9310072011690", "123", "0000000000000", "abc", 9310072011691, undefined]) assert.equal(barcode(bad), undefined);
});
test("figures that can't be right are told from ones that can", () => {
  const ok = per => plausible({ base: "g", ...per });
  assert(ok({ kcal: 400, p: 8, c: 60, f: 14 })); assert(ok({ kcal: 884, p: 0, c: 0, f: 100 })); assert(ok({ kcal: 0, p: 0, c: 0, f: 0 }));
  assert(ok({ kcal: 43, p: 0.4, c: 3, f: 0 }), "beer: the alcohol is energy too"); assert(ok({ kcal: 190, p: 13, c: 60, f: 4 }) === false);
  assert(!ok({ kcal: 1674, p: 8, c: 60, f: 14 }), "kJ typed as kcal"); assert(!ok({ kcal: 100, p: 60, c: 60, f: 0 }));
});
test("one phone's food is shared unconfirmed, a second that agrees confirms it, and most phones win", async () => {
  const e = env();
  const first = await post(e, "/v1/foods", "a", [food()]); assert.equal(first.status, 202); assert.deepEqual(await first.json(), { kept: ["f1"], refused: [] });
  assert.deepEqual(await rows(e), [[code, "Oat bar", "Acme", "g", 400, 8, 60, 14, [{ label: "bar", amt: 35 }], 0]]);
  await post(e, "/v1/foods", "b", [food({ per: { kcal: 300, p: 5, c: 50, f: 9 } })]);
  let p = e.db.prepare("SELECT kcal, confirmed, contested FROM products").get(); assert.deepEqual({ ...p }, { kcal: 400, confirmed: 0, contested: 1 }, "a tie keeps what's shown, for review");
  await post(e, "/v1/foods", "c", [food({ per: { kcal: 302, p: 5, c: 50, f: 9 } })]);
  p = e.db.prepare("SELECT kcal, confirmed, contested FROM products").get(); assert.deepEqual({ ...p }, { kcal: 300, confirmed: 1, contested: 0 });
  assert.equal(e.db.prepare("SELECT COUNT(*) AS n FROM food_entries").get().n, 3, "every entry is kept");
});
test("a phone has one vote, its latest, and a reviewed product doesn't move", async () => {
  const e = env();
  for (let i = 0; i < 4; i++) await post(e, "/v1/foods", "a", [food({ per: { kcal: 300, p: 5, c: 50, f: 9 } })]);
  assert.equal(e.db.prepare("SELECT confirmed FROM products").get().confirmed, 0, "saying it four times isn't four phones");
  await post(e, "/v1/foods", "a", [food()]); assert.equal(e.db.prepare("SELECT kcal FROM products").get().kcal, 400, "a correction replaces its own entry");
  e.db.exec("UPDATE products SET locked = 1"); for (const i of ["b", "c", "d"]) await post(e, "/v1/foods", i, [food({ per: { kcal: 300, p: 5, c: 50, f: 9 } })]);
  assert.equal(e.db.prepare("SELECT kcal FROM products").get().kcal, 400);
});
test("impossible foods are kept but not shown, and unreadable ones are refused without holding up the rest", async () => {
  const e = env(), r = await post(e, "/v1/foods", "a", [food({ id: "bad", per: { kcal: 1674, p: 8, c: 60, f: 14 } }), food({ id: "nocode", barcode: "123" }), null]);
  assert.deepEqual(await r.json(), { kept: ["bad"], refused: ["nocode", ""] });
  assert.equal(e.db.prepare("SELECT COUNT(*) AS n FROM products").get().n, 0); assert.equal((await publishFoods(e, 1)).count, 0);
});
test("the list is written only when something changed, a page at a time, and the last one stays", async () => {
  const e = env(), ins = e.db.prepare("INSERT INTO products (barcode, name, base, kcal, p, c, f, updated_at) VALUES (?, 'It''s \"x\"', 'g', 1, 0, 0, 0, ?)");
  for (let i = 0; i < 4500; i++) ins.run(String(i).padStart(13, "0"), 5);
  const list = await rows(e); assert.equal(list.length, 4500); assert.equal(list[4499][0], "0000000004499"); assert.equal(list[0][1], 'It\'s "x"');
  const files = [...e.files.keys()]; assert.equal((await publishFoods(e, 2000)).unchanged, true); assert.deepEqual([...e.files.keys()], files);
  for (const at of [6, 7]) { e.db.exec(`UPDATE products SET updated_at = ${at} WHERE barcode = '0000000000001'`); await publishFoods(e, at * 1000); }
  assert.deepEqual([...e.files.keys()].sort(), ["jaskfit/foods.json", "jaskfit/foods/6000.json", "jaskfit/foods/7000.json"]);
});
test("exercises keep what the newer form adds, once per phone, whatever version sent them", async () => {
  const e = env(), old = { customId: "x1", name: " Viking  press ", part: "shoulders", equip: "machine" };
  const r = await post(e, "/v1/submissions", "a", [old, { ...old, customId: "x2", name: "Belt squat", part: "legs", tracks: "load", gear: "Belt", muscles: ["Quads"], typed: true }, { ...old, customId: "x3", part: "neck" }]);
  assert.deepEqual(await r.json(), { kept: ["x1", "x2"], refused: ["x3"] }); await post(e, "/v1/submissions", "a", [old]);
  assert.deepEqual(e.db.prepare("SELECT name, extra FROM submissions ORDER BY id").all().map(x => [x.name, JSON.parse(x.extra)]), [["Viking press", {}], ["Belt squat", { tracks: "load", muscles: ["Quads"], gear: "Belt", typed: true }]]);
});
test("too much is turned away, per phone and for everyone, and only the two routes exist", async () => {
  const e = env(), many = Array.from({ length: 50 }, (_, i) => food({ id: "f" + i }));
  for (let i = 0; i < 4; i++) assert.equal((await post(e, "/v1/foods", "a", many)).status, 202); assert.equal((await post(e, "/v1/foods", "a", many)).status, 429);
  e.db.exec("UPDATE usage SET n = 5000 WHERE who = 'all'"); assert.equal((await post(e, "/v1/foods", "b", [food()])).status, 429);
  assert.equal((await post(e, "/v1/other", "b", [food()])).status, 404); assert.equal((await post(env(), "/v1/foods", "b", [])).status, 400);
  assert.equal((await worker.fetch(new Request("https://x/v1/foods"), e)).status, 405);
  assert.equal((await worker.fetch(new Request("https://x/v1/foods", { method: "POST", body: "{" }), e)).status, 400);
});
test("choosing needs a vote", () => { assert.equal(choose([]), undefined); assert.equal(readFood({}), undefined); });
test("a food with no barcode is kept once for each phone and never published", async () => {
  const e = env(), own = x => food({ id: "soup", barcode: undefined, name: "Pumpkin soup", ...x });
  assert.deepEqual(await (await post(e, "/v1/foods", "a", [own()])).json(), { kept: ["soup"], refused: [] });
  await post(e, "/v1/foods", "a", [own({ name: "Pumpkin soup, thick" })]); await post(e, "/v1/foods", "a", [food()]);
  assert.deepEqual(e.db.prepare("SELECT food_id, name FROM own_foods").all().map(r => [r.food_id, r.name]), [["soup", "Pumpkin soup, thick"]]);
  assert.deepEqual((await rows(e)).map(r => r[1]), ["Oat bar"]);
});
