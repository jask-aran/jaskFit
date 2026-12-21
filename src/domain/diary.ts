import { addDays, dateKey } from "./calendar";
import { energyHistory, type EnergyHistory } from "./energy";
import { add, sumOf, zero } from "./entry";
import { budgetFor, goals, gramsFromSplit } from "./goals";
import { DEFAULT_SETTINGS, type Cook, type Discard, type Event, type GoalPeriod,
  type IntakeStatus, type Macros, type Meal, type WeighIn, type Workout } from "./types";

type DayLog = {
  meals: Meal[];
  cooks: Cook[];
  workouts: Workout[];
  discards: Discard[];
  weigh?: WeighIn;
  intakeStatus?: IntakeStatus["status"];
  total: Macros;
};
export type DayView = DayLog & { date: string; goal?: GoalPeriod; target?: Macros };
const empty = (): DayLog => ({ meals: [], cooks: [], workouts: [], discards: [], total: zero() });

// Group once for the whole calendar. Goals stay in their own timeline so an
// open-ended goal doesn't require allocating one record per future date.
// periodBudget gives a goal period's daily budget (domain/periods.ts) when it has one; other goals keep budgetFor.
export function createDiary(events: Event[], settings = DEFAULT_SETTINGS, history?: EnergyHistory,
  periodBudget?: (g: GoalPeriod) => ((date: string) => number) | undefined) {
  const logs = new Map<string, DayLog>();
  const periods = goals(events);
  const budgets = new Map<string, (date: string) => number>();
  for (const e of events) {
    if (e.kind === "goal") continue;
    const date = dateKey(e.at);
    const log = logs.get(date) ?? empty();
    switch (e.kind) {
      case "meal":
        log.meals.push(e);
        log.total = add(log.total, sumOf(e.items));
        break;
      case "workout": log.workouts.push(e); break;
      case "cook": log.cooks.push(e); break;
      case "discard": log.discards.push(e); break;
      // The day's weight is its morning reading; a day or bed reading stands in only without one.
      case "weigh": { const m = (w: WeighIn) => (w.context ?? "wake") === "wake";
        if (!log.weigh || (m(e) && !m(log.weigh)) || (m(e) === m(log.weigh) && e.at >= log.weigh.at)) log.weigh = e; break; }
      case "intakeStatus": log.intakeStatus = e.status; break;
      default: { const exhaustive: never = e; return exhaustive; }
    }
    logs.set(date, log);
  }
  for (const log of logs.values()) log.meals.sort((a, b) => a.at - b.at);
  function budget(g: GoalPeriod, date: string) {
    let plan = budgets.get(g.id);
    if (!plan) {
      plan = periodBudget?.(g);
      if (!plan && g.targetKg === undefined) plan = () => g.kcal;
      if (!plan) { history ??= energyHistory(events, settings); plan = budgetFor(g, settings, history); }
      budgets.set(g.id, plan);
    }
    return plan(date);
  }
  function day(date: string): DayView {
    let goal: GoalPeriod | undefined;
    for (const g of periods) { if (g.from > date) break; goal = g; }
    const log = logs.get(date) ?? empty();
    if (!goal) return { date, ...log };
    const kcal = budget(goal, date);
    return { date, ...log, goal, target: { kcal, ...gramsFromSplit(kcal, goal.split) } };
  }
  const range = (from: string, n: number) => Array.from({ length: n }, (_, i) => day(addDays(from, i)));
  return { day, range, budget };
}

// Replace only this meal's old contribution, even when its edited time
// moves it onto another day. Never alter the stored meal to preview an edit.
export function remainingAfterMeal(day: DayView, draft: { id?: string; items: Meal["items"] }) {
  if (!day.target) return;
  const original = day.meals.find(m => m.id === draft.id);
  const credit = original ? sumOf(original.items).kcal : 0;
  return { kcal: day.target.kcal - day.total.kcal + credit - sumOf(draft.items).kcal };
}

export const dayView = (events: Event[], date: string, settings = DEFAULT_SETTINGS) => createDiary(events, settings).day(date);
export const rangeView = (events: Event[], from: string, days: number, settings = DEFAULT_SETTINGS) =>
  createDiary(events, settings).range(from, days);
