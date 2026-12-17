import { test } from "node:test";
import assert from "node:assert/strict";
import { dayView, goalOn, oneItemMeal, fridge, cookBalance, PRESETS, withMeal } from "../src/domain/calc.ts";
import { fromCook, fromFood, fromRecipe, sumOf } from "../src/domain/entry.ts";
import { openProfile } from "../src/machines/profile.ts";
import { readBackup, readEvent, readFood, readSettings } from "../src/domain/codec.ts";
import { at, day, food, localStore, macros, meal, memoryStorage, recipe, weigh } from "./fixtures.mjs";

const pot = { kind: "cook", id: "c", at: at(0), name: "Porridge", cookedG: 100, ingredients: [fromFood(food())] };
const portion = n => oneItemMeal(at(0, 10), fromCook(pot, n));
const cookPlan = (grams, template) => ({
  cook: { ...pot, recipeId: template.id }, template,
  portion: { at: { band: "Breakfast", day: day(0) }, grams, mealId: "meal", itemId: "item" },
});
const goal = { id: "goal", kind: "goal", at: at(0), from: day(0), kcal: 2050, split: PRESETS.Protein };

function instrumented() {
  const storage = memoryStorage();
  const write = storage.setItem;
  return Object.assign(storage, {
    fail: false, count: 0,
    setItem(k, v) {
      if (this.fail) throw new Error("QuotaExceededError");
      this.count++;
      write(k, v);
    },
  });
}

test("an unsuccessful save cannot leak into another write, reload or undo", async () => {
  const disk = instrumented();
  const store = await localStore(disk);
  await store.putEvent(weigh(0));
  const before = store.exportData();
  disk.fail = true;
  await assert.rejects(store.putEvent(meal(0, 400)), /QuotaExceededError/);
  await assert.rejects(store.deleteEvent(weigh(0)), /QuotaExceededError/);
  await assert.rejects(store.saveSettings({ unit: "kJ" }), /QuotaExceededError/);
  await assert.rejects(store.saveCook(cookPlan(50, recipe("r", ...pot.ingredients))), /QuotaExceededError/);
  assert.equal(store.exportData(), before);
  assert.equal(store.state.settings.unit, "kcal");
  assert.equal(store.state.events.length, 1);
  assert.equal(store.state.recipes.length, 0);
  assert.equal(store.storeStatus().phase, "error");
  disk.fail = false;
  await store.putEvent(weigh(1));
  await store.startStore();
  assert.deepEqual(store.state.events.map(e => e.id), ["w0", "w1"]);
  assert.equal(store.storeStatus().phase, "ready");
  assert.equal(disk.count, 2);
});

test("moving an event, replacing a goal, undoing and reloading use atomic local writes", async () => {
  const disk = instrumented();
  const store = await localStore(disk);
  const initial = meal(0, 320);
  await store.putEvents([initial, goal, weigh(0)]);
  assert.equal(disk.count, 1);
  const moved = { ...initial, at: at(1) };
  await store.putEvent(moved);
  assert.equal(disk.count, 2);
  assert.equal(dayView(store.state.events, day(0)).total.kcal, 0);
  assert.equal(dayView(store.state.events, day(1)).total.kcal, 320);
  const raw = JSON.parse(disk.getItem("cal.v1"));
  assert.equal(raw.root["day-" + day(1)].events[0].id, initial.id);
  assert.deepEqual(raw.root["day-" + day(0)].events.map(e => e.id), ["w0"]);
  const second = { ...goal, id: "second", kcal: 2400 };
  await store.putEvent(second);
  assert.equal(store.state.events.filter(e => e.kind === "goal").length, 1);
  assert.equal(goalOn(store.state.events, day(1)).kcal, 2400);
  // A stale Undo must leave both the moved item and the other record intact.
  await assert.rejects(store.deleteEvents([initial, second]), /meal has changed/);
  assert.equal(store.state.events.length, 3);
  await store.deleteEvents([moved, second]);
  await store.startStore();
  assert.deepEqual(store.state.events.map(e => e.id), ["w0"]);
  assert.equal(disk.count, 4);
});

