import { createSignal } from "solid-js";
import { addToMeal, removeFromMeal, state } from "../store/store";
import { dateKey } from "../domain/calendar";
import { bandOf, findMeal, mealAtOf, type MealAt } from "../domain/meals";
import type { Entry, Meal } from "../domain/types";

export const mealAtTime = (at: number): MealAt => ({ day: dateKey(at), band: bandOf(at).name });

// Meals save as they change. Each editor owns a selection, never a
// second copy of the saved meal. Its children inherit this object.
export function createMealEditor() {
  const [selected, setMealAt] = createSignal<MealAt>(mealAtTime(Date.now()));
  const currentMeal = () => findMeal(state.events, selected());
  function mealAt() {
    const meal = currentMeal();
    return meal ? mealAtOf(meal) : selected();
  }

  // Capture before any asynchronous library save. A deliberate add after
  // emptying a band can create a new meal. Never redirect an add from a
  // vanished record to a different record occupying the same band.
  function captureMeal() {
    const owner = selected(), found = currentMeal();
    const band = { day: owner.day, band: owner.band };
    const at = found ? mealAtOf(found) : owner.id && !findMeal(state.events, band) ? band : owner;
    const committed = (meal: Meal) => {
      if (owner === selected()) setMealAt(mealAtOf(meal));
      return meal;
    };
    return { at, committed };
  }

  async function addItems(items: Entry[], target = captureMeal()) {
    return target.committed(await addToMeal(target.at, items));
  }
  return { setMealAt, mealAt, currentMeal, captureMeal, addItems };
}

export const takeBack = (mealId: string, es: Entry[]) => removeFromMeal(mealId, es.map(e => e.id), es);
