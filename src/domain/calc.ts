import type { Cook, Entry, Event, GoalPeriod, Macros, Meal, WeighIn, Discard } from "./types";
import { sumOf, add, zero, scale } from "./entry";
import { dateKey, addDays } from "./calendar";
import { KCAL_PER_KG } from "./energy";
import { uid } from "./id";

export * from "./calendar";
export * from "./energy";
export * from "./weight";
export { uid } from "./id";
export { cookPer100, scale, add, zero } from "./entry";

export const KJ = 4.184;
export const ofGrams = (per100: Macros, g: number) => scale(per100, g / 100);

// What's left in a pot: its cooked weight less what meals took and what was thrown out. cookBalance can go below zero
// (a meal asking for more than is there); cookRemaining is what the fridge shows.
export const cookRemaining = (cook: Cook, events: Event[]) => Math.max(0, cookBalance(cook, events));
export const cookBalance = (cook: Cook, events: Event[]) => {
  let left = cook.cookedG;
  for (const e of events) {
    if (e.kind === "meal") for (const it of e.items) if (it.src.kind === "cook" && it.src.id === cook.id) left -= it.amt;
    if (e.kind === "discard" && e.cookId === cook.id) left -= e.g;
  }
  return Math.round(left);
};
// The log as it would be with the open meal saved: its saved copy (if any) swapped for what's on screen. The fridge
// worked out from this counts portions already in the meal, so two taps can't take the same last 100 g.
export const withMeal = (events: Event[], m: { id?: string; at: number; items: Meal["items"] }): Event[] =>
  [...events.filter((e) => e.id !== m.id), { id: m.id ?? "open-meal", kind: "meal", at: m.at, items: m.items }];
export const fridge = (events: Event[]) => events.filter((e): e is Cook => e.kind === "cook" && e.cookedG > 0 && (e as { done?: boolean }).done !== false)
  .map((c) => ({ cook: c, left: cookRemaining(c, events), ageDays: Math.floor((Date.now() - c.at) / 864e5) }))
  .filter((x) => x.left > 0).sort((a, b) => b.cook.at - a.cook.at);

// Bands: a meal logged to a bucket gets that bucket's time, so everything has a time.
export const BANDS = [
  { name: "Breakfast", from: 4, to: 10.5, at: 8 },
  { name: "Lunch", from: 10.5, to: 14.5, at: 12.5 },
  { name: "Snack", from: 14.5, to: 17, at: 15.5 },
  { name: "Dinner", from: 17, to: 28, at: 19 },
] as const;
export const bandOf = (t: number) => { const d = new Date(t); const h = d.getHours() + d.getMinutes() / 60; const hh = h < 4 ? h + 24 : h; return BANDS.find((b) => hh >= b.from && hh < b.to) ?? BANDS[3]; };

// When each food was last eaten or cooked with (newest wins: events are in time order). Recent lists sort by it.
export const usedAt = (events: Event[]) => { const m = new Map<string, number>();
  for (const e of events) if (e.kind === "meal" || e.kind === "cook") for (const i of e.kind === "meal" ? e.items : e.ingredients) if (i.src.kind === "food") m.set(i.src.id, e.at);
  return m; };
export const byRecent = (events: Event[]) => { const m = usedAt(events); return (a: { id: string; name: string }, b: { id: string; name: string }) => (m.get(b.id) ?? 0) - (m.get(a.id) ?? 0) || a.name.localeCompare(b.name); };

// Goals are append-only periods; a period runs until the next one starts.
export const goals = (events: Event[]) => events.filter((e): e is GoalPeriod => e.kind === "goal").sort((a, b) => a.from < b.from ? -1 : a.from > b.from ? 1 : a.at - b.at);
export const goalOn = (events: Event[], date: string) => { let g: GoalPeriod | undefined; for (const x of goals(events)) if (x.from <= date) g = x; return g; };
export const goalTo = (events: Event[], g: GoalPeriod) => goals(events).find((x) => x.from > g.from)?.from;
export const kcalForDate = (tdee: number, kg: number, targetKg: number, days: number) => Math.round(tdee - ((kg - targetKg) * KCAL_PER_KG) / Math.max(days, 1));
export const paceFor = (tdee: number, kcal: number) => -((tdee - kcal) * 7) / KCAL_PER_KG; // kg per week, negative = losing
export const gramsFromSplit = (kcal: number, s: { p: number; c: number; f: number }) => ({ p: Math.round(kcal * s.p / 100 / 4), c: Math.round(kcal * s.c / 100 / 4), f: Math.round(kcal * s.f / 100 / 9) });
export const PRESETS = { Balanced: { p: 30, c: 40, f: 30 }, "Protein": { p: 35, c: 35, f: 30 }, "Low carb": { p: 35, c: 20, f: 45 } } as const;

export type DayView = { date: string; meals: Meal[]; cooks: Cook[]; discards: Discard[]; weigh?: WeighIn; goal?: GoalPeriod; total: Macros; target?: { kcal: number; p: number; c: number; f: number } };
export const dayView = (events: Event[], date: string): DayView => {
  const on = (t: number) => dateKey(t) === date;
  const meals = events.filter((e): e is Meal => e.kind === "meal" && on(e.at)).sort((a, b) => a.at - b.at);
  const cooks = events.filter((e): e is Cook => e.kind === "cook" && on(e.at));
  const discards = events.filter((e): e is Discard => e.kind === "discard" && on(e.at));
  const ws = events.filter((e): e is WeighIn => e.kind === "weigh" && on(e.at)).sort((a, b) => b.at - a.at);
  const goal = goalOn(events, date);
  const total = meals.reduce((s, m) => add(s, mealTotal(m)), zero());
  return { date, meals, cooks, discards, weigh: ws[0], goal, total, target: goal ? { kcal: goal.kcal, ...gramsFromSplit(goal.kcal, goal.split) } : undefined };
};
export const rangeView = (events: Event[], from: string, days: number) => Array.from({ length: days }, (_, i) => dayView(events, addDays(from, i)));

export const fmtE = (kcal: number, unit: "kcal" | "kJ") => Math.round(unit === "kJ" ? kcal * KJ : kcal).toLocaleString("en-AU");

export const mealTotal = (m: Pick<Meal, "items">) => sumOf(m.items);
export const mealTitle = (m: Meal) => m.items.length === 1 ? m.items[0].name : bandOf(m.at).name;
export const oneItemMeal = (at: number, it: Entry): Meal => ({ id: uid(), kind: "meal", at, items: [it] });
