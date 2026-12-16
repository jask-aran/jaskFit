import { test } from "node:test";
import assert from "node:assert/strict";
import { dateKey, daysBetween, addDays, atHour, isDateKey, energyHistory, createEnergyEstimator, expenditure,
  HALF_LIFE_DAYS, KCAL_PER_KG, trend, weighIns, currentKg } from "../src/domain/calc.ts";
import { errors, simulation as noisyLog } from "./learning.mjs";
import { DEFAULT_SETTINGS } from "../src/domain/types.ts";
import { day, at, meal, weigh, range, localStore } from "./fixtures.mjs";

const estimate = (events, i = 28) => expenditure(events, DEFAULT_SETTINGS, day(i));
const weights = range(29, i => weigh(i));
const steady = [...weights, ...range(28, i => meal(i, 2650))];

function simulation(intakes, burn = 2650) {
  let kg = 80;
  const events = [weigh(0, kg)];
  for (const [i, kcal] of intakes.entries()) {
    kg += (kcal - burn) / KCAL_PER_KG;
    events.push(meal(i, kcal), weigh(i + 1, kg));
  }
  return events;
}

test("learns known expenditure in both directions and with uneven intake", () => {
  for (const intake of [
    () => 2650, () => 2250, () => 3050, i => i < 21 ? 2650 : 3450,
    i => i < 7 || i >= 21 ? 3050 : 2250,
    i => i < 7 || i >= 21 ? 2250 : 3050,
    i => i % 7 < 5 ? 2250 : 3650,
  ]) {
    const result = estimate(simulation(range(28, intake)).reverse());
    assert.equal(result.kcal, 2650);
    assert.equal(result.matchedDays, 28);
    assert.equal(result.confidence, 1);
  }
});

test("bounds early evidence and counts distinct observations, not just their span", () => {
  const on = energyHistory(steady, DEFAULT_SETTINGS);
  assert.equal(on(day(0)).kcal, 2430);
  assert.equal(on(day(2)).confidence, 0);
  assert.ok(on(day(7)).confidence < on(day(14)).confidence);
  assert.equal(on(day(21)).kcal, 2650);
  const sparse = [weigh(0), weigh(21, 81), ...range(21, i => meal(i, 2650))];
  const result = estimate(sparse, 21);
  assert.equal(result.weighedDays, 2);
  assert.ok(result.confidence <= 0.1);
  assert.ok(Math.abs(result.kcal - result.formula) < 25);
  const repeated = [...sparse, ...range(50, () => weigh(21, 81))];
  assert.deepEqual(estimate(repeated, 21), result);
  assert.equal(trend(weighIns(repeated)).length, 2);
});

test("unmarked breakfasts, missing days, and explicit partial days break the fit", () => {
  const breakfasts = estimate([...weights, ...range(28, i => meal(i, 500, 8))]);
  assert.equal(breakfasts.partialDays, 28);
  assert.equal(breakfasts.confidence, 0);
  assert.equal(breakfasts.kcal, breakfasts.formula);
  const incomplete = [...weights, ...range(28, i => meal(i, i % 4 === 0 ? 500 : 2650))];
  assert.equal(estimate(incomplete).measured, 2650);
  const gaps = [weigh(0), weigh(21), ...range(21, i => meal(i, 2650))];
  assert.equal(estimate(gaps.filter(e => e.at !== at(5, 12))).confidence, 0);
  assert.equal(estimate([...gaps, { kind: "intakeStatus", at: at(5), status: "partial" }]).confidence, 0);
  assert.equal(estimate([...weights, ...range(28, i => meal(i, 950, 8)), ...range(28, i => meal(i, 900, 19))]).measured, 1850);
});

test("manual confirmation persists, overrides inference and can be removed", async () => {
  const store = await localStore();
  for (let i = 0; i <= 4; i++) {
    await store.putEvent(weigh(i, 80 - i * 1000 / KCAL_PER_KG));
    if (i < 4) await store.putEvent(meal(i, 1500));
  }
  assert.equal(estimate(store.state.events, 4).measured, undefined);
  for (let i = 0; i < 4; i++) await store.setIntakeStatus(day(i), "complete");
  await store.startStore();
  assert.equal(estimate(store.state.events, 4).measured, 2500);
  await store.setIntakeStatus(day(2), "partial");
  assert.equal(estimate(store.state.events, 4).confidence, 0);
  await store.setIntakeStatus(day(2), "auto");
  assert.equal(estimate(store.state.events, 4).confirmedDays, 3);
  await assert.rejects(store.setIntakeStatus("2026-02-30", "complete"), /Invalid/);
});

test("no intake beyond the last weigh-in leaks into the estimate", () => {
  const base = steady.filter(e => e.at <= at(21));
  const different = [...base, ...range(7, i => meal(21 + i, 3450))];
  assert.equal(estimate(base).kcal, estimate(different).kcal);
  assert.deepEqual(estimate(steady), estimate([...steady, weigh(29, 140), meal(28, 500)]));
  assert.equal(currentKg([...steady, weigh(29, 140)], day(28)), 80);
  assert.equal(estimate([weigh(0), weigh(7), ...range(20, i => meal(i + 7, 2650))]).confidence, 0);
});

