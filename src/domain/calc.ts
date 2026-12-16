import type { Cook, Event, GoalPeriod, Ingredient, Macros, Meal, MealItem, Settings, WeighIn, Discard } from "./types";

export const KCAL_PER_KG = 7700;
export const KJ = 4.184;
export const zero = (): Macros => ({ kcal: 0, p: 0, c: 0, f: 0 });
export const add = (a: Macros, b: Macros): Macros => ({ kcal: a.kcal + b.kcal, p: a.p + b.p, c: a.c + b.c, f: a.f + b.f });
export const scale = (m: Macros, k: number): Macros => ({ kcal: m.kcal * k, p: m.p * k, c: m.c * k, f: m.f * k });
export const ofGrams = (per100: Macros, g: number) => scale(per100, g / 100);

// Local calendar dates as YYYY-MM-DD, never UTC.
export const dateKey = (t: number | Date) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const parseKey = (k: string) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
export const addDays = (k: string, n: number) => { const d = parseKey(k); d.setDate(d.getDate() + n); return dateKey(d); };
export const daysBetween = (a: string, b: string) => Math.round((parseKey(b).getTime() - parseKey(a).getTime()) / 864e5);
export const weekStart = (k: string) => { const d = parseKey(k); const off = (d.getDay() + 6) % 7; return addDays(k, -off); };

// Cooks: ingredients are raw; the cooked pot weight maps them to per-gram of the cooked food.
export const ingredientTotals = (ings: Ingredient[]) => ings.reduce((s, i) => add(s, ofGrams(i.per100, i.g)), zero());
export const cookPer100 = (c: Pick<Cook, "ingredients" | "cookedG">): Macros => {
  const t = ingredientTotals(c.ingredients); const g = c.cookedG || c.ingredients.reduce((s, i) => s + i.g, 0) || 1;
  return scale(t, 100 / g);
};
export const cookRemaining = (cook: Cook, events: Event[]) => {
  let left = cook.cookedG;
  for (const e of events) {
    if (e.kind === "meal") for (const it of e.items) if (it.ref?.type === "cook" && it.ref.id === cook.id) left -= it.g;
    if (e.kind === "discard" && e.cookId === cook.id) left -= e.g;
  }
  return Math.max(0, Math.round(left));
};
export const fridge = (events: Event[]) => events.filter((e): e is Cook => e.kind === "cook" && e.done)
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

// Energy. Mifflin-St Jeor; Katch-McArdle when body fat is known (tdeecalculator.net uses the same).
export const bmr = (s: Settings, kg: number) => s.bodyFat ? 370 + 21.6 * kg * (1 - s.bodyFat / 100) : 10 * kg + 6.25 * s.heightCm - 5 * s.age + (s.sex === "m" ? 5 : -161);
export const formulaTdee = (s: Settings, kg: number) => Math.round(bmr(s, kg) * s.activity);

export const weighIns = (events: Event[]) => events.filter((e): e is WeighIn => e.kind === "weigh").sort((a, b) => a.at - b.at);
// Exponentially smoothed trend weight (10% per day), the usual way to read through water swings.
export const trend = (ws: WeighIn[]) => { let t: number | undefined; const out: { at: number; kg: number; trend: number }[] = [];
  for (const w of ws) { t = t === undefined ? w.kg : t + 0.1 * (w.kg - t); out.push({ at: w.at, kg: w.kg, trend: t }); } return out; };
export const currentKg = (events: Event[]) => { const tr = trend(weighIns(events)); return tr.length ? tr[tr.length - 1].trend : undefined; };

// Adaptive TDEE: intake − energy implied by the trend change, once there are ≥14 logged days and 2+ weigh-ins.
export const adaptiveTdee = (events: Event[], today: string) => {
  const from = addDays(today, -28); const days = new Map<string, number>();
  for (const e of events) if (e.kind === "meal") { const k = dateKey(e.at); if (k >= from && k < today) days.set(k, (days.get(k) ?? 0) + mealTotal(e).kcal); }
  const tr = trend(weighIns(events)).filter((x) => dateKey(x.at) >= from);
  if (days.size < 14 || tr.length < 2) return undefined;
  const intake = [...days.values()].reduce((a, b) => a + b, 0) / days.size;
  const span = Math.max(1, (tr[tr.length - 1].at - tr[0].at) / 864e5);
  const perDay = (tr[tr.length - 1].trend - tr[0].trend) / span;
  return Math.round(intake - perDay * KCAL_PER_KG);
};
export const maintenance = (events: Event[], s: Settings, today: string) => {
  const kg = currentKg(events) ?? 75; const f = formulaTdee(s, kg); const a = adaptiveTdee(events, today);
  return { kcal: a ?? f, formula: f, adaptive: a, kg };
};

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
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export const itemTotal = (it: MealItem) => ofGrams(it.per100, it.g);
export const mealTotal = (m: Meal) => m.items.reduce((s, it) => add(s, itemTotal(it)), zero());
export const mealTitle = (m: Meal) => m.name || (m.items.length === 1 ? m.items[0].name : bandOf(m.at).name);
export const oneItemMeal = (at: number, it: Omit<MealItem, "id">): Meal => ({ id: uid(), kind: "meal", at, items: [{ id: uid(), ...it }] });
// Meals saved before items existed were a single food: read them as a one-item meal.
export const normalizeMeal = (m: any): Meal => m.items ? m : { id: m.id, kind: "meal", at: m.at, items: [{ id: m.id + "-0", name: m.name, g: m.g, per100: m.per100, ref: m.ref, serving: m.serving }] };