test("saving an actual cook and its recipe and meal is a single transaction", async () => {
  const disk = instrumented();
  const store = await localStore(disk);
  const template = recipe("r", ...pot.ingredients);
  await store.saveCook(cookPlan(60.2, template));
  assert.equal(disk.count, 1);
  assert.equal(fridge(store.state.events)[0].left, 39.8);
  const part = portion(39.8);
  assert.equal(cookBalance(pot, withMeal(store.state.events, part)), 0);
  await store.putEvent(part);
  await assert.rejects(store.putEvent(portion(0.1)), /than is left/);
  await assert.rejects(store.putEvent({ ...pot, cookedG: 99.9 }), /than is left/);
  await assert.rejects(store.putEvents([weigh(1), { kind: "discard", id: "d", at: at(1), cookId: pot.id, g: 1 }]), /than is left/);
  assert.equal(disk.count, 2);
  assert.equal(fridge(store.state.events).length, 0);
  await store.deleteEvent(part);
  await store.startStore();
  assert.equal(fridge(store.state.events)[0].left, 39.8);
  await store.deleteEvent({ ...pot, recipeId: template.id });
  await assert.rejects(store.putEvent(portion(1)), /no longer/);
  assert.ok(Math.abs(dayView(store.state.events, day(0)).total.kcal - 120.4) < 1e-9);
  await store.putEvent(pot);
  assert.equal(fridge(store.state.events)[0].left, 39.8);
});

test("queued writes see earlier actions, including a failed action and simultaneous workout sets", async () => {
  const store = await localStore();
  await store.putEvent(pot);
  const results = await Promise.allSettled([store.putEvent(portion(75)), store.putEvent(portion(30)), store.putEvent(portion(25))]);
  assert.deepEqual(results.map(r => r.status), ["fulfilled", "rejected", "fulfilled"]);
  const session = await store.startWorkout("Gym", at(1));
  await Promise.all(["a", "b", "c"].map(id => store.updateWorkout(session.id, {
    type: "putSet", set: { kind: "strength", id, exercise: "Pull-up", reps: 5, loadKg: 0 },
  })));
  await Promise.all([store.saveSettings({ unit: "kJ" }), store.saveSettings({ age: 42 })]);
  await store.startStore();
  assert.equal(store.state.events.find(e => e.id === session.id).sets.length, 3);
  assert.equal(store.state.settings.unit, "kJ");
  assert.equal(store.state.settings.age, 42);
});

test("stale meal edits, deletes and undo cannot overwrite another revision", async () => {
  const disk = instrumented();
  const store = await localStore(disk);
  const initial = meal(0, 400);
  await store.putEvent(initial, "absent");
  const opened = store.state.events[0];
  const updated = { ...opened, at: at(0, 15) };
  const outcomes = await Promise.allSettled([
    store.putEvent(updated, opened),
    store.putEvent({ ...opened, at: at(0, 17) }, opened),
    store.deleteEvent(opened),
  ]);
  assert.deepEqual(outcomes.map(o => o.status), ["fulfilled", "rejected", "rejected"]);
  assert.equal(store.state.events[0].at, updated.at);
  await store.deleteEvent(updated);
  await assert.rejects(store.putEvent(updated, opened), /meal has changed/);
  await store.putEvent(initial, "absent");
  await assert.rejects(store.putEvent(updated, "absent"), /meal has changed/);
  await store.startStore();
  assert.equal(store.state.events[0].at, initial.at);
  assert.equal(disk.count, 4);
});

test("a conflicting library revision cancels the whole cook save before writing", async () => {
  const disk = instrumented();
  const store = await localStore(disk);
  const r = recipe("oats", fromFood(food()));
  await store.putFood(food());
  await store.putRecipe(r);
  const openedFood = store.state.foods[0], openedRecipe = store.state.recipes[0];
  await store.putFood(food(250), openedFood);
  await assert.rejects(store.putFood(food(300), openedFood), /food has changed/);
  await assert.rejects(store.deleteFood("food", openedFood), /food has changed/);
  await assert.rejects(store.putRecipe(r, openedRecipe), /recipe has changed/);
  await assert.rejects(store.deleteRecipe(r.id, openedRecipe), /recipe has changed/);
  await assert.rejects(store.saveCook(cookPlan(50, r), { recipe: openedRecipe }), /recipe has changed/);
  assert.equal(disk.count, 3);
  assert.equal(store.state.events.length, 0);
  const refreshed = store.state.recipes[0];
  await store.saveCook(cookPlan(50, refreshed), { recipe: refreshed });
  const saved = store.state.events.find(e => e.kind === "cook");
  await store.saveCook({ cook: { ...saved, cookedG: 200 } }, { cook: saved });
  await assert.rejects(store.saveCook({ cook: saved }, { cook: saved }), /cook has changed/);
  await store.startStore();
  assert.equal(fridge(store.state.events)[0].left, 150);
  assert.equal(sumOf(store.state.recipes[0].ingredients).kcal, 250);
  assert.equal(disk.count, 5);
});

