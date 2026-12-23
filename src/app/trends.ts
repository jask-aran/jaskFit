import { createMemo, createRoot, createSignal } from "solid-js";
import { activeGoal, budgetDays, expenditure, goalEnd, held, strength, weightTrend } from "./log";
import { addDays, daysBetween, goals, weighIns, dailyWeights, dateKey, weekStart } from "../domain/calc";
import { pathKg, phaseOf } from "../domain/periods";
import { delta, habitDays, outlook } from "../domain/trends";
import { KCAL_PER_KG } from "../domain/energy";
import { sheets, today, view } from "./nav";
import type { GoalPeriod, Macros } from "../domain/types";

// Trends reads the log only while it's in view, as its page does.
const log = createRoot(() => held(() => view() === "trends" && !sheets().length));
// What every Trends view reads: one row per day in the chosen range, built once per change.
export type Range = "1M" | "3M" | "6M" | "1Y";
export const RANGE_DAYS: Record<Range, number> = { "1M": 30, "3M": 91, "6M": 182, "1Y": 365 };
export const [range, setRange] = createSignal<Range>("3M");
// The day you first logged anything. A range that goes back further starts there instead (two weeks at least), not on blank months.
const firstDay = createMemo(() => { const at = log.events().reduce((m, e) => e.kind !== "goal" && e.at < m ? e.at : m, Infinity); return Number.isFinite(at) ? dateKey(at) : undefined; });
export const from = createMemo(() => {
  const f = addDays(today(), -(RANGE_DAYS[range()] - 1)), first = firstDay();
  if (!first) return f;
  const start = first < addDays(today(), -13) ? first : addDays(today(), -13);
  return start > f ? start : f;
});

