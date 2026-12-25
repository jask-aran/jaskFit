import { test } from "node:test";
import assert from "node:assert/strict";
import { claudeBackend } from "../src/store/backend.ts";
import { startStore, state, storeStatus, putEvent, deleteEvent, deleteEvents, reconcileCook, saveCook, saveSettings, saveProfile, saveGoal, exportData } from "../src/store/store.ts";
import { createCookPlan, makeDraft } from "../src/machines/cook.ts";
import { openProfile } from "../src/machines/profile.ts";
import { openGoal } from "../src/machines/goal.ts";
import { fridge } from "../src/domain/fridge.ts";
import { readEvent, readEntry } from "../src/domain/codec.ts";
import { dayView } from "../src/domain/diary.ts";
import { fromFood } from "../src/domain/entry.ts";
import { at, day, food, meal, recipe, weigh } from "./fixtures.mjs";

// Model just the host methods used by the repository. No live account or network.
function collection() {
  const docs = new Map(), listeners = new Set(), errors = new Set();
  class Document {
    constructor(key, value) { this.key = key; this.value = value; }
    get id() { return this.key; }
    data() { return this.value; }
  }
  const c = {
    docs, listeners, fail: false, failId: undefined, onWrite: undefined, transform: row => row,
    error(reason) { for (const fail of errors) fail(reason); },
    emit() {
      for (const send of listeners) send({ get docs() { return [...docs].map(([key, value]) => new Document(key, value)); } });
    },
    onSnapshot(send, fail) {
      listeners.add(send);
      errors.add(fail);
      return () => { listeners.delete(send); errors.delete(fail); };
    },
    doc(id) {
      return {
        async set(row) {
          if (c.fail || c.failId === id) throw new Error("offline");
          const before = docs.get(id);
          docs.set(id, c.transform(row));
          c.emit();
          if (c.onWrite) {
            try { await c.onWrite(id); }
            catch (error) {
              if (before) docs.set(id, before);
              else docs.delete(id);
              throw error;
            }
          }
        },
        async delete() { docs.delete(id); c.emit(); },
      };
    },
  };
  return c;
}

async function hosted() {
  const root = collection(), foods = collection(), recipes = collection();
  const db = { collection: () => root, doc: () => ({ collection: k => ({ foods, recipes })[k] }) };
  globalThis.window = { claude: { use: async k => k === "db" ? db : { id: async () => "test-user" } } };
  const backend = await claudeBackend();
  await startStore(backend);
  return { root, foods, recipes, backend };
}

test("host startup waits for every collection and unsubscribes old listeners", async () => {
  const { root, foods, recipes } = await hosted();
  root.docs.set("day-" + day(0), { events: [weigh(0)] });
  root.emit();
  foods.emit();
  assert.equal(state.loaded, false);
  recipes.emit();
  assert.equal(state.loaded, true);
  assert.equal(state.events[0].kg, 80);
  await Promise.all([putEvent(meal(0, 100)), putEvent(meal(0, 200))]);
  assert.equal(root.docs.get("day-" + day(0)).events.length, 3);
  const next = await hosted();
  assert.equal(root.listeners.size + foods.listeners.size + recipes.listeners.size, 0);
  root.emit();
  assert.equal(state.loaded, false);
  next.root.emit(); next.foods.emit(); next.recipes.emit();
  assert.equal(state.events.length, 0);
});

test("a host failure exposes partial success accurately and leaves the queue usable", async () => {
  const { root, foods, recipes } = await hosted();
  root.emit(); foods.emit(); recipes.emit();
  root.fail = true;
  const r = recipe("r", fromFood(food()));
  const pot = { ...r, kind: "cook", at: at(0), cookedG: 100, recipeId: r.id, id: "pot" };
  await assert.rejects(saveCook({ cook: pot, template: r }), /Only 1 of 2 documents saved. offline/);
  assert.equal(storeStatus().phase, "error");
  assert.equal(state.recipes.length, 1);
  assert.equal(state.events.length, 0);
  root.fail = false;
  await saveCook({ cook: pot, template: r });
  await saveSettings({ unit: "kJ" });
  assert.equal(state.events.length, 1);
  assert.equal(state.settings.unit, "kJ");
  assert.equal(storeStatus().phase, "ready");
});

