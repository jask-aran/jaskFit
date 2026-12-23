import { createMemo } from "solid-js";
import { state, putEvent, saveGoal } from "../store/store";
import { activeGoal, catalog, diary, energyOn, expenditure, goalEnd, strength, trendOn, weightTrend } from "../store/derived";
import { addDays, dateKey, daysBetween, goalHistory, goals, parseKey } from "../domain/calc";
import { fitStrengthPrior, pathKg, phaseOf, review, spans, strengthLine, type Span } from "../domain/periods";
import { workouts } from "../domain/workout";
import { sessions } from "../domain/progress";
import { weekly } from "../domain/trends";
import { uid } from "../domain/id";
import { E, today } from "./nav";
import { goalSource } from "../machines/goal";
import type { GoalPeriod, Phase } from "../domain/types";

// What the goal screens say about each goal: its name, days, how it ended, and its review.
export const goalSpans = createMemo(() => spans(goals(state.events), goalEnd, today()));
/** The last goal, once it's over and before the next one starts. */
export const lastGoal = createMemo(() => activeGoal(today()) ? undefined : goalSpans().at(-1));

export const PHASE: Record<Phase, string> = { lose: "Cut", maintain: "Maintain", gain: "Gain" };
export const STATUS: Record<Span["status"], string> = { active: "Active", reached: "Reached", finished: "Finished", stopped: "Stopped", replaced: "Replaced" };
export const startKg = (g: GoalPeriod) => g.baseline?.kg ?? trendOn()(g.from);
export function phase(g: GoalPeriod): Phase {
  const kg = startKg(g);
  if (g.phase) return g.phase;
  if (g.targetKg !== undefined && kg) return phaseOf((g.targetKg - kg) / kg * 100);
  // An intake goal from before phases: how far its budget sat from the burn it started with.
  const gap = g.kcal - (g.baseline?.maintenance ?? g.kcal); return gap < -150 ? "lose" : gap > 150 ? "gain" : "maintain";
}
export const dayOf = (k: string, year = false) => parseKey(k).toLocaleDateString("en-AU", { day: "numeric", month: "short", ...(year || (k.slice(0, 4) !== today().slice(0, 4) && !(k > today() && daysBetween(today(), k) < 365)) ? { year: "numeric" } : {}) });
export const goalName = (g: GoalPeriod) => g.targetKg !== undefined ? `${g.targetKg} kg by ${dayOf(g.targetDate!)}` : `Eat ${E(g.kcal)} a day`;
/** How long your goals go back: weeks, then months, then years. */
export const howLong = (days: number) => { const [n, u] = days < 60 ? [Math.max(1, Math.round(days / 7)), "week"] : days < 330 ? [Math.round(days / 30.44), "month"] : [Math.round(days / 365.25), "year"]; return `${n} ${u}${n === 1 ? "" : "s"}`; };
export const spanDates = (s: Span) => `${dayOf(s.g.from)} to ${s.status === "active" ? "today" : dayOf(s.to)}`;

export function reviewOf({ g, to }: Pick<Span, "g" | "to">) {
  const d = diary(), on = energyOn();
  const r = review(g, to, { trendOn: trendOn(), budget: x => d.budget(g, x), intake: x => { const i = on.intake(x); return { kcal: i.kcal, logged: i.status === "complete" || i.status === "inferred" }; },
    strengthOn: x => strength().filter(w => w.week <= x).at(-1)?.index,
    sessions: (a, b) => workouts(state.events).filter(w => w.status === "completed" && dateKey(w.at) >= a && dateKey(w.at) <= b).length });
  const line = strengthLine(g.strength, phase(g), daysBetween(g.from, to) / 30.44), kg = startKg(g);
  return { ...r, startKg: kg, index: r.strength.change === undefined ? undefined : 100 + r.strength.change, line, weeks: (daysBetween(g.from, to) + 1) / 7,
    planKg: g.targetKg !== undefined && kg !== undefined ? pathKg(g, kg, to) : undefined, budgets: [d.budget(g, g.from), d.budget(g, to)] as const,
    // How many times its budget moved.
    moves: Array.from({ length: Math.max(0, daysBetween(g.from, to)) }, (_, i) => addDays(g.from, i)).filter(x => d.budget(g, x) !== d.budget(g, addDays(x, 1))).length };
}
export type GoalReview = ReturnType<typeof reviewOf>;

