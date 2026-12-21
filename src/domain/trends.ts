import { addDays, dateKey, daysBetween } from "./calendar";
import type { Event, Macros } from "./types";

// Small calculations the Trends screens share (Calculations board): weight deltas, habit days and streaks,
// averages against budget, and macros against their targets.

// Trend today minus trend n days ago; while there's less history than n days, since the first trend day.
export function delta(trend: readonly { date: string; trend: number }[], today: string, days: number) {
  if (!trend.length) return undefined;
  const now = trend.filter(w => w.date <= today).at(-1); if (!now) return undefined;
  const then = trend.filter(w => w.date <= addDays(today, -days)).at(-1) ?? trend[0];
  return { kg: now.trend - then.trend, since: then.date, full: daysBetween(then.date, today) >= days - 1 };
}

// A day counts for food when its intake is complete or inferred, for weight with any weigh-in, for training with a
// completed workout. Streaks count back from today (today doesn't break one until it's over).
export type HabitDay = { date: string; food: boolean; weight: boolean; training: boolean };
export function habitDays(events: readonly Event[], intake: (date: string) => { status: string }, from: string, through: string): HabitDay[] {
  const weighed = new Set<string>(), trained = new Set<string>();
  for (const e of events) {
    if (e.kind === "weigh") weighed.add(dateKey(e.at));
    if (e.kind === "workout" && e.status === "completed") trained.add(dateKey(e.at));
  }
  const out: HabitDay[] = [];
  for (let d = from; d <= through; d = addDays(d, 1)) {
    const s = intake(d).status;
    out.push({ date: d, food: s === "complete" || s === "inferred", weight: weighed.has(d), training: trained.has(d) });
  }
  return out;
}
export function streak(days: readonly HabitDay[], key: "food" | "weight") {
  let n = 0;
  for (let i = days.length - 1; i >= 0; i--) { if (days[i][key]) n++; else if (i === days.length - 1) continue; else break; }
  return n;
}
export function perWeek(days: readonly HabitDay[], key: keyof Omit<HabitDay, "date">, weeks = 4) {
  const recent = days.slice(-weeks * 7);
  return recent.filter(d => d[key]).length / (recent.length / 7 || 1);
}

// Logged days in a range against their budget: the averages, the gap, and how many landed within ±150.
export function vsBudget(days: readonly { kcal?: number; budget?: number }[], within = 150) {
  const logged = days.filter((d): d is { kcal: number; budget: number } => d.kcal !== undefined && d.budget !== undefined);
  if (!logged.length) return undefined;
  const avg = (f: (d: { kcal: number; budget: number }) => number) => logged.reduce((t, d) => t + f(d), 0) / logged.length;
  return { eaten: avg(d => d.kcal), budget: avg(d => d.budget), gap: avg(d => d.kcal - d.budget), within: logged.filter(d => Math.abs(d.kcal - d.budget) <= within).length, logged: logged.length };
}
export function rolling(values: readonly (number | undefined)[], n = 7) {
  return values.map((_, i) => { const w = values.slice(Math.max(0, i - n + 1), i + 1).filter((v): v is number => v !== undefined); return w.length ? w.reduce((a, b) => a + b, 0) / w.length : undefined; });
}
// Average macros on logged days against the target grams, and the days protein was within 10% or over.
export function macroAverages(days: readonly { total: Macros; target?: Macros; logged: boolean }[]) {
  const logged = days.filter(d => d.logged);
  if (!logged.length) return undefined;
  const avg = (k: keyof Macros, src: "total" | "target") => logged.reduce((t, d) => t + (d[src]?.[k] ?? 0), 0) / logged.length;
  const proteinDays = logged.filter(d => d.target && d.total.p >= d.target.p * 0.9).length;
  return { eaten: { kcal: avg("kcal", "total"), p: avg("p", "total"), c: avg("c", "total"), f: avg("f", "total") },
    target: { kcal: avg("kcal", "target"), p: avg("p", "target"), c: avg("c", "target"), f: avg("f", "target") }, proteinDays, logged: logged.length };
}
