import { test } from "node:test";
import assert from "node:assert/strict";
import { readSettings } from "../src/domain/codec.ts";
import { createDiary, energyHistory, PRESETS } from "../src/domain/calc.ts";
import { createSettingField, openProfile } from "../src/machines/profile.ts";
import { profileOn } from "../src/domain/profile.ts";
import { DEFAULT_SETTINGS } from "../src/domain/types.ts";
import { at, day, meal, weigh, range, localStore } from "./fixtures.mjs";

const goal = { kind: "goal", id: "goal", from: day(0), at: at(0), targetKg: 75, targetDate: day(70),
  kcal: 2150, split: PRESETS.Balanced, baseline: { kg: 80, maintenance: 2430 } };
const events = [goal, ...range(57, i => weigh(i)), ...range(56, i => meal(i, 2650))];

test("a numeric setting commits its last keystroke once and a late save leaves the next edit alone", async () => {
  const store = await localStore();
  await store.putEvent(weigh(0));
  const changes = [];
  const field = createSettingField("heightCm", () => store.state.settings, command => {
    changes.push(command);
    return store.saveProfile(command);
  });
  for (const height of [undefined, 1, 18, 182]) field.input(height, at(1));
  assert.equal(changes.length, 0);
  assert.equal(field.value(), 182);
  assert.equal(store.state.settings.heightCm, 178);
  const first = field.commit();
  assert.equal(field.commit(), first);
  field.input(183, at(1));
  await first;
  assert.equal(field.value(), 183);
  assert.equal(store.state.settings.heightCm, 182);
  await field.commit();
  await field.commit();
  assert.equal(changes.length, 2);
  assert.equal(store.state.settings.heightCm, 183);
  assert.equal(store.state.settings.profileHistory.length, 1);
  assert.equal(profileOn(store.state.settings, day(0)).heightCm, 178);
  field.input(undefined, at(1));
  await assert.rejects(field.commit(), /Invalid height/);
  assert.equal(field.value(), 183);
  field.input(176, at(1));
  await store.saveSettings({ heightCm: 180 }, at(1));
  await assert.rejects(field.commit(), /profile has changed/);
  assert.equal(field.value(), 180);
});

test("an optional numeric field can clear its value without erasing yesterday's profile", async () => {
  const store = await localStore();
  await store.saveSettings({ bodyFat: 17 }, at(0));
  await store.putEvent(weigh(0));
  const field = createSettingField("bodyFat", () => store.state.settings, store.saveProfile);
  field.input(undefined, at(1));
  assert.equal(field.value(), undefined);
  await field.commit();
  assert.equal(field.value(), undefined);
  assert.equal(profileOn(store.state.settings, day(0)).bodyFat, 17);
});

test("profile restore shows the latest actual weight, preserves its photos and never infers an observation", async () => {
  const store = await localStore();
  const actual = { ...weigh(1, 82.125), photos: ["local-photo:portrait"] };
  await store.putEvents([weigh(0, 79), actual, weigh(4, 99)]);
  const open = i => openProfile(store.state.events, store.state.settings, true, at(i, 13));
  const untouched = open(2);
  assert.equal(untouched.kg(), 82.125);
  await store.saveProfile(untouched.build());
  assert.equal(store.state.events.length, 3);
  const correction = open(1);
  correction.measure(81.25);
  await store.saveProfile(correction.build());
  assert.deepEqual(store.state.events[1], { ...actual, kg: 81.25 });
  const fresh = open(2);
  fresh.measure(81.25);
  await store.saveProfile(fresh.build());
  await store.startStore();
  assert.equal(store.state.events.length, 4);
  assert.equal(store.state.events[2].at, at(2, 13));
  assert.equal(store.state.events[2].kg, 81.25);
  assert.deepEqual(store.state.events[2].photos, []);
});

test("profile changes are confirmed together, guard edited fields and merge unrelated sync", async () => {
  const store = await localStore();
  await store.putEvent(weigh(1));
  const open = () => openProfile(store.state.events, store.state.settings, true, at(2));
  const editor = open();
  editor.change({ age: undefined });
  assert.equal(editor.invalid(), true);
  editor.change({ age: 32, heightCm: 181 });
  assert.equal(store.state.settings.age, 30);
  assert.equal(editor.invalid(), false);
  await store.saveSettings({ unit: "kJ" }, at(2));
  await store.saveProfile(editor.build());
  assert.equal(store.state.settings.age, 32);
  assert.equal(store.state.settings.unit, "kJ");
  assert.equal(profileOn(store.state.settings, day(1)).age, 30);
  const stale = open();
  stale.change({ age: 41 });
  stale.measure(75);
  await store.saveSettings({ age: 37 }, at(2));
  await assert.rejects(store.saveProfile(stale.build()), /profile has changed/);
  assert.equal(store.state.settings.age, 37);
  assert.equal(store.state.events.length, 1);
  const reading = open();
  reading.measure(75);
  await store.putEvent(weigh(2, 76));
  await assert.rejects(store.saveProfile(reading.build()), /weigh-in has changed/);
  assert.equal(store.state.events[1].kg, 76);
});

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
