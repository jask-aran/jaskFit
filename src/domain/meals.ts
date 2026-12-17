import { atHour, dateKey, isDateKey } from "./calendar";
import { sumOf } from "./entry";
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

