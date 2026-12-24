import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { LIBRARY, figureSlug } from "../src/domain/exercises.ts";

test("every built-in exercise has a figure and a still", () => {
  const drawn = new Set([...fs.readFileSync(new URL("../scripts/figures/exercises.py", import.meta.url), "utf8").matchAll(/^ {4}"([^"]+)": [a-z_]+\(/gm)].map(m => m[1]));
  for (const e of LIBRARY) { assert(drawn.has(e.name), e.name); assert(fs.existsSync(new URL(`../public/figures/${figureSlug(e.name)}.webp`, import.meta.url)), e.name); }
  assert.equal(new Set(LIBRARY.map(e => figureSlug(e.name))).size, LIBRARY.length);
});
