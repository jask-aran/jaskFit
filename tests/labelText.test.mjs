import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { bestLabel, labelAgrees, readLabelText, tableIn } from "../src/domain/labelText.ts";
import { createIngredientFlow, CHECK } from "../src/machines/ingredient.ts";

// What the phone's text reader saw in real photos of packs (words and corners only).
const labels = JSON.parse(fs.readFileSync(new URL("./labels.json", import.meta.url)));
for (const { name, want, words } of labels) test(`reads a label: ${name}`, () => {
  const r = readLabelText(words); assert(r?.sure);
  assert.deepEqual([r.label.kcal, r.label.p, r.label.c, r.label.f], want); assert.equal(r.label.perAmt, 100);
});
test("a label held sideways or upside down reads the same", () => {
  const { words, want } = labels[0];
  for (const turn of [([x, y]) => [-y, x], ([x, y]) => [-x, -y], ([x, y]) => [y, -x]]) {
    const r = readLabelText(words.map(([t, ...c]) => [t, ...[0, 2, 4, 6].flatMap(i => turn([c[i], c[i + 1]]))]));
    assert.deepEqual([r.label.kcal, r.label.p, r.label.c, r.label.f], want);
  }
});
test("a photo with no table gives nothing, and figures that disagree are never sure", () => {
  assert.equal(readLabelText([]), undefined);
  assert.equal(readLabelText([["Best", 0, 0, 40, 0, 40, 10, 0, 10], ["before", 50, 0, 90, 0, 90, 10, 50, 10], ["2027", 100, 0, 130, 0, 130, 10, 100, 10]]), undefined);
  const row = (t, v, y) => [[t, 0, y, 100, y, 100, y + 20, 0, y + 20], [v, 300, y, 360, y, 360, y + 20, 300, y + 20]];
  const r = readLabelText([["per", 240, 0, 280, 0, 280, 20, 240, 20], ["100g", 300, 0, 360, 0, 360, 20, 300, 20], ...row("Energy", "900kcal", 40), ...row("Fat", "2.0g", 80), ...row("Carbohydrate", "10g", 120), ...row("Protein", "5.0g", 160)]);
  assert.equal(r?.sure ?? false, false);
});
test("figures from a photo fill the form in the energy unit shown, keeping the barcode, and wait to be saved", async () => {
  const saved = [], shared = [], flow = sure => createIngredientFlow({ active: () => true, byCode: () => undefined, lookup: async () => null, add: () => {}, save: async f => (saved.push(f), f), share: f => shared.push(f), unitScale: () => 4.184,
    read: async () => ({ kind: "figures", sure, label: { kcal: 100, p: 1, c: 2, f: 3, perAmt: 100, perUnit: "ml", servingUnit: "ml", serving: 250 } }) });
  const f = flow(true); await f.scan("9300652801286"); await f.label(new Blob(), "");
  assert.equal(f.draft().kcal, 418); assert.equal(f.draft().barcode, "9300652801286"); assert.equal(f.canSave(), false); assert.equal(saved.length, 0);
  f.edit({ name: "Milk" }); await f.save();
  assert.equal(saved[0].base, "ml"); assert.equal(Math.round(saved[0].per.kcal), 100); assert.deepEqual(shared, saved);
  const g = flow(false); await g.label(new Blob(), "x"); assert.equal(g.note(), CHECK);
});
test("the table is found in a photo however it's turned, and a model's figures have to add up too", () => {
  const { words } = labels[0], up = tableIn(words), over = tableIn(words.map(([t, ...c]) => [t, ...c.map(v => -v)]));
  assert(up.w > 100 && up.h > 100); assert.equal(Math.round(over.w), Math.round(up.w)); assert.equal(Math.round(over.h), Math.round(up.h)); assert.equal(tableIn([]), undefined);
  const l = { kcal: 349, p: 12.8, c: 65.4, f: 1.3, perUnit: "g", perAmt: 100, servingUnit: "g" };
  assert(labelAgrees(l)); assert(!labelAgrees({ ...l, kcal: 1460 })); assert(!labelAgrees({ ...l, f: undefined })); assert(!labelAgrees({ ...l, c: 654 }));
});
test("two readings that match are sure; two that each add up but differ are checked", () => {
  const hundred = { kcal: 423, p: 12, c: 61.3, f: 11.3, perUnit: "g", perAmt: 100, servingUnit: "g" }, serve = { ...hundred, kcal: 101, p: 2.9, c: 14.6, f: 2.7 }, sure = label => ({ label, sure: true });
  assert.equal(bestLabel(sure(hundred), { ...hundred, serving: 23.8 }).sure, true); assert.equal(bestLabel(sure(hundred), { ...hundred, serving: 23.8 }).label.serving, 23.8);
  assert.deepEqual(bestLabel(sure(serve), hundred), { label: hundred, sure: false }, "the phone took the serving column");
  assert.deepEqual(bestLabel({ label: serve, sure: false }, hundred), { label: hundred, sure: true });
  assert.equal(bestLabel(undefined, hundred).sure, true); assert.deepEqual(bestLabel(sure(hundred), undefined), sure(hundred));
  assert.equal(bestLabel(sure(hundred), { ...hundred, p: undefined, c: 1 }).sure, false);
  assert.equal(bestLabel(sure({ ...hundred, kcal: 400, p: 10, c: 60, f: 13.3 }), { ...hundred, perUnit: "serving", perAmt: undefined, serving: 25, kcal: 100, p: 2.5, c: 15, f: 3.3 }).sure, true, "per serving, but the same food");
});
