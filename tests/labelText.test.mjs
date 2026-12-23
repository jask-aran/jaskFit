import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { bestLabel, betterRead, labelAgrees, packIn, readLabelText, tableIn } from "../src/domain/labelText.ts";

// What the phone's text reader saw in real photos of packs (words and corners only).
const labels = JSON.parse(fs.readFileSync(new URL("./labels.json", import.meta.url)));
const noodles = JSON.parse(fs.readFileSync(new URL("./noodles.json", import.meta.url)));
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
test("figures read into the print beside them are cut free, and the columns say how big a serving really is", () => {
  const r = readLabelText(noodles); assert(r.sure);
  assert.deepEqual([r.label.kcal, r.label.p, r.label.c, r.label.f], [425, 8.2, 68, 13], "the 100 g column, though the serving's was read more cleanly");
  assert.equal(r.label.serving, 119, "the pack says 546 g, with the water");
  const t = tableIn(noodles); assert(t.x + t.w < 1150, "the ingredients beside it aren't in the table");
});
test("two looks at a label: the same twice is sure, two answers are checked", () => {
  const a = { kcal: 425, p: 8.2, c: 68, f: 13, perUnit: "g", perAmt: 100, servingUnit: "g" }, b = { ...a, kcal: 502, p: 9.8, c: 81, f: 15 };
  assert.equal(betterRead({ label: a, sure: false }, { label: a, sure: true }).sure, true); assert.deepEqual(betterRead({ label: b, sure: true }, { label: a, sure: true }), { label: a, sure: false });
  assert.equal(betterRead({ label: b, sure: false }, { label: a, sure: true }).label, a); assert.equal(betterRead(undefined, undefined), undefined); assert.equal(betterRead({ label: a, sure: true }, { label: { ...b, p: undefined }, sure: false }).label, a);
});
test("a figure that isn't the same share of its serving as the rest was misread, so the label isn't sure", () => {
  const at = (t, x, y) => [t, x, y, x + 60, y, x + 60, y + 20, x, y + 20], label = fat => [at("Serving", 200, 0), at("100g", 320, 0), ...[["Energy", "571kJ", "2040kJ"], ["Protein", "2.2g", "7.9g"], ["Fat", "6.5g", fat], ["Carbohydrate", "16.7g", "59.5g"], ["Sodium", "192mg", "687mg"]].flatMap(([n, a, b], i) => [at(n, 0, 40 + i * 40), at(a, 200, 40 + i * 40), at(b, 320, 40 + i * 40)])];
  const right = readLabelText(label("23.4g")); assert.deepEqual([right.sure, right.label.kcal, right.label.f, right.label.serving], [true, 488, 23.4, 28]);
  const wrong = readLabelText(label("28.4g")); assert.equal(wrong.label.f, 28.4); assert.equal(wrong.sure, false, "its energy alone is near enough to pass");
});
test("what a whole pack holds: its net weight, else its servings times the size of one", () => {
  const row = (text, y) => text.split(" ").map((t, i) => [t, i * 100, y, i * 100 + 90, y, i * 100 + 90, y + 20, i * 100, y + 20]), read = (...lines) => packIn(lines.flatMap((l, i) => row(l, i * 40)));
  assert.deepEqual(labels.map(l => packIn(l.words)?.amt), [435, 1116, 500, undefined, 1000, undefined], "29 of 15 g, 36 of 31 g, 10 of 50 g, 4 of 250 ml; the others don't say");
  assert.deepEqual(read("Servings per package: 4", "Serving size: 102 g"), { amt: 408, unit: "g" });
  assert.deepEqual(read("Servings per package: 3.2", "Serving size: 125 g"), { amt: 400, unit: "g" });
  assert.deepEqual(read("Servings per pack: 4", "Serving size: 102 g", "Net Weight 410 g"), { amt: 410, unit: "g" });
  assert.deepEqual(read("1.25 L e"), { amt: 1250, unit: "ml" }); assert.deepEqual(read("410g NET"), { amt: 410, unit: "g" });
  assert.equal(read("Serving size: 30 g", "Protein 12 g"), undefined); assert.equal(read("Servings per package: 100 g", "Serving size: 30 g"), undefined);
});
