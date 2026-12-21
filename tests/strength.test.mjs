import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCatalog, CATALOG, patternOf, readPublished, withExtras } from "../src/domain/catalog.ts";
import { repSlope, scoreAt, strengthIndex, workChange, workPerSet } from "../src/domain/strength.ts";

const DAY = 864e5, T0 = new Date(2026, 0, 5, 18).getTime(); // a Monday
// A lifter whose strength rises a set % a week, lifting at 5 to 10 reps on a true curve ln(load) = a − 0.03 × reps.
function log(weeks, gainPerWeek, lifts, swapAt) {
  const events = [];
  for (let w = 0; w < weeks; w++) for (let d of [0, 3]) {
    const at = T0 + (w * 7 + d) * DAY, f = (1 + gainPerWeek) ** (w + d / 7);
    const sets = lifts.flatMap((l, i) => {
      const name = swapAt !== undefined && w >= swapAt && i === 0 ? "Incline bench press, barbell" : l.name;
      return [5, 8, 10].map((r, k) => ({ id: `s${w}-${d}-${i}-${k}`, exercise: name, kind: "strength", reps: r, loadKg: Math.round(l.e1 * f * Math.exp(-0.03 * r) * 2) / 2 }));
    });
    events.push({ id: `w${w}-${d}`, kind: "workout", name: "Lift", at, status: "completed", endedAt: at + 3600e3, activeMs: 3600e3, sets });
  }
  return events;
}
const LIFTS = [{ name: "Incline bench press, dumbbell", e1: 50 }, { name: "Back squat, barbell", e1: 140 }, { name: "Lat pulldown, cable", e1: 90 }, { name: "Romanian deadlift, barbell", e1: 120 }];

test("movements group variants and patterns come from names", () => {
  const v = CATALOG.variant("Incline bench press, dumbbell");
  assert.equal(v.movement.name, "Incline bench press"); assert.equal(v.variant.label, "dumbbell");
  assert.ok(v.movement.variants.length >= 3);
  assert.notEqual(CATALOG.variant("Bench press, barbell").movement.id, v.movement.id);
  assert.equal(CATALOG.variant("Lying leg curl").movement.pattern, "legs");
  assert.equal(CATALOG.variant("Bicep curl, cable").movement.pattern, "pull");
  assert.equal(CATALOG.variant("Romanian deadlift, barbell").movement.pattern, "hinge");
  assert.equal(CATALOG.variant("Pull-up, assisted").variant.tracks, "assisted");
  assert.equal(CATALOG.variant("Pull-up").variant.tracks, "bodyweight");
  assert.equal(patternOf("Landmine press", "other"), "push");
  const custom = buildCatalog().variant("Zercher squat");
  assert.equal(custom.movement.source, "custom"); assert.equal(custom.movement.pattern, "legs");
});

test("the rep curve is fitted from your own best sets and bounded", () => {
  const sets = [5, 8, 10, 12].map(r => ({ reps: r, load: 100 * Math.exp(-0.03 * r) }));
  assert.ok(Math.abs(repSlope(sets, 8) - 0.03) < 1e-6);
  assert.equal(repSlope([{ reps: 5, load: 100 }], 5), 1 / 35);
  assert.ok(Math.abs(scoreAt(sets, 8, 0.03) - 100 * Math.exp(-0.24)) < 1e-6);
});

test("the index follows real strength gain and starts at 100", () => {
  const idx = strengthIndex(log(20, 0.005, LIFTS));
  assert.equal(Math.round(idx[0].index), 100);
  const gain = idx.at(-1).index / 100 - 1, truth = 1.005 ** 19 - 1;
  assert.ok(Math.abs(gain - truth) < 0.03, `index gain ${gain.toFixed(3)} vs ${truth.toFixed(3)}`);
  assert.ok(idx.at(-1).lo < idx.at(-1).index && idx.at(-1).hi > idx.at(-1).index);
});

test("a flat lifter stays near 100 and swapping a variant doesn't jump the line", () => {
  const flat = strengthIndex(log(16, 0, LIFTS));
  assert.ok(flat.every(w => Math.abs(w.index - 100) < 1.5));
  const swapped = strengthIndex(log(16, 0, LIFTS, 8));
  assert.ok(swapped.every(w => Math.abs(w.index - 100) < 2), swapped.map(w => w.index.toFixed(1)).join(" "));
});

test("the index rebases on a goal start", () => {
  const events = log(12, 0.01, LIFTS), base = new Date(T0 + 42 * DAY);
  const key = `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, "0")}-${String(base.getDate()).padStart(2, "0")}`;
  const idx = strengthIndex(events, () => undefined, key);
  const at = idx.find(w => w.week === key);
  assert.ok(at && Math.abs(at.index - 100) < 1e-9);
  assert.ok(idx[0].index < 100);
});

test("work per hard set groups by pattern with equal weight, and compares like with like", () => {
  const events = log(8, 0.01, LIFTS);
  const last = new Date(T0 + 7 * 7 * DAY + 3 * DAY), through = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, "0")}-${String(last.getDate()).padStart(2, "0")}`;
  const w = workPerSet(events, "2026-01-01", through);
  assert.deepEqual(Object.keys(w.by).sort(), ["hinge", "legs", "pull", "push"]);
  assert.ok(w.headline > 0);
  const ch = workChange(events, through);
  assert.ok(ch > 0.02 && ch < 0.06, String(ch));
});

test("your own exercises join the catalog in their group, and a published name can take over a typed one", () => {
  const mine = [{ id: "a", name: "Belt squat", part: "legs", equip: "machine", createdAt: 1 }];
  const cat = withExtras(undefined, mine);
  const hit = cat.variant("belt squat");
  assert.equal(hit.movement.region, "legs");
  assert.equal(hit.variant.equipment, "machine");
  assert.equal(hit.variant.source, "custom");
  assert.equal(hit.movement.pattern, "legs");
  const pub = readPublished({ version: 2, exercises: [{ name: "Pendulum squat", part: "legs", equip: "machine", replaces: ["Pendlum squat"] }, { name: 3 }] });
  assert.equal(pub.exercises.length, 1);
  const cat2 = withExtras(pub, mine);
  assert.equal(cat2.variant("Pendlum squat").variant.name, "Pendulum squat");
  assert.equal(cat2.variant("Pendulum squat").variant.source, "official");
  assert.equal(readPublished({ exercises: [] }), undefined);
});
