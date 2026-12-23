import { type Entry } from "../../domain/types";
import { entryUnits, qtyOf } from "../../domain/entry";
import { state } from "../log";

export function itemsModel() {
  const amt = (e: Entry) => { const u = entryUnits(e, state.foods, state.recipes); const q = qtyOf(e, u); return { n: q.n, u: q.unit, label: q.unit.label === "% of recipe" ? "%" : q.unit.amt === 1 && q.unit.label === u[0].label ? (e.base === "serving" ? "srv" : e.base) : q.unit.label } };
  // An entry with more than one unit (g and slice, % and serving) switches unit on a tap: only how it reads changes,
  // never the amount (rounding into a big unit could otherwise zero it).
  const units = (e: Entry) => entryUnits(e, state.foods, state.recipes);
  const from = (e: Entry) => e.src.kind === "recipe" ? "Dish · from a recipe" : e.src.kind === "cook" ? "Dish · from the fridge" : e.src.kind === "food" ? state.foods.find((f) => f.id === (e.src as { id: string }).id)?.brand : e.src.kind === "quick" ? "Estimate" : undefined;
  return { amt, units, from };
}
