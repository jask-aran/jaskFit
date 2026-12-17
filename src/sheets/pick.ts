import { saveScannedFood } from "../store/store";
import { logTime, backToEditor, replace, currentSheet } from "../ctx";
import { addItems } from "./mealDraft";
import { setDraft } from "./draft";
import { toast, reportSaveError } from "../ui/kit";
import type { Entry, Food } from "../domain/types";
import { fromFood } from "../domain/entry";
import type { Target } from "../machines/app";

// One way in: picked entries land straight in the list being built; amounts are edited in the list.
// From Plus ("log") the meal editor opens holding them.
export function pickEntries(es: Entry[], target: Target) {
  if (target === "cook") { setDraft("ingredients", (l) => [...l, ...es]); toast(es.length === 1 ? `Added ${es[0].name}` : `Added ${es.length} items`); backToEditor(); return; }
  if (target === "meal") { addItems(es).catch(reportSaveError); backToEditor(); return; }
  replace({ name: "meal", at: logTime(), items: es });
}
// Add without leaving: Add food stays open so several foods go in on one trip.
export function addTo(es: Entry[], target: "meal" | "cook") {
  if (target === "cook") setDraft("ingredients", (l) => [...l, ...es]); else addItems(es).catch(reportSaveError);
}
// A food goes in at its first unit (one serving) if it has one, else 100 g / 100 ml.
// Adding to your foods (the library): save it and open it, so you can check the numbers.
export async function pickFood(food: Food, target: Target) {
  const active = currentSheet();
  const saved = await saveScannedFood(food);
  if (!active()) return;
  if (target === "library") {
    replace({ name: "food", foodId: saved.id });
    toast(`Saved ${saved.name} to your foods`);
    return;
  }
  pickEntries([fromFood(saved)], target);
}