test("another tab cannot silently overwrite the log", async () => {
  const disk = memoryStorage();
  const store = await localStore(disk);
  await store.putEvent(weigh(0));
  const elsewhere = JSON.parse(disk.getItem("cal.v1"));
  elsewhere.root["day-" + day(0)].events.push(meal(0, 650));
  disk.setItem("cal.v1", JSON.stringify(elsewhere));
  await assert.rejects(store.putEvent(weigh(1)), /another tab/);
  assert.equal(store.state.events.length, 2);
  await store.putEvent(weigh(1));
  await store.startStore();
  assert.equal(store.state.events.length, 3);
});

test("a write waiting for another tab rejects even when the storage event wins the race", async () => {
  const disk = instrumented(), store = await localStore(disk);
  await store.putEvent(weigh(0));
  let sync;
  window.addEventListener = (type, cb) => { if (type === "storage") sync = cb; };
  await store.startStore();
  const requested = Promise.withResolvers(), acquired = Promise.withResolvers();
  window.navigator = { locks: { async request(name, save) {
    requested.resolve(name);
    await acquired.promise;
    return save();
  } } };
  const slow = store.putEvent(meal(0, 400));
  assert.equal(await requested.promise, "cal.v1");
  const other = JSON.parse(disk.getItem("cal.v1"));
  other.root["day-" + day(0)].events.push(meal(0, 300));
  disk.setItem("cal.v1", JSON.stringify(other));
  sync({ key: "cal.v1" });
  acquired.resolve();
  await assert.rejects(slow, /another tab/);
  assert.equal(disk.count, 2);
  assert.equal(dayView(store.state.events, day(0)).total.kcal, 300);
  await store.putEvent(meal(0, 400));
  await store.startStore();
  assert.equal(dayView(store.state.events, day(0)).total.kcal, 700);
});

test("a queued lock cannot write through a disconnected local backend", async () => {
  const disk = instrumented(), store = await localStore(disk);
  const requested = Promise.withResolvers(), acquired = Promise.withResolvers();
  window.navigator = { locks: { async request(name, save) {
    requested.resolve(name);
    await acquired.promise;
    return save();
  } } };
  const slow = store.putEvent(weigh(0));
  await requested.promise;
  await store.startStore();
  acquired.resolve();
  await assert.rejects(slow, /not connected/);
  assert.equal(disk.count, 0);
  assert.deepEqual(store.state.events, []);
  assert.equal(store.storeStatus().phase, "ready");
});

test("corrupt local storage is never treated as an empty log", async () => {
  for (const raw of ["{", "null", "{}", '{"root":{"day-2026-01-02":{"events":[{"kind":"nope"}]}}}']) {
    const disk = memoryStorage();
    disk.setItem("cal.v1", raw);
    const store = await localStore(disk);
    assert.equal(store.state.loaded, false);
    assert.equal(store.storeStatus().phase, "error");
    await assert.rejects(store.putEvent(weigh(1)), /unavailable/);
    assert.equal(disk.getItem("cal.v1"), raw);
  }
});