export type Row = {
  date: string; i: number; kg?: number; trend?: number; eaten?: number; logged: boolean; budget?: number; burn?: number; lo?: number; hi?: number;
  total: Macros; target?: Macros; trained: boolean; goal?: GoalPeriod;
};
export const rows = createMemo((): Row[] => {
  const f = from(), n = daysBetween(f, today()) + 1, days = log.diary().range(f, n), x = log.expenditure(), t = log.trendOn(), on = log.energyOn();
  const morning = new Map(dailyWeights(weighIns(log.events())).map(w => [dateKey(w.at), w.kg]));
  return days.map((d, i) => {
    const st = on.intake(d.date).status, logged = st === "complete" || st === "inferred", e = x.on(d.date);
    return { date: d.date, i, kg: morning.get(d.date), trend: t(d.date), eaten: d.meals.length ? d.total.kcal : undefined, logged,
      budget: d.target?.kcal, burn: e?.kcal, lo: e?.lo, hi: e?.hi, total: d.total, target: d.target,
      trained: d.workouts.some(w => w.status === "completed"), goal: d.goal };
  });
});
// Goal periods that overlap the range, each with its phase and where it ends.
export const periods = createMemo(() => {
  const all = goals(log.events()), f = from(), to = today();
  return all.map((g, k) => {
    const next = all[k + 1]?.from, startKg = g.baseline?.kg ?? log.trendOn()(g.from);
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
  const ws = log.weightTrend().filter(w => w.date <= today()), g = goalPath(), b = ws.at(-1), d = delta(ws, today(), 28);
  if (ws.length < 14 || !g || !b || !d) return undefined;
  const span = Math.max(1, daysBetween(d.since, b.date)), t = today(), on = log.energyOn(), x = log.expenditure(), eaten: number[] = [];
  for (let k = 27; k >= 0; k--) { const day = addDays(t, -k), i = on.intake(day), burn = x.on(day)?.kcal; if (burn !== undefined && (i.status === "complete" || i.status === "inferred")) eaten.push(i.kcal - burn); }
  const { mid, spread } = outlook(d.kg / span * 7, eaten.length >= 7 ? eaten.reduce((n, v) => n + v, 0) / eaten.length * 7 / KCAL_PER_KG : undefined);
  const perDay = mid / 7, days = perDay ? (g.target - b.trend) / perDay : -1, reach = days >= 0 && days <= 365 ? addDays(b.date, Math.ceil(days)) : undefined;
  // On the goal's date: the likely weight and its range, for the line, the band and the figures beside them.
  const to = g.end > t ? g.end : reach, n = to ? daysBetween(b.date, to) : 0, at = (k: number) => b.trend + (mid + k * spread) / 7 * n, ends = [at(-1), at(1)].sort((p, q) => p - q);
  return { pts: [{ date: b.date, kg: b.trend }, ...(to && n > 0 ? [{ date: to, kg: at(0) }] : [])], perDay, reach, ...(to && n > 0 ? { end: { date: to, kg: at(0), lo: ends[0], hi: ends[1] } } : {}) };
});
// What's ahead on a chart: the goal's date, or where your pace lands once that's passed.
export const ahead = createMemo(() => { const g = goalPath(); return !g ? undefined : g.end > today() ? g.end : projection()?.reach; });
/** The days a chart covers, all drawn at one scale so a slope means the same on both sides of today: from the first day
    there's something to draw, for as long as the range, and always some of what's ahead. arrives: where that reaches the end. */
export const chartDays = (drawn: (r: Row) => boolean) => {
  const t = today(), eve = addDays(t, -1), first = rows().find(drawn)?.date ?? eve, since = first < eve ? first : eve, n = RANGE_DAYS[range()], end = ahead();
  const far = [addDays(since, n), addDays(t, Math.round(n / 3))].sort()[1];
  return { since, until: !end ? null : end < far ? end : far, arrives: end && end <= far ? end : null };
};
// Where the trend sits against the goal's path today: the gap in kg, and whether that's on plan (within 0.15), ahead or behind.
export const standing = createMemo(() => {
  const p = current(), kg = log.trendOn()(today());
  if (!p || p.g.targetKg === undefined || p.startKg === undefined || kg === undefined) return undefined;
  const gap = kg - pathKg(p.g, p.startKg, today()), toward = Math.sign(p.g.targetKg - p.startKg);
  return { left: Math.abs(p.g.targetKg - kg), gap: Math.abs(gap), state: Math.abs(gap) <= 0.15 ? "on" as const : gap * toward > 0 ? "ahead" as const : "behind" as const };
});
// How much there is to go on (Empty, early and no-goal states board): screens ask this, never the data itself.
export const stage = createMemo(() => {
  const ws = log.weightTrend(), t = today(), since = firstDay() ? daysBetween(firstDay()!, t) : 0;
  const burn = log.energyOn()(t), lately = addDays(t, -27), trained = log.events().some(e => e.kind === "workout" && e.status === "completed" && dateKey(e.at) >= lately);
  // How far along each line is: weigh-ins, days of eating in the last four weeks, and weeks trained.
  let fed = 0; for (let k = 0; k < 28; k++) { const s = log.energyOn().intake(addDays(t, -k)).status; if (s === "complete" || s === "inferred") fed++; }
  const trainedWeeks = new Set(log.events().flatMap(e => e.kind === "workout" && e.status === "completed" ? [weekStart(dateKey(e.at))] : [])).size;
  return { weighIns: ws.length, fed, trainedWeeks, any: !!firstDay(), early: ws.length < 7 || since < 14, days: since, learning: burn.matchedDays < 7 || burn.confidence < 0.2, trained, strength: log.strength().length > 1 };
});
// Habits over the last year, from the first day anything was logged.
export const yearHabits = createMemo(() => { const first = log.events().reduce((d, e) => "at" in e && dateKey(e.at) < d ? dateKey(e.at) : d, today()), year = addDays(today(), -364); return habitDays(log.events(), log.energyOn().intake, first > year ? first : year, today()); });
export const habits = createMemo(() => habitDays(log.events(), log.energyOn().intake, addDays(today(), -83), today()));
export { strength, budgetDays, expenditure, weightTrend };
