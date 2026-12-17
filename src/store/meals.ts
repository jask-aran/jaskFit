import { readEntry, readEvent } from "../domain/codec";
import { uid } from "../domain/id";
import { bandTime, findMeal, mealAtOf, repeatBand, type MealAt } from "../domain/meals";
import { identifier, sameJson, timestamp, uniqueIds } from "../domain/parse";
import type { Entry, Event, Meal } from "../domain/types";
import { transact } from "./session";

const conflict = () => new Error("This meal has changed. Reopen it before saving.");

// Capture the input before joining the queue. Resolve the current meal at
// commit time so simultaneous additions do not overwrite one another.
// A band can select an existing meal or create one. An explicit id pins
// this operation to a single record in that day and band.
export function prepareMealAddition(at: MealAt, items: Entry[], id = uid()) {
  const target = { ...at };
  const when = bandTime(target.day, target.band), newId = identifier(id);
  if (target.id !== undefined) target.id = identifier(target.id);
  const entries = items.map(item => readEntry(item));
  if (!entries.length) throw new Error("Choose an item to add");
  return (events: Event[]): Meal => {
    const before = findMeal(events, target);
    if (target.id && (!before || !sameJson(mealAtOf(before), target))) throw conflict();
    if (!before && events.some(e => e.id === newId)) throw conflict();
    return {
      kind: "meal", id: before?.id ?? newId, at: before?.at ?? when,
      items: uniqueIds([...(before?.items ?? []), ...entries], "entry"),
    };
  };
}

export async function addToMeal(at: MealAt, items: Entry[], id?: string) {
  const append = prepareMealAddition(at, items, id);
  return transact(current => {
    const result = append(current.events);
    return { changes: { events: [result] }, result };
  });
}

// Compare only the entries being edited. Adding a sibling in another tab
// does not invalidate this change. Removing the last item removes the meal.
export async function changeMealItems(mealId: string, change: Map<string, Entry | null>, opened?: Entry[]) {
  const key = identifier(mealId);
  const edits = new Map<string, Entry | null>();
  for (const [id, value] of change) {
    const next = value && readEntry(value);
    if (next && next.id !== id) throw new Error("A meal item cannot change id");
    edits.set(identifier(id), next);
  }
  const expected = opened?.map(item => readEntry(item)) ?? [];
  return transact<Meal | undefined>(current => {
    const before = current.events.find((e): e is Meal => e.kind === "meal" && e.id === key);
    if (!before) {
      if (expected.length) throw conflict();
      return { changes: {}, result: undefined };
    }
    for (const item of expected) {
      if (!sameJson(before.items.find(i => i.id === item.id), item)) throw conflict();
    }
    const items = before.items.flatMap(i => {
      const patch = edits.get(i.id);
      return patch === null ? [] : [patch ?? i];
    });
    if (!items.length) return { changes: { deleteEvents: [key] }, result: undefined };
    const result = { ...before, items };
    return { changes: { events: [result] }, result };
  });
}

export function removeFromMeal(mealId: string, ids: string[], opened?: Entry[]) {
  return changeMealItems(mealId, new Map(ids.map(id => [id, null])), opened);
}
export async function moveMeal(mealId: string, at: number, from?: number) {
  const key = identifier(mealId), when = timestamp(at);
  await transact(current => {
    const before = current.events.find((e): e is Meal => e.kind === "meal" && e.id === key);
    if (from !== undefined && before?.at !== from) throw conflict();
    return { changes: before ? { events: [readEvent({ ...before, at: when })] } : {}, result: undefined };
  });
}

export function repeatMealBand(day: string, name: string) {
  return transact(current => {
    const result = repeatBand(current.events, day, name);
    return { changes: result ? { events: [result] } : {}, result };
  });
}
