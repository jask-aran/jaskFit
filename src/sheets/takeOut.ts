import { addToMeal, putEvent, removeFromMeal } from "../store/store";
import { mealAtOf } from "../domain/meals";
import type { Entry, Meal } from "../domain/types";
import { toast } from "../ui/kit";

/** Takes one food out of a saved meal, with Undo; the meal goes with its last one. */
export async function takeOut(meal: Meal, e: Entry) {
  const left = await removeFromMeal(meal.id, [e.id], [e]);
  toast(`Removed ${e.name}`, () => left ? addToMeal(mealAtOf(meal), [e], meal.id) : putEvent(meal, "absent"));
}
