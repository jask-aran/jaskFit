import { readEntry, readEvent } from "../domain/codec";
import { uid } from "../domain/id";
import { bandTime, findMeal, repeatBand, type MealAt } from "../domain/meals";
import { sameJson } from "../domain/parse";
import type { Entry, Meal } from "../domain/types";
import type { Changes } from "./documents";
import { transact } from "./session";

// Meals save as you change them. Each change reads the meal from the latest snapshot inside the write queue, so two
// quick adds, or an add while another device saves, both land. A meal with no items left is deleted.
export function addToMeal(at: MealAt, items: Entry[], id = uid()) {
  return transact(current => {
    const before = findMeal(current.events, at);
    const after: Meal = before ? { ...before, items: [...before.items, ...items] }
      : { id: at.id ?? id, kind: "meal", at: bandTime(at.day, at.band), items };
    return { changes: { events: [readEvent(after)] }, result: after };
  });
}
// Replace items by id (null removes one). Ids not in the meal are ignored. An editor passes the items as it opened
// them: if another tab or device changed one since, the save is refused rather than overwriting it.
export function changeMealItems(mealId: string, change: Map<string, Entry | null>, opened?: Entry[]) {
  return transact(current => {
    const before = current.events.find((e): e is Meal => e.kind === "meal" && e.id === mealId);
    if (!before) { if (opened?.length) throw new Error("This meal has changed. Reopen it before saving."); return { changes: {}, result: undefined }; }
    for (const o of opened ?? []) if (!sameJson(before.items.find(i => i.id === o.id), readEntry(o))) throw new Error("This meal has changed. Reopen it before saving.");
    const items = before.items.flatMap(i => { const c = change.get(i.id); return c === null ? [] : [c ?? i]; });
    const changes: Changes = items.length ? { events: [readEvent({ ...before, items })] } : { deleteEvents: [before.id] };
    return { changes, result: items.length ? { ...before, items } : undefined };
  });
}
export const removeFromMeal = (mealId: string, ids: string[], opened?: Entry[]) => changeMealItems(mealId, new Map(ids.map(id => [id, null])), opened);
export function moveMeal(mealId: string, at: number) {
  return transact(current => {
    const before = current.events.find((e): e is Meal => e.kind === "meal" && e.id === mealId);
    return { changes: before ? { events: [readEvent({ ...before, at })] } : {}, result: undefined };
  });
}

export function repeatMealBand(day: string, name: string) {
  return transact(current => {
    const result = repeatBand(current.events, day, name);
    return { changes: result ? { events: [result] } : {}, result };
  });
}