test("robust fit resists an outlier and discounts persistent scatter", () => {
  const outlier = steady.map(e => e.id === "w28" ? weigh(28, 83) : e);
  assert.equal(estimate(outlier).measured, 2650);
  const noisy = [...steady.filter(e => e.kind === "meal"), ...range(29, i => weigh(i, 80 + Math.sin(i * 51) * 1.2))];
  assert.ok(estimate(noisy).confidence < 0.9);
});

test("a logging break ages the learned estimate instead of resetting it", () => {
  const on = energyHistory(steady, DEFAULT_SETTINGS);
  const gap = on(day(56));
  assert.equal(gap.loggedDays, 0);
  assert.equal(gap.evidenceAge, 28);
  assert.ok(gap.kcal > gap.formula && gap.kcal < 2650);
  assert.equal(on(day(28 + HALF_LIFE_DAYS)).confidence, 0.5);
  assert.equal(on(day(28 + 365 * 5)).kcal, gap.formula);
  const resumed = [...steady, weigh(56), weigh(57), meal(56, 2750)];
  assert.equal(estimate(resumed, 57).kcal, on(day(57)).kcal);
});

test("local calendar math covers leap days and Sydney daylight saving", () => {
  assert.equal(isDateKey("2026-02-29"), false);
  assert.equal(isDateKey("2024-02-29"), true);
  for (const key of ["2026-04-04", "2026-10-03", "2024-02-28"]) {
    assert.equal(daysBetween(key, addDays(key, 7)), 7);
    const events = [];
    for (let i = 0; i <= 28; i++) {
      const d = addDays(key, i);
      assert.equal(dateKey(atHour(d, 12.5)), d);
      events.push({ ...weigh(i), at: atHour(d, 7) });
      if (i < 28) events.push({ ...meal(i, 2650), at: atHour(d, 12.5) });
    }
    assert.equal(expenditure(events, DEFAULT_SETTINGS, addDays(key, 28)).kcal, 2650);
  }
});

test("longer matched history improves the noisy simulation and still follows a sustained change", () => {
  const stable = errors({}, 12);
  assert.ok(stable.later < stable.day28, JSON.stringify(stable));
  for (const jump of [450, -450]) {
    const shifted = errors({ jump }, 12);
    assert.ok(shifted.day112 < shifted.day91 && shifted.day168 < 175, JSON.stringify(shifted));
  }
});

test("reference fits are causal and old observations stay discounted after a long break", () => {
  const { events } = noisyLog(127, { jump: 450 });
  const on = energyHistory(events, DEFAULT_SETTINGS);
  for (const d of [0, 29, 57, 82, 101, 133]) {
    const prefix = events.filter(e => e.at <= at(d));
    assert.deepEqual(on(day(d)), estimate(prefix, d));
  }
  const before = [...range(85, i => weigh(i)), ...range(84, i => meal(i, 2650))];
  const resumed = [...before, ...range(4, i => weigh(126 + i)), ...range(3, i => meal(126 + i, 2650))];
  assert.ok(estimate(resumed, 129).confidence < 0.5);
  assert.equal(estimate(resumed, 129).matchedDays, 3);
});

test("old stable history cannot pull a new level back after a sustained change", () => {
  for (const jump of [-450, 120, 450]) {
    const actual = 2650 + jump;
    const events = [...range(169, i => weigh(i)), ...range(168, i => meal(i, i < 84 ? 2650 : actual))];
    const on = energyHistory(events, DEFAULT_SETTINGS);
    assert.equal(on(day(84)).kcal, 2650);
    for (let i = 112; i <= 168; i++) assert.equal(on(day(i)).kcal, actual, "day " + i);
    // Rebuilding from a prefix finds the same change without seeing the future.
    for (const i of [90, 104, 125, 149]) {
      assert.deepEqual(on(day(i)), estimate(events.filter(e => e.at <= at(i)), i));
    }
  }
});

test("incremental estimates exactly match full recalculation after backfills, edits, gaps and switches", () => {
  const estimate = createEnergyEstimator();
  const { events } = noisyLog(237, { jump: 410, skipWeight: 0.15, skip: 0.03 });
  const first = estimate(events, DEFAULT_SETTINGS);
  const oldEnd = first(day(168));
  const partial = { kind: "intakeStatus", at: at(94), id: "partial", status: "partial" };
  const variants = [
    events.concat(meal(169, 2300)), events.concat(meal(168, 2350), weigh(169)),
    events.concat(meal(67, 700)), events.filter(e => e.id !== "w42"),
    events.filter(e => e.at < at(35) || e.at >= at(110)), events.concat(partial),
    events.concat({ ...partial, status: "complete" }), [...events].reverse(),
    events.slice(0, 10), [], steady, events,
  ];
  for (const rows of variants) {
    const incremental = estimate(rows, DEFAULT_SETTINGS);
    const full = energyHistory(rows, DEFAULT_SETTINGS);
    for (let i = -1; i <= 170; i++) assert.deepEqual(incremental(day(i)), full(day(i)));
  }
  const settings = { ...DEFAULT_SETTINGS, activity: 1.725 };
  assert.deepEqual(estimate(events, settings)(day(168)), energyHistory(events, settings)(day(168)));
  assert.deepEqual(first(day(168)), oldEnd);
});
