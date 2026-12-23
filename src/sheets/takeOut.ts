import { addToMeal, putEvent, removeFromMeal, state } from "../store/store";
import { mealAtOf } from "../domain/meals";
import type { Entry, Meal } from "../domain/types";
import { open } from "../ctx";
import type { MenuItem } from "../ui/food";
import { toast } from "../ui/kit";

/** Takes one food out of a saved meal, with Undo; the meal goes with its last one. */
export async function takeOut(meal: Meal, e: Entry) {
  const left = await removeFromMeal(meal.id, [e.id], [e]);
  toast(e.src.kind === "cook" ? `${e.name} is back in the fridge` : `Removed ${e.name}`, () => left ? addToMeal(mealAtOf(meal), [e], meal.id) : putEvent(meal, "absent"));
}

/** What a logged food offers when it's held. One from a pot goes back into it, and the pot is a tap away. */
export function foodMenu(meal: () => Meal | undefined, e: Entry, much: () => void, fail: (error: unknown) => void): MenuItem[] {
  const id = e.src.kind === "cook" ? e.src.id : undefined, pot = id && state.events.some(x => x.kind === "cook" && x.id === id);
  const out = () => { const m = meal(); if (m) takeOut(m, e).catch(fail); };
  return [{ label: "How much", run: much }, ...(pot ? [{ label: "See the pot", run: () => open({ name: "eatCook", cookId: id }) }, { label: "Put back in the fridge", run: out }] : [{ label: "Remove", danger: true, run: out }])];
}