test("imports validate the entire backup before writing and merge idempotently", async () => {
  const disk = instrumented();
  const store = await localStore(disk);
  const initial = { foods: [food()], settings: { age: 33 }, events: [goal, weigh(0)] };
  await store.importData(initial);
  const baseline = store.exportData();
  const a = recipe("a", fromFood(food()));
  const b = recipe("b", fromRecipe(a));
  const invalid = [
    { events: [meal(0, 300), { ...weigh(2), kg: -5 }] },
    { events: [weigh(1), weigh(1)] },
    { events: [{ ...goal, from: "2026-02-31" }] },
    { events: [{ ...goal, targetKg: 70 }] },
    { events: [{ ...goal, split: { p: 10, c: 10, f: 10 } }] },
    { events: [{ ...goal, id: "w0" }] },
    { events: [pot, portion(115)] },
    { events: [{ kind: "not-a-workout", at: at(2), id: "test" }] },
    { foods: [{ ...food(), id: "__proto__" }] },
    { foods: [{ ...food(), per: macros(Infinity) }] },
    { recipes: [recipe("a", fromRecipe(b)), b] },
    { version: 2 },
  ];
  for (const patch of invalid) {
    await assert.rejects(store.importData({ settings: { unit: "kJ", age: 45 }, ...patch }));
    assert.equal(store.exportData(), baseline);
    assert.equal(disk.count, 1);
  }
  await store.importData(JSON.parse(baseline));
  assert.equal(disk.count, 1);
  assert.equal(store.state.events.length, 2);
  await store.startWorkout("Intervals", at(2));
  await store.setIntakeStatus(day(0), "partial");
  const copy = store.exportData();
  const clean = await localStore();
  await clean.importData(JSON.parse(copy));
  assert.deepEqual(JSON.parse(clean.exportData()), JSON.parse(copy));
});

test("ambiguous daily decisions, empty meals and duplicate barcodes cannot partially merge", async () => {
  const disk = instrumented();
  const store = await localStore(disk);
  const decision = { kind: "intakeStatus", id: "choice", at: at(0), status: "complete" };
  const first = { ...food(), barcode: "123456" };
  const second = { ...first, id: "cereal" };
  const otherGoal = { ...goal, id: "second-goal", kcal: 2200 };
  const otherDecision = { ...decision, id: "later", at: at(0, 22), status: "partial" };
  for (const change of [
    { events: [goal, otherGoal] }, { events: [decision, otherDecision] },
    { events: [{ ...meal(0, 220), items: [] }] },
    { events: [{ ...pot, ingredients: [] }] }, { foods: [first, second] },
  ]) {
    assert.throws(() => readBackup(change), /Duplicate daily|at least one|needs ingredients|barcode already/);
    await assert.rejects(store.importData({ ...change, settings: { unit: "kJ" } }));
  }
  assert.equal(disk.count, 0);
  await store.importData({ events: [goal, decision], foods: [first] });
  const before = store.exportData();
  for (const change of [{ events: [otherGoal] }, { events: [otherDecision] }, { foods: [second] }]) {
    await assert.rejects(store.importData({ ...change, settings: { unit: "kJ" } }), /decision already|barcode already/);
  }
  await assert.rejects(store.putEvents([goal, otherGoal]), /Duplicate daily/);
  assert.equal(disk.count, 1);
  assert.equal(store.exportData(), before);
  await store.importData({ foods: [{ ...first, barcode: "000" }, second], events: [{ ...goal, kcal: 1900 }] });
  assert.equal(disk.count, 2);
  assert.equal(store.state.foods.find(f => f.id === "cereal").barcode, "123456");
  assert.equal(goalOn(store.state.events, day(1)).kcal, 1900);
});

test("a queued import captures its input, merges current settings and keeps unrelated intake ids", async () => {
  const store = await localStore();
  const source = {
    settings: { age: 37 },
    events: [{ kind: "intakeStatus", id: "intake-" + day(0), at: at(3), status: "partial" }],
  };
  const setting = store.saveSettings({ unit: "kJ" });
  const pending = store.importData(source);
  source.events[0].status = "complete";
  source.settings.age = 88;
  await Promise.all([setting, pending]);
  await store.setIntakeStatus(day(0), "complete");
  await store.startStore();
  assert.equal(store.state.settings.age, 37);
  assert.equal(store.state.settings.unit, "kJ");
  assert.equal(store.state.events.length, 2);
  assert.equal(dayView(store.state.events, day(3)).intakeStatus, "partial");
  assert.equal(dayView(store.state.events, day(0)).intakeStatus, "complete");
  await store.setIntakeStatus(day(0), "auto");
  assert.equal(store.state.events.length, 1);
  assert.equal(dayView(store.state.events, day(3)).intakeStatus, "partial");
});

