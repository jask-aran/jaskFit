import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { LIBRARY, figureSlug } from "../src/domain/exercises.ts";

test("every built-in exercise has a figure and a still", () => {
  const drawn = JSON.parse(fs.readFileSync(new URL("../scripts/figures/figures.json", import.meta.url)));
  for (const e of LIBRARY) { assert(drawn[e.name], e.name); assert(fs.existsSync(new URL(`../public/figures/${figureSlug(e.name)}.webp`, import.meta.url)), e.name); }
  assert.equal(new Set(LIBRARY.map(e => figureSlug(e.name))).size, LIBRARY.length);
});