test("a hosted date edit cannot split or lose a record, including after a failed write and reconnect", async () => {
  const { root, foods, recipes } = await hosted();
  root.emit(); foods.emit(); recipes.emit();
  const original = meal(0, 500);
  await putEvent(original);
  const moved = { ...original, at: at(1) };
  root.failId = "day-" + day(0);
  await assert.rejects(putEvent(moved), /offline/);
  assert.equal(root.docs.get("day-" + day(0)).events[0].id, original.id);
  assert.equal(state.events.length, 1);
  assert.equal(state.events[0].at, original.at);
  root.failId = "day-" + day(1);
  await putEvent(moved);
  assert.equal(root.docs.size, 1);
  assert.equal(root.docs.get("day-" + day(0)).events[0].at, moved.at);
  await startStore(await claudeBackend());
  root.emit(); foods.emit(); recipes.emit();
  assert.equal(dayView(state.events, day(0)).total.kcal, 0);
  assert.equal(dayView(state.events, day(1)).total.kcal, 500);
  assert.equal(JSON.parse(exportData()).events.length, 1);
  root.failId = undefined;
  await putEvent(meal(1, 200));
  assert.equal(dayView(state.events, day(1)).total.kcal, 700);
  await deleteEvent(moved);
  assert.equal(root.docs.has("day-" + day(0)), false);
  assert.equal(dayView(state.events, day(1)).total.kcal, 200);
});

test("a subscription failure blocks edits until the failed collection itself recovers", async () => {
  const { root, foods, recipes } = await hosted();
  root.emit(); foods.emit(); recipes.emit();
  await putEvent(weigh(0));
  foods.error(new Error("food subscription lost"));
  assert.equal(storeStatus().phase, "error");
  root.emit(); recipes.emit();
  assert.equal(storeStatus().phase, "error");
  await assert.rejects(putEvent(weigh(1)), /unavailable/);
  assert.equal(root.docs.size, 1);
  foods.emit();
  assert.equal(storeStatus().phase, "ready");
  await putEvent(weigh(1));
  assert.equal(state.events.length, 2);
});

test("a stopped subscription cannot publish stale data on a fresh connection", async () => {
  const { root, foods, recipes, backend } = await hosted();
  root.emit(); foods.emit(); recipes.emit();
  const stale = [...root.listeners][0];
  await startStore(backend);
  root.emit();
  assert.equal(state.loaded, false);
  foods.emit(); recipes.emit();
  assert.equal(state.loaded, true);
  stale({ docs: [{ id: "day-" + day(1), data: () => ({ events: [weigh(1)] }) }] });
  assert.equal(state.events.length, 0);
});

test("a rejected optimistic echo cannot leak into a later acknowledged write", async () => {
  const { root, foods, recipes } = await hosted();
  root.emit(); foods.emit(); recipes.emit();
  await putEvent(weigh(0, 78));
  root.onWrite = () => {
    root.docs.set("day-" + day(2), { events: [weigh(2)] });
    root.emit();
    throw new Error("server rejected edit");
  };
  await assert.rejects(putEvent(weigh(0, 88)), /server rejected/);
  assert.deepEqual(state.events.map(e => e.kg), [78, 80]);
  root.onWrite = undefined;
  await putEvent(meal(0, 450));
  assert.equal(root.docs.get("day-" + day(0)).events[0].kg, 78);
  assert.equal(state.events.length, 3);
});

test("a later hosted write conflicts if that document changed during the batch", async () => {
  const { root, foods, recipes } = await hosted();
  root.emit(); foods.emit(); recipes.emit();
  const r = recipe("r", fromFood(food()));
  const pot = { ...r, kind: "cook", at: at(0), cookedG: 100, recipeId: r.id, id: "pot" };
  recipes.onWrite = () => {
    root.docs.set("day-" + day(0), { events: [weigh(0)] });
    root.emit();
  };
  await assert.rejects(saveCook({ cook: pot, template: r }), /Only 1 of 2 documents saved.*changed/);
  assert.deepEqual(state.events.map(e => e.id), ["w0"]);
  await saveCook({ cook: pot, template: r });
  assert.equal(state.events.length, 2);
});

