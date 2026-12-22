import { addDays, dateKey, daysBetween, isDateKey } from "../domain/calendar";
import { formulaTdee } from "../domain/energy";
import { goalOn, kcalForDate, paceFor, PRESETS } from "../domain/goals";
import { uid } from "../domain/id";
import type { Event, GoalPeriod, Profile, WeighIn } from "../domain/types";
import { lastWeighIn } from "../domain/weight";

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
  return { goal: goalOn(events, from), weight: lastWeighIn(events, from) };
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

// A reading older than this is asked for again rather than assumed.
export const STALE_DAYS = 14;
type Estimate = { kg: number; kcal: number; confidence: number };
const positive = (x?: number): x is number => x !== undefined && x >= 1 / Number.MAX_SAFE_INTEGER && x <= Number.MAX_SAFE_INTEGER;

// An open editor owns one effective day, one set of ids and one revision
// of the previous goal and measurement, including a retry after midnight.
export function openGoal(events: Event[], at: number, estimate: Estimate) {
  const from = dateKey(at);
  const original = goalSource(events, from);
  const { goal, weight } = original;
  const existing = weight && dateKey(weight.at) === from ? weight : undefined;
  const stale = !!weight && daysBetween(dateKey(weight.at), from) > STALE_DAYS;
  const goalId = goal?.from === from ? goal.id : uid();
  const weightId = existing?.id ?? uid();
  // A maintenance period saved with an end date opens as what it was: hold this weight until then.
  const holding = !!goal && goal.phase === "maintain" && !!goal.until && goal.until > from;
  const initial: GoalDraft = {
    mode: goal && goal.targetKg === undefined && !holding ? "byIntake" : "byDate",
    currentKg: stale ? undefined : weight?.kg,
    targetKg: holding ? weight?.kg ?? estimate.kg : goal?.targetKg ?? Math.round(((weight?.kg ?? estimate.kg) - 5) * 10) / 10,
    intake: goal?.targetKg === undefined ? goal?.kcal : undefined,
    schedule: holding ? { kind: "date", date: goal.until! } : goal?.targetDate && goal.targetDate > from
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
    const reading: WeighIn | undefined = kg !== undefined && (stale || kg !== original.weight?.kg)
      ? { id: weightId, kind: "weigh", at: existing?.at ?? at, kg, photos: existing?.photos ?? [] }
      : undefined;
    return { goal, reading, original };
  }
  return { from, initial, build, source: original };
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

// ---- One signed pace, in % of body weight a week, for losing, holding and gaining alike. Weight, date and pace are
// tied together: moving the pace holds the target weight (the date follows) or holds the date (the weight follows).
export const HOLD_PCT = 0.1;   // closer to zero than this is maintenance
export const HOLD_DAYS = 84;
type Preview = ReturnType<typeof projectGoal>;
export function signedPace(form: GoalDraft, now: Preview) {
  if (form.mode === "byIntake") return now.pace / now.kg * 100;
  if (!now.byDate) return 0;
  // A pace you set reads back as you set it; the whole-day date it lands on would shift it a hair.
  return Math.sign(now.target - now.kg) * (form.schedule.kind === "rate" && now.weeks > 1 ? form.schedule.percent : now.rate);
}
// The day the goal runs to: its target date, or how long to maintain.
export function endOn(form: GoalDraft, now: Preview, from: string) {
  if (form.mode === "byDate" && now.byDate) return now.date;
  return form.mode === "byDate" && form.schedule.kind === "date" && isDateKey(form.schedule.date) && form.schedule.date > from ? form.schedule.date : addDays(from, HOLD_DAYS);
}
// Holding the weight, the pace stops at the slowest one that still heads for it. Holding the date (or with no target
// yet, from maintenance) the weight moves, across zero if you like. `date` pins that day through one drag.
export function withPace(form: GoalDraft, now: Preview, pct: number, from: string, hold: "weight" | "date", date = endOn(form, now, from)): Partial<GoalDraft> {
  if (hold === "weight" && now.byDate) {
    const side = Math.sign(now.target - now.kg);
    return { schedule: { kind: "rate", percent: Math.max(HOLD_PCT, side * pct) } };
  }
  const schedule = { kind: "date", date } as const, kg = Math.round(now.kg * 10) / 10;
  if (Math.abs(pct) < HOLD_PCT) return { targetKg: kg, schedule };
  const move = Math.max(0.3, now.kg * Math.abs(pct) / 100 * daysBetween(from, date) / 7);
  return { targetKg: Math.round((now.kg + Math.sign(pct) * move) * 10) / 10, schedule };
}
// Goals are set by weight now. One saved as a fixed intake opens as the weight that intake leads to.
export function asWeightGoal(form: GoalDraft, now: Preview, from: string, until?: string): GoalDraft {
  if (form.mode !== "byIntake" || !now.valid) return { ...form, mode: "byDate" };
  const next: GoalDraft = { ...form, mode: "byDate", targetKg: now.kg, schedule: { kind: "date", date: until && until > from ? until : addDays(from, HOLD_DAYS) } };
  return { ...next, ...withPace(next, { ...now, byDate: false }, now.pace / now.kg * 100, from, "date") };
}