// Each lift's estimated max going into the goal and coming out of it, the most trained first.
export function liftChanges({ g, to }: Pick<Span, "g" | "to">) {
  const sets = new Map<string, number>();
  for (const w of workouts(state.events)) if (w.status === "completed" && dateKey(w.at) >= g.from && dateKey(w.at) <= to) for (const s of w.sets) if (s.kind === "strength" && !s.warmup) { const n = catalog().variant(s.exercise).variant.name; sets.set(n, (sets.get(n) ?? 0) + 1); }
  return [...sets].sort((a, b) => b[1] - a[1]).slice(0, 6).flatMap(([name]) => {
    const all = sessions(state.events, name).filter(s => s.e1rm && dateKey(s.at) <= to), inside = all.filter(s => dateKey(s.at) >= g.from);
    const before = all.filter(s => dateKey(s.at) < g.from && dateKey(s.at) >= addDays(g.from, -56)).at(-1) ?? inside[0], after = inside.at(-1);
    return before && after && before !== after ? [{ name, kg: after.e1rm! - before.e1rm!, pct: (after.e1rm! / before.e1rm! - 1) * 100 }] : [];
  });
}

// ---- Strength goals, shared by New goal and Training. Strength is one number: % a month on the index.
export const LIFT = { min: -4, max: 6 } as const;
export const growBy = (rate: number, days: number) => (1 + rate / 100) ** (days / 30.44);
/** What maintenance strength gain to expect, learned from your finished goals once there are two. */
export function strengthPrior(from: string) {
  return fitStrengthPrior(goalHistory(state.events, energyOn(), weightTrend().filter(w => w.date <= from)).filter(h => h.to && h.actual !== undefined).map(h => {
    const a = strength().find(w => w.week >= h.gp.from), b = strength().filter(w => w.week <= h.to!).at(-1);
    return { pacePct: h.actual! / (h.gp.baseline?.kg ?? 80) * 100, strengthPctPerMonth: a && b ? (b.index / a.index - 1) * 100 * 30.44 / Math.max(7, daysBetween(a.week, b.week)) : 0 };
  }).reverse());
}
/** Your most trained lifts over 8 weeks, with each one's best estimated max. */
export function mainLifts(from: string) {
  const since = parseKey(addDays(from, -56)).getTime(), sets = new Map<string, number>();
  for (const w of workouts(state.events)) if (w.status === "completed" && w.at >= since) for (const s of w.sets) if (s.kind === "strength" && !s.warmup && s.loadKg > 0) sets.set(s.exercise, (sets.get(s.exercise) ?? 0) + 1);
  return [...sets].sort((a, b) => b[1] - a[1]).slice(0, 3).flatMap(([name]) => { const best = Math.max(0, ...sessions(state.events, name).filter(s => s.at >= since).map(s => s.e1rm ?? 0)); return best ? [{ name, best }] : []; });
}

// Everything the timeline draws between two days: the trend, eaten against budget by the week, and strength.
export function goalSeries(from: string, to: string) {
  const n = daysBetween(from, to) + 1, on = energyOn(), t = trendOn(), days = diary().range(from, n);
  const gaps = days.map(d => { const s = on.intake(d.date).status; return d.target && d.meals.length && (s === "complete" || s === "inferred") ? d.total.kcal - d.target.kcal : undefined; });
  return { trend: days.filter((_, i) => i % Math.max(1, Math.floor(n / 180)) === 0 || i === n - 1).map(d => ({ date: d.date, kg: t(d.date) })), weeks: weekly(gaps).map(w => ({ date: addDays(from, w.i), v: w.v })),
    index: strength().filter(w => w.week >= addDays(from, -6) && w.week <= to).map(w => ({ date: w.week < from ? from : w.week, v: w.index })) };
}
export function planLine({ g, to }: Pick<Span, "g" | "to">) {
  const kg = startKg(g); if (g.targetKg === undefined || kg === undefined) return [];
  const out = []; for (let d = g.from; d < to; d = addDays(d, 7)) out.push({ date: d, kg: pathKg(g, kg, d) });
  return [...out, { date: to, kg: pathKg(g, kg, to) }];
}

/** Hold what you weigh from today, eating what you burn: what comes after a goal unless you set another. */
export async function maintainFromToday(weeks = 12) {
  const day = today(), source = goalSource(state.events, day), before = goalSpans().at(-1)?.g, burn = expenditure().liveOn(day)?.kcal ?? energyOn()(day).kcal, kg = trendOn()(day) ?? energyOn()(day).kg, index = strength().at(-1)?.index;
  await saveGoal({ original: source, goal: { id: source.goal?.from === day ? source.goal.id : uid(), kind: "goal", at: Date.now(), from: day, kcal: Math.round(burn), split: { ...(before?.split ?? { p: 30, c: 40, f: 30 }) },
    baseline: { kg, maintenance: Math.round(burn), ...(index ? { strength: index } : {}) }, phase: "maintain", strength: { kind: "hold", bandPct: 3 }, until: addDays(day, weeks * 7) } });
}
/** Stop the goal in force today. One that only started today is simply replaced by what comes next. */
export async function stopGoal() { const g = activeGoal(today()); if (g) await putEvent({ ...g, ended: today() }, g); }

/** One day of a goal's plan: weight, eating, burn and strength, with the weight's likely range. */
export type PlanPoint = { day: number; kg: number; eat: number; burn: number; lift: number; lo: number; hi: number };
