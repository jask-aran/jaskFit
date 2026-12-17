import { createSignal } from "solid-js";
import { addToMeal, removeFromMeal, state } from "../store/store";
import { bandOf, dateKey, type MealAt } from "../domain/calc";
import { findMeal } from "../domain/meals";
import type { Entry } from "../domain/types";

// The meal being added to: a band of a day (Lunch on Wednesday), and its id once it exists. Meals save as they change,
// so there is no draft: Add food and How much write straight into this meal. The Meal screen sets it when it opens.
export const [mealAt, setMealAt] = createSignal<MealAt>({ day: dateKey(Date.now()), band: bandOf(Date.now()).name });
// The saved meal it names now, looked up rather than remembered, so another tab or an undo can never leave it stale.
export const currentMeal = () => findMeal(state.events, mealAt());
export const mealAtTime = (at: number): MealAt => ({ day: dateKey(at), band: bandOf(at).name });

export async function addItems(es: Entry[], at: MealAt = mealAt()) {
  const m = await addToMeal(at, es);
  if (at === mealAt()) setMealAt({ ...at, id: m.id });
  return m;
}
export const addItem = (e: Entry) => addItems([e]);
// Undo an add: take exactly those items back out (a meal left empty goes).
export const takeBack = (mealId: string, es: Entry[]) => removeFromMeal(mealId, es.map(e => e.id));
