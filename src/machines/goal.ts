import { addDays, dateKey, daysBetween, isDateKey } from "../domain/calendar";
import { formulaTdee } from "../domain/energy";
import { goalOn, kcalForDate, paceFor, PRESETS } from "../domain/goals";
import { uid } from "../domain/id";
import type { Event, GoalPeriod, Profile, WeighIn } from "../domain/types";
import { weighIns } from "../domain/weight";

type Split = GoalPeriod["split"];
const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));

// Keep all three percentages in one transition. Preserve the relative
// proportions of the other two when a plus/minus button changes one.
export function adjustMacro(split: Split, macro: keyof Split, change: number): Split {
  const next = { ...split, [macro]: clamp(split[macro] + change, 5, 80) };
  const [a, b] = (["p", "c", "f"] as const).filter(k => k !== macro);
  const rest = 100 - next[macro], total = split[a] + split[b];
  next[a] = clamp(Math.round(rest * (total ? split[a] / total : 0.5)), 5, rest - 5);
  next[b] = rest - next[a];
  return next;
}
export function moveMacroBoundary(split: Split, index: 0 | 1, position: number): Split {
  const offset = index === 0 ? 0 : split.p;
  const pair = index === 0 ? split.p + split.c : split.c + split.f;
  const min = Math.min(5, pair / 2);
  const left = clamp(Math.round(position) - offset, min, pair - min);
  return index === 0 ? { p: left, c: pair - left, f: split.f } : { p: split.p, c: left, f: pair - left };
}

export type GoalSource = { goal?: GoalPeriod; weight?: WeighIn };
export function goalSource(events: Event[], from: string): GoalSource {
  return { goal: goalOn(events, from), weight: weighIns(events).filter(w => dateKey(w.at) <= from).at(-1) };
}

type Schedule = { kind: "rate"; percent: number } | { kind: "date"; date: string };
export type GoalDraft = {
  mode: "byDate" | "byIntake";
  currentKg?: number;
  targetKg?: number;
  intake?: number;
  schedule: Schedule;
  split: Split;
};

type Estimate = { kg: number; kcal: number; confidence: number };
const positive = (x?: number): x is number => x !== undefined && x >= 1 / Number.MAX_SAFE_INTEGER && x <= Number.MAX_SAFE_INTEGER;

// An open editor owns one effective day, one set of ids and one revision
// of the previous goal and measurement, including a retry after midnight.
export function openGoal(events: Event[], at: number, estimate: Estimate) {
  const from = dateKey(at);
  const original = goalSource(events, from);
  const { goal, weight } = original;
  const existing = weight && dateKey(weight.at) === from ? weight : undefined;
  const goalId = goal?.from === from ? goal.id : uid();
  const weightId = existing?.id ?? uid();
  const initial: GoalDraft = {
    mode: goal && goal.targetKg === undefined ? "byIntake" : "byDate",
    currentKg: weight?.kg,
    targetKg: goal?.targetKg ?? Math.round(((weight?.kg ?? estimate.kg) - 5) * 10) / 10,
    intake: goal?.targetKg === undefined ? goal?.kcal : undefined,
    schedule: goal?.targetDate && goal.targetDate > from
      ? { kind: "date", date: goal.targetDate } : { kind: "rate", percent: 0.75 },
    split: { ...(goal?.split ?? PRESETS.Protein) },
  };

  function build(form: GoalDraft, now: Estimate, profile: Profile) {
    const preview = projectGoal(form, from, now, profile);
    if (!preview.valid) throw new Error("Incomplete goal");
    const kg = form.currentKg;
    const initial = {
      id: goalId, kind: "goal", at, from, kcal: Math.round(preview.kcal), split: { ...form.split },
      baseline: kg === undefined ? undefined : { kg, maintenance: preview.maintenance },
    } satisfies GoalPeriod;
    const goal: GoalPeriod = preview.byDate
      ? { ...initial, targetKg: preview.target, targetDate: preview.date } : initial;
    const reading: WeighIn | undefined = kg !== undefined && kg !== original.weight?.kg
      ? { id: weightId, kind: "weigh", at: existing?.at ?? at, kg, photos: existing?.photos ?? [] }
      : undefined;
    return { goal, reading, original };
  }
  return { from, initial, build };
}

// The last control the user picked owns the schedule. A chosen deadline
// stays exact when either weight changes, even outside the slider range.
export function projectGoal(form: GoalDraft, from: string, estimate: Estimate, profile: Profile) {
  const { currentKg, targetKg, schedule, intake, mode } = form;
  const kg = positive(currentKg) ? currentKg : estimate.kg;
  const maintenance = estimate.confidence > 0 ? estimate.kcal : formulaTdee(profile, kg);
  const target = positive(targetKg) ? targetKg : kg;
  const delta = Math.abs(target - kg);
  const byDate = mode === "byDate" && delta >= 0.2 - 1e-9;
  const desiredDays = schedule.kind === "date"
    ? (isDateKey(schedule.date) ? daysBetween(from, schedule.date) : NaN)
    : (positive(schedule.percent) ? Math.max(7, Math.round(delta * 700 / kg / schedule.percent)) : NaN);
  const scheduled = Number.isSafeInteger(desiredDays) && desiredDays >= 7 && isDateKey(addDays(from, desiredDays));
  const days = scheduled ? desiredDays : 7;
  const date = addDays(from, days);
  const rate = delta * 700 / kg / days;
  const kcal = mode === "byIntake" ? (positive(intake) ? intake : maintenance)
    : byDate ? kcalForDate(maintenance, kg, target, days) : maintenance;
  const valid = positive(maintenance) && positive(Math.round(kcal)) && Number.isFinite(rate) &&
    (mode === "byIntake" ? positive(intake) && (currentKg === undefined || positive(currentKg))
      : positive(currentKg) && positive(targetKg) && (!byDate || scheduled));
  return { valid, byDate, kg, target, date, rate, kcal, maintenance, pace: paceFor(maintenance, kcal), weeks: byDate ? days / 7 : 12 };
}
