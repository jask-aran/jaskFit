import { addDays, daysBetween } from "./calendar";
import { KCAL_PER_KG, type EnergyHistory } from "./energy";
import { profileOn } from "./profile";
import type { Event, GoalPeriod, Profile, Settings } from "./types";

export const goals = (events: Event[]) => events
  .filter((e): e is GoalPeriod => e.kind === "goal")
  .sort((a, b) => a.from.localeCompare(b.from) || a.at - b.at);
export const goalOn = (events: Event[], date: string) => goals(events).filter(g => g.from <= date).at(-1);
export const goalTo = (events: Event[], g: GoalPeriod) => goals(events).find(x => x.from > g.from)?.from;
export const kcalForDate = (tdee: number, kg: number, targetKg: number, days: number) =>
  Math.round(tdee + (targetKg - kg) * KCAL_PER_KG / Math.max(days, 1));
export const paceFor = (tdee: number, kcal: number) => (kcal - tdee) * 7 / KCAL_PER_KG;
export const gramsFromSplit = (kcal: number, s: GoalPeriod["split"]) => ({
  p: Math.round(kcal * s.p / 400), c: Math.round(kcal * s.c / 400), f: Math.round(kcal * s.f / 900),
});
export const PRESETS = {
  Balanced: { p: 30, c: 40, f: 30 },
  "Protein": { p: 35, c: 35, f: 30 },
  "Low carb": { p: 35, c: 20, f: 45 },
} as const;
export const minimumBudget = (s: Profile) => s.sex === "f" ? 1200 : 1500;
export const MAX_WEEKLY_CHANGE = 150;

// Reproducible weekly decisions. Never rewrite the initial goal, or use
// evidence dated after the review. With less than a full week remaining,
// hold the last budget instead of chasing the deadline with a larger cut.
export function budgetFor(g: GoalPeriod, settings: Settings, on: EnergyHistory) {
  if (g.targetKg === undefined) return () => g.kcal;
  const { from, targetKg, targetDate } = g;
  const lastReview = Math.max(0, Math.floor(daysBetween(from, targetDate) / 7) - 1);
  const budgets = [g.kcal];
  return (date: string) => {
    const week = Math.max(0, Math.min(lastReview, Math.floor(daysBetween(from, date) / 7)));
    while (budgets.length <= week) {
      const review = addDays(from, 7 * budgets.length);
      const x = on(review);
      const last = budgets[budgets.length - 1];
      if (x.evidenceAge === undefined || x.evidenceAge >= 7 || x.matchedDays < 7 || x.confidence < 0.2) {
        budgets.push(last);
        continue;
      }
      const start = g.baseline?.kg ?? on(from).kg;
      const reached = (targetKg - start) * (targetKg - x.kg) <= 0;
      const desired = reached ? x.kcal : kcalForDate(x.kcal, x.kg, targetKg, daysBetween(review, targetDate));
      // Apply the existing New goal warning thresholds to automatic cuts.
      const floor = Math.max(minimumBudget(profileOn(settings, review)), Math.ceil(x.kcal - x.kg * 0.01 * KCAL_PER_KG / 7));
      const next = Math.max(floor, desired);
      budgets.push(Math.min(last + MAX_WEEKLY_CHANGE, Math.max(last - MAX_WEEKLY_CHANGE, next)));
    }
    return budgets[week];
  };
}

export function goalHistory(events: Event[], on: EnergyHistory, weights: { date: string; trend: number }[]) {
  const periods = goals(events);
  return periods.map((gp, i) => {
    const to = periods[i + 1]?.from;
    const inPeriod = weights.filter(w => w.date >= gp.from && (!to || w.date < to));
    const first = inPeriod[0], last = inPeriod.at(-1);
    const actual = first && last && first.date !== last.date
      ? (last.trend - first.trend) * 7 / daysBetween(first.date, last.date) : undefined;
    const original = gp.baseline ?? { kg: on(gp.from).kg, maintenance: on(gp.from).kcal };
    const target = gp.targetKg === undefined ? paceFor(original.maintenance, gp.kcal)
      : (gp.targetKg - original.kg) * 7 / Math.max(1, daysBetween(gp.from, gp.targetDate));
    return { gp, to, actual, target };
  }).reverse();
}