test("legacy food, recipe and meal shapes decode without rewriting a saved document", async () => {
  const oldFood = { id: "f", name: "Rice", per100: macros(130), servings: [{ label: "cup", g: 180 }] };
  const oldItem = { name: "Rice", g: 120, per100: macros(130), foodId: "f" };
  const oldRecipe = { id: "r", name: "Bowl", ingredients: [oldItem], lastCookedG: 200 };
  const oldMeal = { kind: "meal", at: at(0), id: "m", ...oldItem };
  const oldPot = { ...pot, ingredients: [oldItem], cookedG: 0, done: false };
  const disk = memoryStorage();
  const raw = JSON.stringify({ foods: { f: oldFood }, recipes: { r: oldRecipe },
    root: { ["day-" + day(0)]: { events: [oldMeal, oldPot] } } });
  disk.setItem("cal.v1", raw);
  const store = await localStore(disk);
  assert.equal(store.state.loaded, true);
  assert.equal(disk.getItem("cal.v1"), raw);
  assert.equal(store.state.foods[0].units[0].amt, 180);
  assert.equal(store.state.recipes[0].yieldG, 200);
  assert.equal(store.state.recipes[0].ingredients[0].src.id, "f");
  assert.equal(sumOf(store.state.events[0].items).kcal, 156);
  assert.deepEqual(fridge(store.state.events), []);
  assert.deepEqual(readBackup({ recipes: [oldRecipe] }), readBackup({ recipes: [oldRecipe] }));
  assert.throws(() => readBackup({}), /backup/);
  assert.throws(() => readEvent({ ...weigh(1), at: NaN }), /timestamp/);
  assert.throws(() => readFood({ ...food(), units: [{ label: "can", amt: -1 }] }), /unit amount/);
  assert.throws(() => readSettings({ activity: 0 }), /activity/);
});

test("old stale recipe snapshots are corrected in memory without a write on startup", async () => {
  const disk = instrumented();
  const r = recipe("porridge", fromFood(food(200)));
  disk.setItem("cal.v1", JSON.stringify({ foods: { food: food(350) }, recipes: { porridge: r }, root: {} }));
  const store = await localStore(disk);
  assert.equal(sumOf(store.state.recipes[0].ingredients).kcal, 350);
  assert.equal(disk.count, 1);
  assert.equal(JSON.parse(store.exportData()).recipes[0].ingredients[0].per.kcal, 350);
});

test("a full backup can clear an optional setting, while a partial patch preserves it", async () => {
  const store = await localStore();
  await store.saveSettings({ bodyFat: 16 });
  await store.importData({ settings: { age: 45 } });
  assert.equal(store.state.settings.bodyFat, 16);
  await store.importData({ version: 1, settings: { age: 44 }, events: [], recipes: [], foods: [] });
  assert.equal(store.state.settings.bodyFat, undefined);
  await store.startStore();
  assert.equal(store.state.settings.bodyFat, undefined);
});

test("onboarding and initial weight commit together and retry without a fabricated reading", async () => {
  const disk = instrumented();
  const store = await localStore(disk);
  disk.fail = true;
  const editor = openProfile(store.state.events, store.state.settings, true, at(0));
  editor.measure(81.5);
  await assert.rejects(store.saveProfile(editor.build()), /QuotaExceededError/);
  assert.equal(store.state.settings.onboarded, false);
  assert.equal(store.state.events.length, 0);
  disk.fail = false;
  const another = openProfile(store.state.events, store.state.settings, true, at(0));
  another.measure(75);
  const saved = store.saveProfile(editor.build());
  await assert.rejects(store.saveProfile(another.build()), /weigh-in has changed/);
  await saved;
  await store.saveProfile(editor.build());
  assert.equal(disk.count, 1);
  await store.startStore();
  assert.equal(store.state.settings.onboarded, true);
  assert.equal(store.state.events.length, 1);
  assert.equal(store.state.events[0].kg, 81.5);
  await localStore();
  const skip = openProfile(store.state.events, store.state.settings, true, at(0));
  skip.measure(80);
  skip.change({ age: 60 });
  await store.saveProfile(skip.build("skip"));
  assert.equal(store.state.settings.age, 30);
  assert.equal(store.state.settings.onboarded, true);
  assert.deepEqual(store.state.events, []);
});

