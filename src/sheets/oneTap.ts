import { addToMeal, state } from "../store/store";
import { amountText, potEntry } from "../domain/amount";
import type { Cook, Entry } from "../domain/types";
import { reportSaveError, toast } from "../ui/kit";
import { mealAtTime, takeBack } from "./mealDraft";

// Adding without opening anything: straight into the meal of that time, with Undo.
export async function addNow(e: Entry, at: number) {
  try {
    const to = mealAtTime(at), m = await addToMeal(to, [e]);
    toast(`${amountText(e, { foods: state.foods, recipes: state.recipes, events: state.events })} ${e.name} added to ${to.band}`, () => takeBack(m.id, [e]));
  } catch (error) { reportSaveError(error); }
}
export const eatPortion = (c: Cook, at: number) => addNow(potEntry(c, { foods: state.foods, recipes: state.recipes, events: state.events }), at);
