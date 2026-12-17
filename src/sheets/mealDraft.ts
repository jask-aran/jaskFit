import { createMemo, createSignal } from "solid-js";
import { addToMeal, removeFromMeal, state } from "../store/store";
import { bandOf, dateKey, type MealAt } from "../domain/calc";
import { findMeal, mealAtOf } from "../domain/meals";
import type { Entry } from "../domain/types";

// The meal being added to: a band of a day (Lunch on Wednesday), and its id once it exists. Meals save as they change,
// so there is no draft: Add food and How much write straight into this meal. The Meal screen sets it when it opens.
const [selected, setMealAt] = createSignal<MealAt>({ day: dateKey(Date.now()), band: bandOf(Date.now()).name });
// The saved meal it names now, looked up rather than remembered, so another tab or an undo can never leave it stale.
export { setMealAt };
export const currentMeal = createMemo(() => findMeal(state.events, selected()));
export const mealAt = createMemo(() => {
  const found = currentMeal();
  return found ? mealAtOf(found) : selected();
});
export const mealAtTime = (at: number): MealAt => ({ day: dateKey(at), band: bandOf(at).name });

export async function addItems(es: Entry[], at: MealAt = mealAt()) {
  const owner = at === mealAt() ? selected() : undefined;
  // A deliberate add after emptying a band creates a fresh meal. Never
  // transfer a stale add to another meal occupying the same band.
  const band = { day: at.day, band: at.band };
  const empty = owner && at.id && !currentMeal() && !findMeal(state.events, band);
  const m = await addToMeal(empty ? band : at, es);
  if (owner === selected()) setMealAt(mealAtOf(m));
  return m;
}
export const addItem = (e: Entry) => addItems([e]);
// Undo an add: take exactly those items back out (a meal left empty goes).
export const takeBack = (mealId: string, es: Entry[]) => removeFromMeal(mealId, es.map(e => e.id), es);
