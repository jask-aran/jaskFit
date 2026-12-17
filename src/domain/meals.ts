import { addDays, atHour, dateKey, isDateKey } from "./calendar";
import { copy, sumOf } from "./entry";
import { uid } from "./id";
import type { Event, Meal } from "./types";

// The first four hours of the civil day belong to the Dinner band.
// Band changes never move a meal onto another calendar day.
export const BANDS = [
  { name: "Breakfast", from: 4, to: 10.5, at: 8 },
  { name: "Lunch", from: 10.5, to: 14.5, at: 12.5 },
  { name: "Snack", from: 14.5, to: 17, at: 15.5 },
  { name: "Dinner", from: 17, to: 28, at: 19 },
] as const;

export function bandOf(at: number) {
  const time = new Date(at);
  const hour = time.getHours() + time.getMinutes() / 60;
  const h = hour < 4 ? hour + 24 : hour;
  return BANDS.find(b => h >= b.from && h < b.to) ?? BANDS[3];
}
export function bandTime(day: string, name: string) {
  const band = BANDS.find(b => b.name === name);
  if (!band || !isDateKey(day)) throw new Error("Invalid meal band or date");
  return atHour(day, band.at);
}
// A meal is a band of a day (Breakfast, Lunch, Snack, Dinner). Where several events share a band (older logs), the
// first is the one you add to.
export type MealAt = { day: string; band: string; id?: string };
export function findMeal(events: Event[], at: MealAt): Meal | undefined {
  if (at.id !== undefined) return events.find((e): e is Meal => e.kind === "meal" && e.id === at.id);
  let first: Meal | undefined;
  for (const e of events) {
    if (e.kind !== "meal" || (first && first.at <= e.at)) continue;
    if (dateKey(e.at) === at.day && bandOf(e.at).name === at.band) first = e;
  }
  return first;
}
export const mealAtOf = (m: Meal): MealAt => ({ day: dateKey(m.at), band: bandOf(m.at).name, id: m.id });

export const mealTotal = (m: Pick<Meal, "items">) => sumOf(m.items);
export const mealTitle = (m: Meal) => m.items.length === 1 ? m.items[0].name : bandOf(m.at).name;

// "Again" is only offered on an empty band. Recheck that condition on
// the latest log so two taps or a remote save cannot double the meal.
export function repeatBand(events: Event[], day: string, name: string): Meal | undefined {
  const at = bandTime(day, name);
  const yesterday = addDays(day, -1);
  const previous: Meal[] = [];
  for (const e of events) {
    if (e.kind !== "meal" && e.kind !== "cook") continue;
    const date = dateKey(e.at);
    if ((date !== day && date !== yesterday) || bandOf(e.at).name !== name) continue;
    if (date === day) return;
    if (e.kind === "meal") previous.push(e);
  }
  const items = previous.flatMap(m => m.items.map(copy));
  if (!items.length) return;
  return { id: uid(), kind: "meal", at, items };
}
