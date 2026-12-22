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

// Days each macro landed on target: protein at 90% or more, carbs and fat within 10%.
export function macroDays(days: readonly { total: Macros; target?: Macros; logged: boolean }[]) {
  const on = days.filter((d): d is { total: Macros; target: Macros; logged: boolean } => d.logged && !!d.target), near = (k: "c" | "f") => on.filter(d => Math.abs(d.total[k] - d.target[k]) <= d.target[k] * 0.1).length;
  return { p: on.filter(d => d.total.p >= d.target.p * 0.9).length, c: near("c"), f: near("f"), of: on.length };
}
// Values in weeks counted back from the last day, oldest first: the average of each, or nothing for an empty week.
export function weekly(values: readonly (number | undefined)[]) {
  const out: { i: number; v?: number }[] = [];
  for (let end = values.length; end > 0; end -= 7) { const at = Math.max(0, end - 7), w = values.slice(at, end).filter((v): v is number => v !== undefined); out.unshift({ i: at, ...(w.length ? { v: w.reduce((a, b) => a + b, 0) / w.length } : {}) }); }
  return out;
}
// How far there is to go at the start of a goal and at the end of each week since, in kg.
export function goalWeeks(trendOn: (d: string) => number | undefined, from: string, startKg: number, targetKg: number, today: string) {
  const left = (kg: number) => Math.max(0, (startKg - kg) * Math.sign(startKg - targetKg) * -1 + Math.abs(startKg - targetKg)), out = [{ date: from, left: Math.abs(startKg - targetKg) }];
  for (let d = addDays(from, 7); ; d = addDays(d, 7)) { const at = d < today ? d : today, kg = trendOn(at); if (at > out.at(-1)!.date && kg !== undefined) out.push({ date: at, left: left(kg) }); if (d >= today) return out; }
}
// The weight change the food log predicts (eaten against burn on logged days), beside what the trend did.
export function logVsScale(days: readonly { eaten?: number; burn?: number; trend?: number; logged: boolean }[], kcalPerKg: number) {
  const first = days.find(d => d.trend !== undefined)?.trend; let sum = 0;
  return days.map(d => { if (d.logged && d.eaten !== undefined && d.burn !== undefined) sum += (d.eaten - d.burn) / kcalPerKg; return { log: sum, scale: d.trend === undefined || first === undefined ? undefined : d.trend - first }; });
}
export function longest(days: readonly HabitDay[], key: keyof Omit<HabitDay, "date">) { let best = 0, n = 0; for (const d of days) { n = d[key] ? n + 1 : 0; best = Math.max(best, n); } return best; }
// How often a habit happens on each day of the week, Monday first.
export function byWeekday(days: readonly HabitDay[], key: keyof Omit<HabitDay, "date">) {
  const all = Array(7).fill(0), hit = Array(7).fill(0);
  for (const d of days) { const k = (new Date(d.date + "T12:00").getDay() + 6) % 7; all[k]++; if (d[key]) hit[k]++; }
  return all.map((n, i) => n ? hit[i] / n : 0);
}

// Where your weight is heading, in kg a week: the pace the scale shows and the pace your eating predicts, averaged. The
// spread covers both, so it's wide when they disagree; with too little logged it's the scale's pace alone.
export const outlook = (scale: number, eating?: number) => eating === undefined ? { mid: scale, spread: 0.08 } : { mid: (scale + eating) / 2, spread: Math.abs(scale - eating) / 2 + 0.08 };
