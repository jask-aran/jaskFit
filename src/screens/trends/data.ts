import { createMemo, createSignal } from "solid-js";
import { diary, energyOn, expenditure, strength, trendOn, weightTrend, budgetDays } from "../../store/derived";
import { state } from "../../store/store";
import { addDays, daysBetween, goals, weighIns, dailyWeights, dateKey } from "../../domain/calc";
import { endOf, pathKg, phaseOf } from "../../domain/periods";
import { habitDays } from "../../domain/trends";
import { today } from "../../ctx";
import type { GoalPeriod, Macros } from "../../domain/types";

// What every Trends view reads: one row per day in the chosen range, built once per change.
export type Range = "1M" | "3M" | "6M" | "1Y";
export const RANGE_DAYS: Record<Range, number> = { "1M": 30, "3M": 91, "6M": 182, "1Y": 365 };
export const [range, setRange] = createSignal<Range>("3M");
export const from = () => addDays(today(), -(RANGE_DAYS[range()] - 1));

export type Row = {
  date: string; i: number; kg?: number; trend?: number; eaten?: number; logged: boolean; budget?: number; burn?: number; lo?: number; hi?: number;
  total: Macros; target?: Macros; trained: boolean; goal?: GoalPeriod;
};
export const rows = createMemo((): Row[] => {
  const f = from(), n = RANGE_DAYS[range()], days = diary().range(f, n), x = expenditure(), t = trendOn(), on = energyOn();
  const morning = new Map(dailyWeights(weighIns(state.events)).map(w => [dateKey(w.at), w.kg]));
  return days.map((d, i) => {
    const st = on.intake(d.date).status, logged = st === "complete" || st === "inferred", e = x.on(d.date);
    return { date: d.date, i, kg: morning.get(d.date), trend: t(d.date), eaten: d.meals.length ? d.total.kcal : undefined, logged,
      budget: d.target?.kcal, burn: e?.kcal, lo: e?.lo, hi: e?.hi, total: d.total, target: d.target,
      trained: d.workouts.some(w => w.status === "completed"), goal: d.goal };
  });
});
// Goal periods that overlap the range, each with its phase and where it ends.
export const periods = createMemo(() => {
  const all = goals(state.events), f = from(), to = today();
  return all.map((g, k) => {
    const next = all[k + 1]?.from, startKg = g.baseline?.kg ?? trendOn()(g.from);
    const end = endOf(g, weightTrend(), startKg), stop = [next ? addDays(next, -1) : undefined, end?.date, to].filter(Boolean).sort()[0]!;
    const phase = g.phase ?? (g.targetKg !== undefined && startKg !== undefined ? phaseOf((g.targetKg - startKg) / startKg * 100) : "maintain");
    return { g, start: g.from, stop, phase, startKg };
  }).filter(p => p.stop >= f && p.start <= to);
});
export const current = createMemo(() => periods().at(-1));
// The goal's weight path through the range and on to its target, and where today's pace would land.
export const goalPath = createMemo(() => {
  const p = current(); if (!p) return undefined;
  const g: GoalPeriod = p.g, { from: start, targetKg, targetDate } = g, startKg = p.startKg;
  if (targetKg === undefined || startKg === undefined) return undefined;
  const end = targetDate ?? addDays(start, 7 * 26), pts: { date: string; kg: number }[] = [];
  for (let d = start; d <= end; d = addDays(d, 7)) pts.push({ date: d, kg: pathKg(g, startKg, d) });
  pts.push({ date: end, kg: pathKg(g, startKg, end) });
  return { pts, end, target: targetKg };
});
export const projection = createMemo(() => {
  const ws = weightTrend().filter(w => w.date <= today()), g = goalPath();
  if (ws.length < 14 || !g) return undefined;
  const a = ws.filter(w => daysBetween(w.date, today()) <= 21)[0], b = ws.at(-1)!;
  const perDay = (b.trend - a.trend) / Math.max(1, daysBetween(a.date, b.date));
  if (!perDay || (g.target - b.trend) / perDay < 0) return { pts: [{ date: b.date, kg: b.trend }], perDay };
  const days = Math.min(365, Math.ceil((g.target - b.trend) / perDay));
  return { pts: [{ date: b.date, kg: b.trend }, { date: addDays(b.date, days), kg: g.target }], perDay, reach: addDays(b.date, days) };
});
export const habits = createMemo(() => habitDays(state.events, energyOn().intake, addDays(today(), -83), today()));
export { strength, budgetDays, expenditure, weightTrend };
