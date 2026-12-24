import assert from "node:assert/strict";
import { test } from "node:test";
import { sendable } from "../src/services/foodShare.ts";
test("foods you typed are sent, built-in ones and impossible barcodes aren't", () => {
  const f = x => sendable({ id: "a1", name: "Soup", base: "g", per: { kcal: 1, p: 0, c: 0, f: 0 }, units: [], ...x });
  assert(f({})); assert(f({ barcode: "9310072011691" })); assert(!f({ barcode: "123" })); assert(!f({ id: "gen-F000001" }));
});
