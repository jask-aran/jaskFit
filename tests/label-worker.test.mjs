import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import worker from "../worker/catalog/index.js";
import { toLabel } from "../worker/catalog/labels.js";

function env(x = {}) {
  const db = new DatabaseSync(":memory:"), photos = new Map(); db.exec(readFileSync(new URL("../worker/catalog/schema.sql", import.meta.url), "utf8"));
  const prepare = sql => { const s = db.prepare(sql); let a = []; const q = { bind(...v) { a = v; return q; }, async first() { return s.get(...a) ?? null; }, async run() { return s.run(...a); } }; return q; };
  return { db, photos, DB: { prepare }, LABELS: { put: async (k, v) => { photos.set(k, v); } }, ...x };
}
const jpeg = new Uint8Array([0xff, 0xd8, 1, 2]), id = "scan-0001";
const send = (e, meta, photo) => { const f = new FormData(); f.set("meta", JSON.stringify({ id, install: "a", ...meta })); if (photo) f.set("photo", new Blob([photo])); return worker.fetch(new Request("https://x/v1/labels", { method: "POST", body: f }), e); };
const said = { per: "100g", kj: 1770, kcal: null, protein: 12, carbs: 61.3, fat: 11.3, serving: 23.8, serving_unit: "g" };

test("a model's answer becomes a label only as far as it's numbers", () => {
  assert.deepEqual(toLabel(said), { kcal: 423, p: 12, c: 61.3, f: 11.3, perUnit: "g", perAmt: 100, servingUnit: "g", serving: 23.8 });
  assert.equal(toLabel({ ...said, per: "serving", serving: 250, serving_unit: "ml" }).perUnit, "serving");
  for (const bad of [null, "x", { ...said, per: "none" }, { per: "100g", kcal: "400", protein: -1, carbs: null, fat: null }]) assert.equal(toLabel(bad), undefined);
});
test("a photo is kept without a key, asks the model with one, and what was saved joins the same row", async t => {
  let asked = 0; t.mock.method(globalThis, "fetch", async (url, o) => { asked++; const b = JSON.parse(o.body); assert.match(b.messages[0].content[1].image_url.url, /^data:image\/jpeg;base64,\/9gBAg==$/); return Response.json({ choices: [{ message: { content: "```json\n" + JSON.stringify(said) + "\n```" } }], usage: { cost: 0.0002 } }); });
  const e = env(); let r = await send(e, { ask: true, sure: false, words: [["Energy", 0]] }, jpeg);
  assert.equal(r.status, 202); assert.deepEqual(await r.json(), { label: null }); assert.equal(asked, 0); assert.equal(e.photos.size, 1);
  e.OPENROUTER_KEY = "k"; assert.equal((await (await send(e, { ask: true }, jpeg)).json()).label, null); assert.equal(asked, 0, "a key alone doesn't switch it on");
  e.LABEL_LIVE = "on"; r = await send(e, { ask: true }, jpeg); assert.equal((await r.json()).label.kcal, 423); assert.equal(asked, 1);
  assert.equal((await send(e, { ask: false }, jpeg)).status, 202); assert.equal(asked, 1);
  await send(e, { final: { name: "Crispbread" }, barcode: "9310072004075" });
  const row = e.db.prepare("SELECT * FROM label_scans").get(); assert.equal(JSON.parse(row.final).name, "Crispbread"); assert.equal(JSON.parse(row.words)[0][0], "Energy"); assert.equal(row.cost, 0.0002); assert.equal(row.sure, 0);
  assert.equal((await send(e, { install: "b", final: { name: "Not mine" } })).status, 400, "another phone can't change it");
});
test("a model that fails costs the figures, not the photo; junk and floods are refused", async t => {
  t.mock.method(globalThis, "fetch", async () => new Response("no credit", { status: 402 })); t.mock.method(console, "error", () => {});
  const e = env({ OPENROUTER_KEY: "k", LABEL_LIVE: "on" }), r = await send(e, { ask: true }, jpeg); assert.equal(r.status, 202); assert.deepEqual(await r.json(), { label: null }); assert.match(e.db.prepare("SELECT model_read AS m FROM label_scans").get().m, /402/);
  assert.equal((await send(e, {}, new Uint8Array([1, 2, 3]))).status, 400); assert.equal((await send(e, { id: "../x" }, jpeg)).status, 400);
  e.db.exec("UPDATE usage SET n = 400 WHERE who = 'labels:a'"); assert.equal((await send(e, {}, jpeg)).status, 429);
});