test("a new snapshot shares unchanged days and libraries without mutating a held reading", async () => {
  const store = await localStore();
  await store.putEvents([weigh(0), weigh(1)]);
  const before = store.state.events;
  const { energyOn, diary } = await import("../src/store/derived.ts");
  const on = energyOn(), dates = diary();
  await store.putFood(food());
  const foods = store.state.foods;
  assert.equal(store.state.events, before);
  await store.saveSettings({ unit: "kJ" });
  assert.equal(store.state.events, before);
  assert.equal(store.state.foods, foods);
  assert.equal(energyOn(), on);
  assert.equal(diary(), dates);
  await store.putEvent(weigh(1, 92));
  assert.notEqual(energyOn(), on);
  assert.equal(diary().day(day(1)).weigh.kg, 92);
  assert.equal(store.state.events[0], before[0]);
  assert.notEqual(store.state.events[1], before[1]);
  assert.equal(before[1].kg, 80);
  assert.equal(store.state.events[1].kg, 92);
  assert.equal(store.state.foods, foods);
  assert.throws(() => store.state.events.push(weigh(2)), TypeError);
  assert.throws(() => { foods[0].per.kcal = 0; }, TypeError);
  await store.startStore();
  assert.equal(store.state.events[1].kg, 92);
  assert.equal(store.state.foods[0].per.kcal, 200);
});

test("returned workout records cannot be used to bypass the next transaction", async () => {
  const store = await localStore();
  const w = await store.startWorkout("Walk", at(0));
  w.name = "accidental mutation";
  await store.putEvent(weigh(1));
  await store.startStore();
  assert.equal(store.state.events[0].name, "Walk");
  assert.equal(JSON.parse(store.exportData()).events[0].name, "Walk");
});

test("a meal is its band: adds land in one meal, undo takes exactly those items out, and an emptied meal goes", async () => {
  const store = await localStore();
  const lunch = { day: day(3), band: "Lunch" };
  const a = fromFood(food(100)), b = fromFood(food(50)), c = fromFood(food(10));
  await Promise.all([store.addToMeal(lunch, [a]), store.addToMeal(lunch, [b])]);
  const meals = () => store.state.events.filter(e => e.kind === "meal" && e.at >= at(3, 0) && e.at < at(4, 0));
  assert.equal(meals().length, 1);
  assert.deepEqual(meals()[0].items.map(i => i.id), [a.id, b.id]);
  await store.addToMeal({ day: day(3), band: "Dinner" }, [c]);
  assert.equal(meals().length, 2);
  const id = meals().find(m => m.items.length === 2).id;
  await store.changeMealItems(id, new Map([[a.id, { ...a, amt: 250 }]]));
  assert.equal(store.state.events.find(e => e.id === id).items[0].amt, 250);
  await store.removeFromMeal(id, [b.id]);
  assert.deepEqual(store.state.events.find(e => e.id === id).items.map(i => i.id), [a.id]);
  await store.removeFromMeal(id, [a.id]);
  assert.equal(store.state.events.some(e => e.id === id), false);
  await store.moveMeal(meals()[0].id, at(3, 13));
  assert.equal(meals()[0].at, at(3, 13));
});

test("saved workouts persist, reload, export, and a same-named save replaces the old one", async () => {
  const disk = memoryStorage();
  const store = await localStore(disk);
  const p = { id: "p1", name: "Push", exercises: [{ name: "Dip", sets: [{ reps: 10 }] }] };
  await store.putPreset(p);
  await store.putPreset({ ...p, id: "p2", name: "push", exercises: [{ name: "Dip", sets: [{ reps: 12 }] }] });
  assert.deepEqual(store.state.presets.map(x => [x.id, x.exercises[0].sets[0].reps]), [["p2", 12]]);
  assert.deepEqual(JSON.parse(disk.getItem("cal.v1")).root.presets.list.map(x => x.id), ["p2"]);
  assert.deepEqual(JSON.parse(store.exportData()).presets.map(x => x.id), ["p2"]);
  const again = await localStore(disk);
  assert.equal(again.state.presets[0].name, "push");
  await again.deletePreset("p2");
  assert.equal(again.state.presets.length, 0);
  assert.equal(JSON.parse(disk.getItem("cal.v1")).root.presets, undefined);
});
