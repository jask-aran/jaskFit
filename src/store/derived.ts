import { createMemo } from "solid-js";
import { createDiary, createEnergyEstimator, dateKey, trend, weighIns, addDays, goals, daysBetween } from "../domain/calc";
import { sameProfiles, profileOn } from "../domain/profile";
import { dailyInputs, dayOf, expenditureModel, type ExpenditureDay } from "../domain/expenditure";
import { strengthIndex, type StrengthWeek } from "../domain/strength";
import { withExtras } from "../domain/catalog";
import { published } from "./published";
import { dailyBudgets, easeToBurn, endOf, isOver } from "../domain/periods";
import { budgetFor } from "../domain/goals";
import type { GoalPeriod, Settings } from "../domain/types";
import { state } from "./session";

// Unit and onboarding changes don't affect the model. Share one pass over
// the weight trend and one set of fits across all dates and charts.
const profiles = createMemo(() => state.settings, undefined, { equals: sameProfiles });
const estimate = createEnergyEstimator();
const now = () => dateKey(Date.now());
export const weightTrend = createMemo(() => trend(weighIns(state.events)));
export const energyOn = createMemo(() => estimate(state.events, profiles(), weightTrend()));

// The trend weight on or before a day.
export const trendOn = createMemo(() => {
  const ws = weightTrend();
  return (date: string) => { let lo = 0, hi = ws.length - 1; if (!ws.length || ws[0].date > date) return undefined;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (ws[mid].date <= date) lo = mid; else hi = mid - 1; } return ws[lo].trend; };
});

// The exercise catalog: the library, the published additions, then your own exercises.
export const catalog = createMemo(() => withExtras(published(), state.exercises));

// Strength index across the whole log, rebased on the current goal's start.
export const strength = createMemo((): StrengthWeek[] => {
  const g = goals(state.events).filter(x => x.from <= now()).at(-1);
  return strengthIndex(state.events, trendOn(), g?.from, catalog());
});
// How well lean mass is kept (k in the expenditure model): on a cut, strength holding says lean is kept (0.4),
// falling strength says it isn't (1.0); with no strength data the model decides from the energy balance.
const leanShare = createMemo(() => {
  const weeks = strength(), all = goals(state.events);
  return (date: string) => {
    const g = all.filter(x => x.from <= date).at(-1);
    if (!g || g.phase !== "lose") return g?.phase === "gain" ? 1 : undefined;
    const recent = weeks.filter(w => w.week <= date && daysBetween(w.week, date) <= 56);
    if (recent.length < 3) return 0.55;
    const pctPerMonth = (recent.at(-1)!.index / recent[0].index - 1) * 100 * 30.44 / Math.max(7, daysBetween(recent[0].week, recent.at(-1)!.week));
    return Math.min(1, Math.max(0.4, 0.4 + (0 - pctPerMonth) / 2 * 0.6));
  };
});
// The expenditure model, filtered (what was known each day, for budgets) and smoothed (for charts).
export const expenditure = createMemo(() => {
  const inputs = dailyInputs(state.events, now(), energyOn().intake, state.settings.wakeTime);
  const k = leanShare(), opts = { k: (d: string) => k(d) };
  const live = expenditureModel(inputs, state.settings, { ...opts, smooth: false });
  const smooth = expenditureModel(inputs, state.settings, opts);
  return { live, smooth, liveOn: (d: string) => dayOf(live, d), on: (d: string) => dayOf(smooth, d) };
});
/** What you burn in a day, the one figure every screen gives: the model's once it has a weigh-in to go on, your profile's before. */
export const burnOn = createMemo(() => { const x = expenditure(), e = energyOn(); return (d: string) => x.on(d)?.kcal ?? e(d).kcal; });
export type { ExpenditureDay };

// The estimate as it would read under other settings, for trying one before it's saved.
export const estimateWith = (settings: Settings) => {
  const energy = createEnergyEstimator()(state.events, settings, weightTrend()), k = leanShare();
  const days = expenditureModel(dailyInputs(state.events, now(), energy.intake, settings.wakeTime), settings, { k: (d: string) => k(d) });
  return { energyOn: energy, on: (d: string) => dayOf(days, d) };
};

// When a goal ends, and the goal in force today: none once it's over, until the next one starts.
export const goalEnd = (g: GoalPeriod) => endOf(g, weightTrend(), g.baseline?.kg ?? trendOn()(g.from));
export const activeGoal = (today = now()) => {
  const g = goals(state.events).filter(x => x.from <= today).at(-1);
  return g && !isOver(goalEnd(g), today) ? g : undefined;
};
// A goal period's daily budget, and after it ends, the ease toward your burn.
function periodBudget(g: GoalPeriod) {
  if (g.pacePct === undefined && g.until === undefined && g.ended === undefined) return undefined;
  const x = expenditure(), t = trendOn(), through = addDays(now(), 1);
  const end = goalEnd(g);
  const last = end && end.date < through ? end.date : through;
  // Goals saved before paces keep the budgets they had while they ran (weekly reviews, or the fixed intake).
  const before = g.pacePct === undefined ? budgetFor(g, profiles(), energyOn()) : undefined;
  const days = before ? [] : dailyBudgets(g, x.liveOn, t, d => profileOn(state.settings, d), last);
  const byDate = new Map(days.map(d => [d.date, d.kcal]));
  return (date: string) => {
    if (end && date > end.date) {
      const lastKcal = before?.(end.date) ?? byDate.get(end.date) ?? g.kcal, burn = x.liveOn(date)?.kcal ?? lastKcal;
      return Math.round(easeToBurn(lastKcal, burn, daysBetween(end.date, date)));
    }
    return before?.(date) ?? byDate.get(date) ?? days.at(-1)?.kcal ?? g.kcal;
  };
}
export const budgetDays = createMemo(() => {
  const g = activeGoal();
  if (!g || g.pacePct === undefined) return [];
  const x = expenditure();
  return dailyBudgets(g, x.liveOn, trendOn(), d => profileOn(state.settings, d), now());
});
export const diary = createMemo(() => createDiary(state.events, profiles(), energyOn(), periodBudget));
