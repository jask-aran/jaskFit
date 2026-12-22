import { createMemo, createSignal } from "solid-js";
import { diary, energyOn, expenditure, strength, trendOn, weightTrend, budgetDays, goalEnd, activeGoal } from "../../store/derived";
import { state } from "../../store/store";
import { addDays, daysBetween, goals, weighIns, dailyWeights, dateKey } from "../../domain/calc";
import { pathKg, phaseOf } from "../../domain/periods";
import { habitDays } from "../../domain/trends";
import { today } from "../../ctx";
import type { GoalPeriod, Macros } from "../../domain/types";

// What every Trends view reads: one row per day in the chosen range, built once per change.
export type Range = "1M" | "3M" | "6M" | "1Y";
export const RANGE_DAYS: Record<Range, number> = { "1M": 30, "3M": 91, "6M": 182, "1Y": 365 };
export const [range, setRange] = createSignal<Range>("3M");
// The day you first logged anything. In your first month the charts start there (two weeks at least), not on blank months.
const firstDay = createMemo(() => { const at = state.events.reduce((m, e) => e.kind !== "goal" && e.at < m ? e.at : m, Infinity); return Number.isFinite(at) ? dateKey(at) : undefined; });
export const from = createMemo(() => {
  const f = addDays(today(), -(RANGE_DAYS[range()] - 1)), first = firstDay();
  if (!first || first <= addDays(today(), -30)) return f;
  const start = first < addDays(today(), -13) ? first : addDays(today(), -13);
  return start > f ? start : f;
});

export type Row = {
  date: string; i: number; kg?: number; trend?: number; eaten?: number; logged: boolean; budget?: number; burn?: number; lo?: number; hi?: number;
  total: Macros; target?: Macros; trained: boolean; goal?: GoalPeriod;
};
export const rows = createMemo((): Row[] => {
  const f = from(), n = daysBetween(f, today()) + 1, days = diary().range(f, n), x = expenditure(), t = trendOn(), on = energyOn();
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
    const end = goalEnd(g), stop = [next ? addDays(next, -1) : undefined, end?.date, to].filter(Boolean).sort()[0]!;
    const phase = g.phase ?? (g.targetKg !== undefined && startKg !== undefined ? phaseOf((g.targetKg - startKg) / startKg * 100) : "maintain");
    return { g, start: g.from, stop, phase, startKg };
  }).filter(p => p.stop >= f && p.start <= to);
});
export const current = createMemo(() => { const g = activeGoal(today()); return g && periods().find(p => p.g.id === g.id); });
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
// The chart's time axis: the range up to today on the left, then what's ahead (the goal's date or where your pace
// lands, whichever is later) squeezed into the last fifth. With nothing ahead, today is the right edge.
export const ahead = createMemo(() => {
  const g = goalPath(), t = today(), p = projection();
  if (!g || (g.end <= t && !p?.reach)) return undefined;
  return [g.end, p?.reach ?? ""].sort().at(-1)!;
});
export function timeScale(width: number) {
  const f = from(), t = today(), end = ahead(), now = end ? width * 0.8 : width, past = Math.max(1, daysBetween(f, t));
  return { now, x: (d: string) => d <= t || !end ? daysBetween(f, d) / past * now : now + daysBetween(t, d) / Math.max(1, daysBetween(t, end)) * (width - now) };
}
// Where the trend sits against the goal's path today: the gap in kg, and whether that's on plan (within 0.15), ahead or behind.
export const standing = createMemo(() => {
  const p = current(), kg = trendOn()(today());
  if (!p || p.g.targetKg === undefined || p.startKg === undefined || kg === undefined) return undefined;
  const gap = kg - pathKg(p.g, p.startKg, today()), toward = Math.sign(p.g.targetKg - p.startKg);
  return { left: Math.abs(p.g.targetKg - kg), gap: Math.abs(gap), state: Math.abs(gap) <= 0.15 ? "on" as const : gap * toward > 0 ? "ahead" as const : "behind" as const };
});
// How much there is to go on (Empty, early and no-goal states board): screens ask this, never the data itself.
export const stage = createMemo(() => {
  const ws = weightTrend(), t = today(), since = firstDay() ? daysBetween(firstDay()!, t) : 0;
  const burn = energyOn()(t), lately = addDays(t, -27), trained = state.events.some(e => e.kind === "workout" && e.status === "completed" && dateKey(e.at) >= lately);
  return { any: !!firstDay(), early: ws.length < 7 || since < 14, days: since, learning: burn.matchedDays < 7 || burn.confidence < 0.2, trained, strength: strength().length > 1 };
});
// Habits over the last year, from the first day anything was logged.
export const yearHabits = createMemo(() => { const first = state.events.reduce((d, e) => "at" in e && dateKey(e.at) < d ? dateKey(e.at) : d, today()), year = addDays(today(), -364); return habitDays(state.events, energyOn().intake, first > year ? first : year, today()); });
export const habits = createMemo(() => habitDays(state.events, energyOn().intake, addDays(today(), -83), today()));
export { strength, budgetDays, expenditure, weightTrend };