test("a disconnected hosted batch cannot start its next document write", async () => {
  const { root, foods, recipes } = await hosted();
  root.emit(); foods.emit(); recipes.emit();
  const r = recipe("r", fromFood(food()));
  const pot = { ...r, kind: "cook", at: at(0), cookedG: 100, recipeId: r.id, id: "pot" };
  let replacement;
  recipes.onWrite = async () => { replacement = await hosted(); };
  await assert.rejects(saveCook({ cook: pot, template: r }), /Only 1 of 2 documents saved.*not connected/);
  assert.equal(root.docs.size, 0);
  assert.equal(state.loaded, false);
  replacement.root.emit(); replacement.foods.emit(); replacement.recipes.emit();
  assert.equal(state.loaded, true);
});

test("host field ordering does not turn an acknowledgement into a conflict", async () => {
  const { root, foods, recipes } = await hosted();
  root.emit(); foods.emit(); recipes.emit();
  root.transform = row => JSON.parse(JSON.stringify(row, (_, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).reverse()) : value));
  await putEvent(weigh(0, 78));
  const first = state.events[0];
  await putEvent(weigh(1, 82));
  assert.equal(state.events[0], first);
  assert.equal(state.events[1].kg, 82);
  root.onWrite = () => { throw new Error("offline"); };
  await assert.rejects(putEvent(weigh(0, 88)), /offline/);
  assert.equal(state.events[0].kg, 78);
});

test("a hosted goal retry keeps its already saved measurement and writes the missing period", async () => {
  const { root, foods, recipes } = await hosted();
  root.emit(); foods.emit(); recipes.emit();
  const estimate = { kg: 75, kcal: 2350, confidence: 0 };
  const editor = openGoal([], at(0), estimate);
  const draft = { ...editor.initial, currentKg: 80, targetKg: 76 };
  root.failId = "goals";
  await assert.rejects(saveGoal(editor.build(draft, estimate, state.settings)), /Only 1 of 2/);
  assert.equal(state.events.length, 1);
  assert.equal(state.events[0].kg, 80);
  root.failId = undefined;
  await saveGoal(editor.build(draft, estimate, state.settings));
  assert.equal(state.events.length, 2);
  assert.equal(dayView(state.events, day(0)).goal.targetKg, 76);
});

test("a split between two dates is one hosted write including on failure and Undo", async () => {
  const { root, foods, recipes } = await hosted();
  root.emit(); foods.emit(); recipes.emit();
  const pot = { kind: "cook", id: "pot", name: "Soup", at: at(0), cookedG: 100, ingredients: [fromFood(food())] };
  await putEvent(pot);
  const choice = { kind: "split", day: day(0), eaten: 30 };
  root.failId = "day-" + day(1);
  await assert.rejects(reconcileCook(pot, 100, 50, choice, at(1)), /offline/);
  assert.equal(fridge(state.events)[0].left, 100);
  assert.equal(root.docs.get("day-" + day(0)).events.length, 1);
  root.failId = "day-" + day(0);
  const made = await reconcileCook(pot, 100, 50, choice, at(1));
  assert.equal(root.docs.get("day-" + day(1)).events.length, 2);
  await startStore(await claudeBackend());
  root.emit(); foods.emit(); recipes.emit();
  assert.equal(dayView(state.events, day(0)).meals.length, 1);
  assert.equal(dayView(state.events, day(1)).discards[0].g, 20);
  assert.equal(fridge(state.events)[0].left, 50);
  await deleteEvents(made);
  assert.equal(fridge(state.events)[0].left, 100);
  assert.equal(root.docs.size, 1);
});

