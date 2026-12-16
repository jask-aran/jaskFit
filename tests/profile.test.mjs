import { test } from "node:test";
import assert from "node:assert/strict";
import { readSettings } from "../src/domain/codec.ts";
import { createDiary, energyHistory, PRESETS } from "../src/domain/calc.ts";
import { profileOn } from "../src/domain/profile.ts";
import { DEFAULT_SETTINGS } from "../src/domain/types.ts";
import { at, day, meal, weigh, range, localStore } from "./fixtures.mjs";

const goal = { kind: "goal", id: "goal", from: day(0), at: at(0), targetKg: 75, targetDate: day(70),
  kcal: 2150, split: PRESETS.Balanced, baseline: { kg: 80, maintenance: 2430 } };
const events = [goal, ...range(57, i => weigh(i)), ...range(56, i => meal(i, 2650))];

test("a profile edit cannot reclassify prior intake, erase a fit, or recalculate historical goals", async () => {
  const store = await localStore();
  await store.putEvents(events);
  const before = energyHistory(events, DEFAULT_SETTINGS);
  const prior = createDiary(events);
  await store.saveSettings({ activity: 1.9 }, at(56));
  await store.startStore();
  const after = energyHistory(store.state.events, store.state.settings);
  const current = createDiary(store.state.events, store.state.settings);
  for (let i = 0; i < 56; i++) {
    assert.deepEqual(after(day(i)), before(day(i)));
    assert.deepEqual(current.day(day(i)).target, prior.day(day(i)).target);
  }
  const now = after(day(56));
  assert.equal(now.formula, 3358);
  assert.equal(now.kcal, 2650);
  assert.equal(now.partialDays, 0);
  assert.equal(now.matchedDays, 28);
  const backup = JSON.parse(store.exportData());
  const copy = await localStore();
  await copy.importData(backup);
  await copy.startStore();
  assert.deepEqual(energyHistory(copy.state.events, copy.state.settings)(day(56)), now);
});

test("one profile boundary per changed day and none for units, initial setup or reversions", async () => {
  const store = await localStore();
  await store.saveSettings({ heightCm: 170 }, at(0));
  assert.equal(store.state.settings.profileHistory, undefined);
  await store.putEvent(weigh(0));
  await store.saveSettings({ unit: "kJ" }, at(1));
  assert.equal(store.state.settings.profileHistory, undefined);
  await store.saveSettings({ heightCm: 1 }, at(1));
  await store.saveSettings({ heightCm: 18 }, at(1));
  await store.saveSettings({ heightCm: 182, bodyFat: 18.5 }, at(1));
  assert.equal(store.state.settings.profileHistory.length, 1);
  assert.equal(profileOn(store.state.settings, day(0)).heightCm, 170);
  assert.equal(profileOn(store.state.settings, day(1)).heightCm, 182);
  await store.saveSettings({ bodyFat: undefined }, at(2));
  await store.saveSettings({ age: 31 }, at(3));
  await store.saveSettings({ age: 30 }, at(3));
  assert.equal(store.state.settings.profileHistory.length, 2);
  assert.equal(profileOn(store.state.settings, day(1)).bodyFat, 18.5);
  assert.equal(profileOn(store.state.settings, day(2)).bodyFat, undefined);
  assert.equal(profileOn(store.state.settings, day(50)).age, 30);
  assert.equal(store.state.settings.unit, "kJ");
});

test("malformed and nonchronological profile archives are rejected at the backup boundary", () => {
  const profile = { ...DEFAULT_SETTINGS };
  const row = { before: day(3), profile };
  for (const rows of [
    [row, row], [row, { ...row, before: day(2) }], [{ ...row, before: "2026-02-31" }],
    [{ ...row, profile: { ...profile, heightCm: NaN } }], [{ ...row, profile: {} }],
  ]) assert.throws(() => readSettings({ profileHistory: rows }), /Invalid/);
});
