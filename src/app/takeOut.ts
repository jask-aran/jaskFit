import { toast } from "../port";
import { addToMeal, putEvent, removeFromMeal } from "../store/store";
import { mealAtOf } from "../domain/meals";
import type { Entry, Meal } from "../domain/types";

/** Takes one food out of a saved meal, with Undo; the meal goes with its last one. */
export async function takeOut(meal: Meal, e: Entry) {
  const left = await removeFromMeal(meal.id, [e.id], [e]);
  toast(e.src.kind === "cook" ? `${e.name} is back in the fridge` : `Removed ${e.name}`, () => left ? addToMeal(mealAtOf(meal), [e], meal.id) : putEvent(meal, "absent"));
}
