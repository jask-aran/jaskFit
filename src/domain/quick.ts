import { dateKey } from "./calendar";
import { addDays, parseKey } from "./calc";
import { bandOf } from "./meals";
import { fromFood, fromRecipe } from "./entry";
import type { Entry, Event, Food, Preset, Recipe } from "./types";

// What's worth one tap: what you usually have at this meal, and the workout that's next.

export const sourceKey = (e: Entry) => e.src.kind === "quick" ? `q:${e.name}` : e.src.id;

/** The foods and recipes you've had most at this meal over the last eight weeks, most often first, at the amount you
    last had and today's label. min: how many times makes it usual. */
export function usualAt(log: { events: Event[]; foods: Food[]; recipes: Recipe[] }, at: { day: string; band: string }, skip: Set<string>, min = 1): Entry[] {
  const since = addDays(at.day, -56), seen = new Map<string, { n: number; at: number; e: Entry }>();
  for (const ev of log.events) {
    if (ev.kind !== "meal" || bandOf(ev.at).name !== at.band) continue;
    const day = dateKey(ev.at); if (day < since || day > at.day) continue;
    for (const e of ev.items) if (e.src.kind === "food" || e.src.kind === "recipe") {
      const was = seen.get(e.src.id);
      seen.set(e.src.id, { n: (was?.n ?? 0) + 1, at: Math.max(was?.at ?? 0, ev.at), e: was && was.at > ev.at ? was.e : e });
    }
  }
  return [...seen].filter(([k, x]) => x.n >= min && !skip.has(k)).sort((a, b) => b[1].n - a[1].n || b[1].at - a[1].at).flatMap(([k, { e }]) => {
    const f = log.foods.find(x => x.id === k), r = log.recipes.find(x => x.id === k);
    return f ? [{ ...fromFood(f), amt: e.amt, unit: e.unit, unitAmt: e.unitAmt }] : r ? [fromRecipe(r)] : [];
  });
}

/** Days until a planned workout is next due (0 is today); 7 when it has no days. */
export const dueIn = (p: Pick<Preset, "days">, day: string) => p.days?.length ? Math.min(...p.days.map(d => (d - (parseKey(day).getDay() + 6) % 7 + 7) % 7)) : 7;
