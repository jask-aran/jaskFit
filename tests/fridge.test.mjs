import assert from "node:assert/strict";
import { test } from "node:test";
import { allocation, fridge, reconciliationEvents } from "../src/domain/fridge.ts";
import { canFinishCook, createCookFlow, createCookPlan, makeDraft } from "../src/machines/cook.ts";
import { readEntry } from "../src/domain/codec.ts";
import { dayView } from "../src/domain/diary.ts";
import { fromFood } from "../src/domain/entry.ts";
import { at, day, food, localStore } from "./fixtures.mjs";

const pot = { kind: "cook", id: "pot", name: "Soup", at: at(0, 19), cookedG: 100, ingredients: [fromFood(food())] };
const split = { kind: "split", day: day(0), eaten: 10.2 };

function editor(draft, forMeal = false) {
  const state = { taken: 0, busy: false };
  const flow = createCookFlow(draft, {
    forMeal, taken: () => state.taken, busy: () => state.busy, setWeight: g => { draft.cookedG = g; },
  });
  return { state, flow };
}

test("cook steps reject invalid actions, preserve a typed weight and bound portions after Back", () => {
  const draft = makeDraft({ kind: "blank", serves: 4 });
  const { flow, state } = editor(draft, true);
  flow.goWeigh();
  assert.equal(flow.step(), "cook");
  flow.key("8");
  assert.equal(flow.pad(), "");
  assert.equal(flow.finish(), undefined);
  Object.assign(draft, { name: "Soup", ingredients: pot.ingredients, cookedG: 200 });
  flow.goWeigh();
  assert.equal(flow.step(), "weigh");
  assert.ok(flow.canAdvance(false));
  flow.key("0");
  assert.equal(flow.weighNext(false), undefined);
  assert.equal(draft.cookedG, 200);
  for (const key of ["4", "0", "0", ".", ".", "2", "x"]) flow.key(key);
  assert.equal(flow.pad(), "400.2");
  assert.equal(flow.weighNext(false), "portions");
  assert.equal(flow.weighNext(false), undefined);
  assert.equal(flow.finish().eatNowG, 100.05);
  flow.setEatN(7);
  assert.equal(flow.eatN(), 4);
  assert.equal(flow.finish().eatNowG, 400.2);
  flow.previous();
  assert.equal(flow.pad(), "400.2");
  flow.previous();
  draft.serves = 2;
  flow.goWeigh();
  assert.equal(flow.eatN(), 2);
  assert.equal(flow.pad(), "");
  assert.equal(flow.weighNext(true), "portions");
  assert.equal(draft.cookedG, 100);
  assert.equal(flow.finish().eatNowG, 100);
  state.busy = true;
  flow.previous();
  flow.setEatN(1);
  assert.equal(flow.step(), "portions");
  assert.equal(flow.eatN(), 2);
  assert.equal(flow.finish(), undefined);
  state.busy = false;
  flow.setEatN(0);
  assert.equal(flow.finish().eatNowG, undefined);
});

test("a saved pot cannot allocate a second meal or shrink below the amount already withdrawn", () => {
  const draft = makeDraft({ kind: "cook", cook: pot });
  const { flow, state } = editor(draft);
  state.taken = 90;
  flow.goWeigh();
  flow.key("8");
  flow.key("0");
  assert.equal(flow.weighNext(false), undefined);
  assert.equal(draft.cookedG, 100);
  flow.key("⌫");
  flow.key("⌫");
  flow.key("9");
  flow.key("0");
  assert.equal(flow.weighNext(false), "save");
  assert.equal(draft.cookedG, 90);
  assert.equal(flow.finish(), undefined);
  assert.equal(flow.step(), "weigh");
});

test("split decisions require two positive portions and round fractional grams once", () => {
  assert.equal(allocation(20, undefined, split).phase, "weigh");
  assert.equal(allocation(20, -1, split).phase, "weigh");
  assert.equal(allocation(20, 30, split).phase, "excess");
  assert.equal(allocation(20, 20, split).phase, "unchanged");
  for (const eaten of [undefined, 0, -3, NaN, Infinity, 30, 12]) {
    const choice = { ...split, eaten };
    assert.equal(allocation(20, 8, choice).phase, "split");
    assert.throws(() => reconciliationEvents(pot, 20, 8, choice, at(1)), /Incomplete/);
  }
  assert.deepEqual(allocation(20, 8, split), { phase: "ready", gone: 12, eaten: 10.2, discarded: 1.8 });
  assert.deepEqual(allocation(0.3, 0, { ...split, eaten: 0.1 }),
    { phase: "ready", gone: 0.3, eaten: 0.1, discarded: 0.2 });
  for (const invalid of [day(-1), day(2), "2026-02-30"]) {
    assert.throws(() => reconciliationEvents(pot, 20, 8, { ...split, day: invalid }, at(1)), /meal date/);
  }
});

