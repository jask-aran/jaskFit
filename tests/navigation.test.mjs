import assert from "node:assert/strict";
import { test } from "node:test";
import { createActor } from "xstate";
import { createSubmission } from "../src/machines/submission.ts";
import { appMachine, VIEWS } from "../src/machines/app.ts";
import { addDays } from "../src/domain/calendar.ts";
import { fromFood } from "../src/domain/entry.ts";
import { createCookDraft } from "../src/sheets/draft.ts";
import { createEditors } from "../src/sheets/editors.ts";
import { food, recipe, at } from "./fixtures.mjs";

test("all views work independently of the stack, and return to the nearest editor in one transition", t => {
  const app = createActor(appMachine).start();
  t.after(() => app.stop());
  const stack = () => app.getSnapshot().context.sheets;
  const open = sheet => app.send({ type: "OPEN", sheet });
  const meal = { name: "meal", at: at(0) }, cook = { name: "cook", forMeal: true };
  open(meal);
  const first = stack()[0];
  assert.deepEqual(first, meal);
  for (const view of VIEWS) {
    app.send({ type: "VIEW", view });
    assert.equal(app.getSnapshot().value.view, view);
    assert.equal(stack()[0], first);
  }
  open(cook);
  open({ name: "add", target: "cook" });
  const scan = { name: "scan", target: "cook" };
  open(scan);
  app.send({ type: "REPLACE", sheet: { name: "food", then: "cook" } });
  assert.equal(stack().length, 4);
  assert.equal(stack().includes(scan), false);
  let count = 0;
  app.subscribe(() => count++);
  app.send({ type: "BACK_TO_EDITOR" });
  assert.equal(count, 1);
  assert.deepEqual(stack(), [meal, cook]);
  app.send({ type: "BACK" });
  assert.equal(stack().at(-1), first);
  app.send({ type: "CLOSE" });
  app.send({ type: "BACK" });
  assert.deepEqual(stack(), []);
  open(meal);
  assert.notEqual(stack().at(-1), first);
  const reopened = stack().at(-1);
  app.send({ type: "REPLACE", sheet: meal });
  assert.notEqual(stack().at(-1), reopened);
});

test("nested editors own independent drafts and a picker inherits only its stack ancestors", () => {
  const scope = (name, parent) => createEditors({ name }, () => true, parent);
  const lunch = scope("meal");
  lunch.meal.setMealAt({ day: "2026-07-07", band: "Lunch" });
  const target = lunch.meal.captureMeal();
  const pot = scope("cook", lunch);
  pot.kitchen.setDraft("name", "Soup");
  const picker = scope("amount", scope("add", pot));
  assert.equal(picker.kitchen, pot.kitchen);
  assert.equal(picker.meal, lunch.meal);
  const second = scope("recipe", picker);
  const nested = scope("meal", second);
  nested.meal.setMealAt({ day: "2026-07-08", band: "Dinner" });
  second.kitchen.setDraft("name", "Toast");
  picker.kitchen.setDraft("ingredients", [fromFood(food())]);
  assert.equal(second.kitchen.draft.ingredients.length, 0);
  assert.equal(pot.kitchen.draft.name, "Soup");
  assert.equal(lunch.meal.mealAt().band, "Lunch");
  assert.equal(nested.meal.mealAt().band, "Dinner");
  lunch.meal.setMealAt({ day: "2026-07-07", band: "Breakfast" });
  assert.equal(target.at.band, "Lunch");
  target.committed({ id: "late", kind: "meal", at: at(7), items: [] });
  assert.deepEqual(lunch.meal.mealAt(), { day: "2026-07-07", band: "Breakfast" });
});

test("midnight and returning from sleep respect a deliberate historical selection", t => {
  const app = createActor(appMachine).start();
  t.after(() => app.stop());
  const current = () => app.getSnapshot().context;
  const start = current().today;
  app.send({ type: "TODAY", date: addDays(start, 3) });
  assert.equal(current().date, current().today);
  app.send({ type: "DATE", date: "2026-10-03" });
  app.send({ type: "SHIFT", n: 2 });
  app.send({ type: "TODAY", date: "2026-12-18" });
  app.send({ type: "DATE", date: "2026-02-31" });
  app.send({ type: "SHIFT", n: NaN });
  assert.equal(current().date, "2026-10-05");
  assert.equal(current().today, "2026-12-18");
});

test("editor drafts never inherit an old id, recipe, clock, or quantity", () => {
  const { draft, setDraft, resetDraft } = createCookDraft();
  const r = recipe("oats", fromFood(food()));
  resetDraft({ kind: "cook", cook: { ...r, id: "pot", kind: "cook", at: at(0), cookedG: 80, recipeId: r.id } });
  assert.equal(draft.id, "pot");
  assert.equal(draft.at, at(0));
  resetDraft({ kind: "recipe", recipe: r, eatNowG: 55 });
  assert.equal(draft.id, undefined);
  assert.equal(draft.eatNowG, 55);
  setDraft("ingredients", 0, "amt", 20);
  assert.equal(r.ingredients[0].amt, 100);
  resetDraft();
  assert.equal(draft.recipeId, undefined);
  assert.equal(draft.cookedG, undefined);
  assert.equal(draft.eatNowG, undefined);
  assert.equal(draft.ingredients.length, 0);
  assert.equal(draft.saveRecipe, true);
  resetDraft({ kind: "blank", serves: 4 });
  assert.equal(draft.serves, 4);
  resetDraft({ kind: "cook", cook: { ...r, id: "pot", kind: "cook", at: at(0), cookedG: 80, serves: 2 } });
  assert.equal(draft.serves, 2);
});

test("Save, Delete and a late completion cannot race or navigate away from a reopened sheet", async () => {
  const editor = {};
  let current = editor, writes = 0, navigations = 0;
  const gate = createSubmission(() => current === editor);
  const pending = Promise.withResolvers();
  const save = gate.submit(() => { writes++; return pending.promise; }, () => navigations++);
  assert.ok(gate.busy());
  await gate.submit(async () => { writes++; }, () => navigations++);
  assert.equal(writes, 1);
  current = {};
  pending.resolve();
  await save;
  assert.equal(navigations, 0);
  assert.equal(gate.busy(), false);
  await gate.submit(async () => { writes++; }, () => navigations++);
  assert.equal(writes, 1);
});

test("a rejected editor write unlocks retry before the success handler can run", async () => {
  const gate = createSubmission(() => true);
  let result;
  const onSuccess = v => { result = v; };
  await assert.rejects(gate.submit(async () => { throw new Error("offline"); }, onSuccess), /offline/);
  assert.equal(result, undefined);
  assert.equal(gate.busy(), false);
  await gate.submit(async () => "saved", onSuccess);
  assert.equal(result, "saved");
});

test("a sheet handles a save conflict once and remains open for retry", async () => {
  const messages = [];
  const gate = createSubmission(() => true, error => messages.push(error.message));
  await gate.submit(async () => { throw new Error("conflict"); }, () => assert.fail("ran the success handler"));
  assert.deepEqual(messages, ["conflict"]);
  assert.equal(gate.busy(), false);
});
