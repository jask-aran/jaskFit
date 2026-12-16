import { createSignal } from "solid-js";
import { BANDS, parseKey } from "../domain/calc";
import { putFood, state } from "../store/store";
import { logTime, date, backToEditor, replace } from "../ctx";
import { addItem, resetMeal } from "./mealDraft";
import { setDraft } from "./draft";
import { toast } from "../ui/kit";
import type { Entry, Food } from "../domain/types";
import { fromFood } from "../domain/entry";
import type { Target } from "../machines/app";

// One way in: picked entries land straight in the list being built; amounts are edited in the list.
// From Plus ("log") the meal editor opens holding them.
export function pickEntries(es: Entry[], target: Target) {
  if (target === "cook") { setDraft("ingredients", (l) => [...l, ...es]); toast(es.length === 1 ? `Added ${es[0].name}` : `Added ${es.length} items`); backToEditor(); return; }
  if (target === "meal") { es.forEach(addItem); backToEditor(); return; }
  resetMeal({ at: logTime() }); es.forEach(addItem); replace({ name: "meal", keep: true });
}
// Add without leaving: Add food stays open so several foods go in on one trip.
export function addTo(es: Entry[], target: "meal" | "cook") {
  if (target === "cook") setDraft("ingredients", (l) => [...l, ...es]); else es.forEach(addItem);
}
// A food goes in at its first unit (one serving) if it has one, else 100 g / 100 ml.
// Adding to your foods (the library): save it and open it, so you can check the numbers.
export async function pickFood(food: Food, target: Target) {
  if (target === "library") { await putFood(food); replace({ name: "food", foodId: food.id }); toast(`Saved ${food.name} to your foods`); return; }
  if (!state.foods.some((f) => f.id === food.id)) await putFood(food);
  pickEntries([fromFood(food)], target);
}
