import assert from "node:assert/strict";
import { test } from "node:test";
import { createActor } from "xstate";
import { createSubmission } from "../src/machines/submission.ts";
import { appMachine, VIEWS } from "../src/machines/app.ts";
import { addDays } from "../src/domain/calendar.ts";
import { fromFood } from "../src/domain/entry.ts";
import { draft, resetDraft, setDraft } from "../src/sheets/draft.ts";
import { meal, resetMeal, addItem } from "../src/sheets/mealDraft.ts";
import { food, recipe, at } from "./fixtures.mjs";

test("all views work independently of the stack, and return to the nearest editor in one transition", t => {
  const app = createActor(appMachine).start();
  t.after(() => app.stop());
  const stack = () => app.getSnapshot().context.sheets;
  const open = sheet => app.send({ type: "OPEN", sheet });
  const meal = { name: "meal", at: at(0) }, cook = { name: "cook", forMeal: true };
  open(meal);
  for (const view of VIEWS) {
    app.send({ type: "VIEW", view });
    assert.equal(app.getSnapshot().value.view, view);
    assert.equal(stack()[0], meal);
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
  assert.equal(stack().at(-1), meal);
  app.send({ type: "CLOSE" });
  app.send({ type: "BACK" });
  assert.deepEqual(stack(), []);
  open({ name: "scan", target: "cook" });
  assert.notEqual(stack().at(-1), scan);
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
  resetMeal({ id: "saved", at: at(0), items: [] });
  addItem(fromFood(food()));
  resetMeal({ at: at(1), items: [] });
  assert.equal(meal.id, undefined);
  assert.equal(meal.items.length, 0);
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
