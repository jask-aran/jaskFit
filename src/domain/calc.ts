import type { Cook, Entry, Event, GoalPeriod, Macros, Meal, Settings, WeighIn, Discard } from "./types";
import { sumOf, macrosOf, cookPer100 } from "./entry";
export { cookPer100 };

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

// Energy. Mifflin-St Jeor; Katch-McArdle when body fat is known (tdeecalculator.net uses the same).
export const bmr = (s: Settings, kg: number) => s.bodyFat ? 370 + 21.6 * kg * (1 - s.bodyFat / 100) : 10 * kg + 6.25 * s.heightCm - 5 * s.age + (s.sex === "m" ? 5 : -161);
export const formulaTdee = (s: Settings, kg: number) => Math.round(bmr(s, kg) * s.activity);

export const weighIns = (events: Event[]) => events.filter((e): e is WeighIn => e.kind === "weigh").sort((a, b) => a.at - b.at);
// Exponentially smoothed trend weight (10% per day), the usual way to read through water swings.
// Trend weight: smoothed so a day's water and salt don't move it, without lagging behind a steady change. It keeps a
// level and a rate (kg a day, Holt's method over the real gaps between weigh-ins): each weigh-in nudges the level
// toward the reading (more after a longer gap), and the rate toward how fast the level is moving.
export const trend = (ws: WeighIn[]) => { const out: { at: number; kg: number; trend: number }[] = []; let level: number | undefined, rate = 0, last = 0;
  for (const w of ws) {
    if (level === undefined) level = w.kg;
    else { const dt = Math.max(0.25, (w.at - last) / 864e5); const a = 1 - Math.pow(0.9, dt), b = 1 - Math.pow(0.97, dt);
      const guess = level + rate * dt, next = guess + a * (w.kg - guess); rate = rate + b * ((next - level) / dt - rate); level = next; }
    last = w.at; out.push({ at: w.at, kg: w.kg, trend: level });
  } return out; };
// When each food was last eaten or cooked with (newest wins: events are in time order). Recent lists sort by it.
export const usedAt = (events: Event[]) => { const m = new Map<string, number>();
  for (const e of events) if (e.kind === "meal" || e.kind === "cook") for (const i of e.kind === "meal" ? e.items : e.ingredients) if (i.src.kind === "food") m.set(i.src.id, e.at);
  return m; };
export const byRecent = (events: Event[]) => { const m = usedAt(events); return (a: { id: string; name: string }, b: { id: string; name: string }) => (m.get(b.id) ?? 0) - (m.get(a.id) ?? 0) || a.name.localeCompare(b.name); };
export const currentKg = (events: Event[]) => { const tr = trend(weighIns(events)); return tr.length ? tr[tr.length - 1].trend : undefined; };

// What you burn a day, learned from your own log. Over the last four weeks: average intake on days you logged, less
// the energy that went into or out of your body (the slope of your weight, fitted through every weigh-in, at
// 7,700 kcal a kg). That measurement is trusted in proportion to how much there is of it (full at three weeks of
// logged days and three weeks between weigh-ins) and blended with the formula, so the estimate moves from the
// formula to your own number gradually. A measurement far from the formula (a half-logged week) is held to 60–150%.
export const WINDOW = 28, FULL = 21;
export const expenditure = (events: Event[], s: Settings, today: string) => {
  const upTo = weighIns(events).filter((w) => dateKey(w.at) <= today); const all = trend(upTo);
  const kg = all.length ? all[all.length - 1].trend : 75; const formula = formulaTdee(s, kg);
  const from = addDays(today, -WINDOW); const days = new Map<string, number>();
  for (const e of events) if (e.kind === "meal") { const k = dateKey(e.at); if (k >= from && k < today) days.set(k, (days.get(k) ?? 0) + mealTotal(e).kcal); }
  const tr = all.filter((x) => dateKey(x.at) >= from);
  const spanDays = tr.length > 1 ? (tr[tr.length - 1].at - tr[0].at) / 864e5 : 0;
  let measured: number | undefined;
  if (days.size && tr.length > 1 && spanDays >= 3) {
    // Fitted through the raw weigh-ins: the fit averages out the noise itself, and the smoothed trend lags real change.
    const xs = tr.map((x) => (x.at - tr[0].at) / 864e5), ys = tr.map((x) => x.kg);
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
    const slope = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / (xs.reduce((a, x) => a + (x - mx) ** 2, 0) || 1); // kg a day
    const intake = [...days.values()].reduce((a, b) => a + b, 0) / days.size;
    measured = Math.min(formula * 1.5, Math.max(formula * 0.6, intake - slope * KCAL_PER_KG));
  }
  const confidence = measured === undefined ? 0 : Math.min(1, days.size / FULL) * Math.min(1, spanDays / FULL);
  const kcal = Math.round(confidence * (measured ?? formula) + (1 - confidence) * formula);
  return { kcal, formula, measured: measured === undefined ? undefined : Math.round(measured), confidence, loggedDays: days.size, kg };
};
// Kept for callers that ask for maintenance: the same estimate. `adaptive` is the measured number once it carries
// any weight, so screens can say the figure is from your log.
export const maintenance = (events: Event[], s: Settings, today: string) => {
  const x = expenditure(events, s, today);
  return { kcal: x.kcal, formula: x.formula, adaptive: x.confidence > 0 ? x.kcal : undefined, confidence: x.confidence, kg: x.kg };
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

export const mealTotal = (m: Pick<Meal, "items">) => sumOf(m.items);
export const mealTitle = (m: Meal) => m.items.length === 1 ? m.items[0].name : bandOf(m.at).name;
export const oneItemMeal = (at: number, it: Entry): Meal => ({ id: uid(), kind: "meal", at, items: [it] });
