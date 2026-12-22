import { test } from "node:test";
import assert from "node:assert/strict";
import { barcodeKey } from "../src/domain/barcode.ts";
import { productFood, readProducts } from "../src/domain/products.ts";
import { readFood } from "../worker/catalog/foods.js";

test("the shared list survives a bad row, and says when only one person has said so", () => {
  const good = ["9300652801286", "Bites", "Brand", "g", 352, 9.7, 71.1, 0.8, [{ label: "serving (50 g)", amt: 50 }, { label: "", amt: 0 }], 0];
  const p = readProducts({ version: 3, foods: [good, ["x"], [...good.slice(0, 4), "no", ...good.slice(5)]] });
  assert.equal(p.foods.size, 1);
  const f = productFood(p.foods.get("9300652801286"), "9300652801286", "id");
  assert.equal(f.unconfirmed, true); assert.deepEqual(f.units, [{ label: "serving (50 g)", amt: 50 }]);
  assert.equal("unconfirmed" in productFood([...good.slice(0, 9), 1], "1", "id"), false);
  for (const bad of [null, {}, { version: "1", foods: [] }, { version: 1 }]) assert.equal(readProducts(bad), undefined);
});
test("the phone and the server agree on a barcode's key", () => {
  for (const code of ["9300652801286", "09300652801286", "036000291452", "0036000291452", "50457236", "9300652801287", "abc"]) {
    const s = readFood({ id: "a", barcode: code, name: "X", base: "g", per: { kcal: 100, p: 5, c: 15, f: 2 }, units: [] });
    assert.equal(barcodeKey(code) ?? undefined, s?.barcode ?? undefined, code);
  }
});