test("onboarding reuses an acknowledged weigh-in after a hosted settings failure", async () => {
  const { root, foods, recipes } = await hosted();
  root.emit(); foods.emit(); recipes.emit();
  const editor = openProfile(state.events, state.settings, true, at(0));
  editor.change({ heightCm: 181 });
  editor.measure(81.3);
  root.failId = "settings";
  await assert.rejects(saveProfile(editor.build()), /Only 1 of 2/);
  assert.equal(state.events.length, 1);
  assert.equal(state.settings.onboarded, false);
  const saved = state.events[0];
  root.failId = undefined;
  await saveProfile(editor.build());
  assert.deepEqual(state.events, [saved]);
  assert.equal(state.settings.heightCm, 181);
  assert.equal(state.settings.onboarded, true);
});

test("retrying a hosted cook reuses its template and stores a midnight portion with its pot", async () => {
  const { root, foods, recipes } = await hosted();
  root.emit(); foods.emit(); recipes.emit();
  const draft = { ...makeDraft({ kind: "blank" }), name: "Oats", at: at(0, 23),
    ingredients: [fromFood(food())], cookedG: 400, eatNowG: 125.5 };
  const plan = createCookPlan();
  const target = { day: day(1), band: "Dinner" };
  const first = plan(draft, undefined, target);
  root.failId = "day-" + day(0);
  await assert.rejects(saveCook(first), /Only 1 of 2/);
  assert.equal(recipes.docs.size, 1);
  assert.equal(state.events.length, 0);
  const second = plan(draft, undefined, target);
  assert.deepEqual(second.template, first.template);
  assert.deepEqual(second.cook, first.cook);
  assert.deepEqual(second.portion, first.portion);
  root.failId = "day-" + day(1);
  await saveCook(second);
  assert.equal(recipes.docs.size, 1);
  assert.equal(root.docs.size, 1);
  assert.equal(root.docs.get("day-" + day(0)).events.length, 2);
  await startStore(await claudeBackend());
  root.emit(); foods.emit(); recipes.emit();
  assert.equal(fridge(state.events)[0].left, 274.5);
  assert.equal(dayView(state.events, day(0)).meals.length, 0);
  assert.equal(dayView(state.events, day(1)).meals[0].items[0].src.id, first.cook.id);
});

test("a pot and a portion in a moved meal share the existing host document and retry together", async () => {
  const { root, foods, recipes } = await hosted();
  const lunch = meal(1, 100);
  const key = "day-" + day(0);
  root.docs.set(key, { events: [lunch] });
  root.emit(); foods.emit(); recipes.emit();
  const plan = createCookPlan();
  const draft = { ...makeDraft({ kind: "blank" }), name: "Soup", at: at(2), cookedG: 300,
    ingredients: [fromFood(food())], eatNowG: 90 };
  const target = { day: day(1), band: "Lunch", id: lunch.id };
  root.failId = key;
  await assert.rejects(saveCook(plan(draft, undefined, target)), /Only 1 of 2 documents saved. offline/);
  assert.equal(recipes.docs.size, 1);
  assert.deepEqual(state.events, [readEvent(lunch)]);
  assert.equal(root.docs.size, 1);
  root.failId = undefined;
  const written = [];
  root.onWrite = id => written.push(id);
  const { meal: updated, item } = await saveCook(plan(draft, undefined, target));
  assert.deepEqual(written, [key]);
  assert.equal(updated.id, lunch.id);
  assert.deepEqual(updated.items, [...lunch.items, item].map(e => readEntry(e)));
  assert.equal(fridge(state.events)[0].left, 210);
  assert.equal(recipes.docs.size, 1);
  assert.equal(root.docs.size, 1);
  await assert.rejects(saveCook(plan(draft, undefined, target)), /cook has changed/);
  assert.deepEqual(written, [key]);
});

test("a goal keeps what you said of yourself when it started", () => {
  const goal = { id: "g", kind: "goal", at: 1, from: "2026-12-01", kcal: 2000, split: { p: 30, c: 40, f: 30 }, baseline: { kg: 80, maintenance: 2400, activity: 1.55, bodyFat: 20 } };
  assert.deepEqual(readEvent(goal).baseline, goal.baseline);
});
