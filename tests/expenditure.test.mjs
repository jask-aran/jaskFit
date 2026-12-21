import { test } from "node:test";
import assert from "node:assert/strict";
import { contextOffsets, energyPerKg, expenditureModel, relativeFatMass, startingBodyFat, whyItMoved } from "../src/domain/expenditure.ts";
import { DEFAULT_SETTINGS } from "../src/domain/types.ts";

const S = { ...DEFAULT_SETTINGS, sex: "m", age: 30, heightCm: 180, activity: 1.375, bodyFat: 15, bodyFatSource: "guide" };
// Seeded noise so the test is the same every run.
function rng(seed) { let s = seed; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }
function gauss(r) { const u = r() || 1e-9, v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
const date = i => { const d = new Date(2026, 0, 1 + i); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

// A simulated person with the model's own physics, a hidden offset (true activity + under-logging), and a plan.
function simulate({ days = 140, offset = 120, logBias = 0, plan, seed = 1, missing = 0.1, water = 0 }) {
  const r = rng(seed); let F = 12, L = 68, A = 0, bal = 0; const out = [], truth = [];
  for (let i = 0; i < days; i++) {
    const E = (370 + 21.6 * 1.375 * L) + A + offset;
    const I = plan(i, E);
    truth.push(E - logBias);  // what the model can learn in logged calories
    const kg = F + L + (water && i >= days / 2 && i < days / 2 + 10 ? -water : 0) + gauss(r) * 0.4;
    out.push({ date: date(i), ...(r() < missing ? {} : { kcal: I - logBias, carbKcal: 1000 }), trained: false,
      weighIns: r() < 0.85 ? [{ kg, context: "wake" }] : [] });
    const dE = I - E; bal += (dE - bal) / 7;
    A += ((bal < 0 ? -Math.min(150, 0.12 * -bal) : Math.min(100, 0.1 * bal)) - A) / 21;
    const p = Math.min(0.95, (bal < -100 ? 0.55 : 1) * 10.4 / (10.4 + F));
    L += p * dE / 1816; F += (1 - p) * dE / 9440;
  }
  if (!out[0].weighIns.length) out[0].weighIns = [{ kg: 80, context: "wake" }];
  return { days: out, truth };
}

test("starting body fat comes from a reading, your entry, waist or a formula, each with its spread", () => {
  assert.deepEqual(startingBodyFat({ ...S, bodyFatReadings: [{ at: 1, pct: 13, method: "dexa" }] }, 80), { pct: 13, sd: 1.5 });
  assert.equal(startingBodyFat(S, 80).sd, 5);
  assert.ok(Math.abs(relativeFatMass(180, 85, "m") - (64 - 20 * 180 / 85)) < 1e-9);
  const f = startingBodyFat({ ...S, bodyFat: undefined }, 80);
  assert.ok(f.pct > 10 && f.pct < 25 && f.sd === 6);
});

test("energy per kg follows the fat and lean split", () => {
  assert.ok(Math.abs(energyPerKg(12, 1) - 5903) < 15);
  assert.ok(Math.abs(energyPerKg(12, 0.55) - 7496) < 15);
});

test("it learns burn at maintenance, including steady under-logging, within its range", () => {
  const { days, truth } = simulate({ plan: (_, E) => E, logBias: 200, offset: 100 });
  const est = expenditureModel(days, S);
  const last = est.at(-1), err = last.kcal - truth.at(-1);
  assert.ok(Math.abs(err) < 120, `error ${err.toFixed(0)}`);
  let inside = 0; est.slice(42).forEach((d, i) => { if (truth[i + 42] >= d.lo && truth[i + 42] <= d.hi) inside++; });
  assert.ok(inside / (est.length - 42) > 0.6, `coverage ${(inside / (est.length - 42)).toFixed(2)}`);
  const live = expenditureModel(days, S, { smooth: false });
  assert.ok(live[5].sd > live.at(-1).sd * 1.5, "the range narrows as evidence comes in");
});

test("on a cut it tracks falling burn and adaptation", () => {
  const { days, truth } = simulate({ plan: (i, E) => i < 30 ? E : E - 600, offset: 100, seed: 3 });
  const est = expenditureModel(days, S);
  const err = est.at(-1).kcal - truth.at(-1);
  assert.ok(Math.abs(err) < 150, `error ${err.toFixed(0)}`);
  assert.ok(est.at(-1).adaptation < -40);
  const why = whyItMoved(est[30], est.at(-1));
  assert.ok(why.body < 0 && why.adaptation < 0);
  assert.ok(Math.abs(why.total - (why.body + why.adaptation + why.learned)) < 1e-9);
});

test("a two-kilo water drop barely moves the burn", () => {
  const base = expenditureModel(simulate({ plan: (_, E) => E, seed: 5 }).days, S);
  const wet = expenditureModel(simulate({ plan: (_, E) => E, seed: 5, water: 2 }).days, S);
  const worst = Math.max(...base.map((d, i) => Math.abs(d.kcal - wet[i].kcal)));
  assert.ok(worst < 200, `moved ${worst.toFixed(0)}`);
  assert.ok(Math.abs(base.at(-1).kcal - wet.at(-1).kcal) < 100);
});

test("day and bed readings are corrected by your own offsets", () => {
  const days = Array.from({ length: 10 }, (_, i) => ({ date: date(i), trained: false, weighIns: [{ kg: 80, context: "wake" }, { kg: 81.1, context: "bed", hoursAwake: 15 }] }));
  assert.ok(Math.abs(contextOffsets(days).bed - 1.1) < 1e-9);
  assert.equal(contextOffsets(days.slice(0, 2)).bed, 0.9);
});

test("a training day doesn't make the burn estimate jump", () => {
  const { days } = simulate({ plan: (_, E) => E - 400, seed: 4 });
  const live = expenditureModel(days.map((d, i) => ({ ...d, trained: i % 7 < 5 && i % 2 === 0 })), S, { smooth: false }).slice(56);
  const jump = live.slice(1).reduce((t, d, i) => t + Math.abs(d.kcal - live[i].kcal), 0) / (live.length - 1);
  assert.ok(jump < 20, `average daily jump ${jump.toFixed(0)}`);
});