test("an earlier meal and today's discard can be saved, reloaded and undone together", async () => {
  const store = await localStore();
  await store.putEvent(pot);
  const made = await store.reconcileCook(pot, 100, 60.3, split, at(1));
  await store.startStore();
  const events = store.state.events, meal = dayView(events, day(0)).meals[0];
  assert.equal(meal.at, pot.at);
  assert.equal(meal.items[0].amt, 10.2);
  assert.equal(dayView(events, day(0)).total.kcal, 20.4);
  assert.equal(dayView(events, day(1)).discards[0].g, 29.5);
  assert.equal(dayView(events, day(1)).total.kcal, 0);
  assert.equal(fridge(events)[0].left, 60.3);
  await store.deleteEvents(made);
  await store.startStore();
  assert.equal(fridge(store.state.events)[0].left, 100);
  assert.equal(store.state.events.length, 1);
});

test("only the first adjustment based on a given balance can be committed", async () => {
  const store = await localStore();
  await store.putEvent(pot);
  const results = await Promise.allSettled([
    store.reconcileCook(pot, 100, 80, { kind: "threw" }, at(1)),
    store.reconcileCook(pot, 100, 60, split, at(1)),
  ]);
  assert.equal(results[0].status, "fulfilled");
  assert.equal(results[1].status, "rejected");
  assert.match(results[1].reason.message, /amount left has changed/);
  assert.equal(fridge(store.state.events)[0].left, 80);
  await store.putEvent({ ...pot, name: "Corrected" });
  await assert.rejects(store.reconcileCook(pot, 80, 50, split, at(1)), /cook has changed/);
  assert.equal(fridge(store.state.events)[0].left, 80);
});

test("a cook and its portion commit together or leave the old meal and library untouched", async () => {
  const store = await localStore();
  const draft = { ...makeDraft({ kind: "blank" }), name: "Soup", at: at(0),
    ingredients: pot.ingredients, cookedG: 100, eatNowG: 40 };
  const plan = createCookPlan();
  const where = { day: day(0), band: "Lunch", id: "gone" };
  await assert.rejects(store.saveCook(plan(draft, undefined, where)), /meal has changed/);
  assert.equal(store.state.events.length, 0);
  assert.equal(store.state.recipes.length, 0);
  assert.throws(() => plan(draft), /Choose a meal/);
  const other = fromFood(food());
  await store.putEvent({ id: "open", kind: "meal", at: at(0, 12), items: [other] });
  const result = plan(draft, undefined, { ...where, id: "open" });
  const { meal, item } = await store.saveCook(result);
  assert.equal(item.src.id, result.cook.id);
  assert.deepEqual(meal.items, [readEntry(other), readEntry(item)]);
  assert.equal(meal.id, "open");
  assert.equal(fridge(store.state.events)[0].left, 60);
  const edit = makeDraft({ kind: "cook", cook: result.cook });
  assert.equal(canFinishCook({ ...edit, cookedG: 39 }, 40), false);
  assert.equal(canFinishCook({ ...edit, cookedG: 40 }, 40), true);
  assert.throws(() => plan({ ...draft, eatNowG: 101 }), /Incomplete cook/);
});

test("a pot finished in the last day is still listed, and one finished before isn't", async () => {
  const { finished, fridge } = await import("../src/domain/fridge.ts");
  const now = Date.UTC(2026, 11, 23, 9), H = 36e5, pot = id => ({ id, kind: "cook", at: now - 72 * H, name: id, ingredients: [], cookedG: 300 });
  const ate = (id, h, amt) => ({ id: id + h, kind: "meal", at: now - h * H, items: [{ id: "i" + id + h, name: id, src: { kind: "cook", id }, base: "g", per: { kcal: 1, p: 0, c: 0, f: 0 }, amt }] });
  const events = [pot("late"), pot("old"), pot("binned"), pot("part"), ate("late", 40, 100), ate("late", 5, 200), ate("old", 30, 300), { id: "d", kind: "discard", at: now - H, cookId: "binned", g: 300 }, ate("part", 2, 100)];
  assert.deepEqual(finished(events, now).map(x => x.cook.id), ["binned", "late"]);
  assert.deepEqual(fridge(events, now).map(x => x.cook.id), ["part"]);
});
