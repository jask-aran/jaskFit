import type { Event, Macros } from "./types";
import { scale } from "./entry";
export * from "./goals";
export * from "./diary";

export * from "./calendar";
export * from "./energy";
export * from "./weight";
export { uid } from "./id";
export { cookPer100, oneItemMeal, scale, add, zero } from "./entry";

export const KJ = 4.184;
export const ofGrams = (per100: Macros, g: number) => scale(per100, g / 100);

export * from "./fridge";

export * from "./meals";

// When each food was last eaten or cooked with (newest wins: events are in time order). Recent lists sort by it.
export const usedAt = (events: Event[]) => { const m = new Map<string, number>();
  for (const e of events) if (e.kind === "meal" || e.kind === "cook") for (const i of e.kind === "meal" ? e.items : e.ingredients) if (i.src.kind === "food") m.set(i.src.id, e.at);
  return m; };
export const byRecent = (events: Event[]) => { const m = usedAt(events); return (a: { id: string; name: string }, b: { id: string; name: string }) => (m.get(b.id) ?? 0) - (m.get(a.id) ?? 0) || a.name.localeCompare(b.name); };

export const fmtE = (kcal: number, unit: "kcal" | "kJ") => Math.round(unit === "kJ" ? kcal * KJ : kcal).toLocaleString("en-AU");
