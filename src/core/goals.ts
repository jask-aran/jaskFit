import { createMemo } from "solid-js";
import { AIMS, strengthLine, type Span } from "../domain/periods";
import { PRESETS, addDays, daysBetween } from "../domain/calc";
import type { Sheet } from "../machines/app";
import { strength, weightTrend } from "../app/log";
import { today } from "../app/nav";
import { saveSettings } from "../app/settings";
import { LIFT, goalName, goalSeries, goalSpans, liftChanges, phase, planLine, reviewOf } from "../app/goals";
import { ZONES, goalsModel } from "../app/models/goals";
import { endGoalModel, goalOverModel, goalReviewPageModel, pastGoalsModel, type Next } from "../app/models/goalPages";
import { ACTIVITY, act, bool, int, maybe, named, num, obj, one, orUndefined, str } from "./contract";

const MOST_PACE = 3;   // % of body weight a week, however it's typed
const held = (pct: number) => Math.max(-MOST_PACE, Math.min(MOST_PACE, pct));
export const goals = () => {
  const m = goalsModel(), aims = Object.keys(AIMS) as (keyof typeof AIMS)[];
  // Queued behind the goal that's running, everything it says happens that much later.
  const shown = (date: string) => addDays(date, m.later()), meant = (date: string) => addDays(date, -m.later());
  // What came before it, as far back as the plan is drawn against: a quarter of its length.
  const before = createMemo(() => { const to = m.startsOn(), from = addDays(to, -Math.round(Math.max(7, m.points().at(-1)!.day) * 0.25)), since = <T extends { date: string }>(l: T[]) => l.filter(q => q.date >= from && q.date <= to);
    return { weight: since(weightTrend()).map(w => ({ date: w.date, v: w.trend })), eaten: since(m.ate()), strength: since(strength().map(w => ({ date: w.week, v: w.index }))) }; });
  return {
    show: () => { const p = m.preview(), e = m.est(), b = m.burnFrom(), w = m.weightFrom(), next = m.currentEnd(); return { busy: m.busy(), ready: m.started(), valid: p.valid, burn: m.burn(), burnGive: e ? e.hi - e.kcal : null, burnFrom: { says: b.t, old: !!b.warn, profile: !!b.part }, activity: m.settings().activity, sex: m.settings().sex, bodyFat: { about: m.fatNow().pct, pct: m.settings().bodyFatSource === "guide" ? m.settings().bodyFat ?? null : null, waistCm: m.settings().waistCm ?? null, measured: !!m.settings().bodyFatReadings?.length }, weightKg: m.form.currentKg ?? null, weightFrom: { says: w.t, old: !!w.warn }, needsWeight: m.noWeight(),
      nowKg: p.kg, targetKg: m.form.targetKg ?? null, targetRange: m.kgRange, byDate: p.byDate, endsOn: shown(m.end()), soonest: shown(addDays(m.from, 7)), startsOn: m.startsOn(), holding: m.hold(),
      pacePct: m.pace(), kgPerWeek: m.kgWeek(), kcalPerPct: { losing: m.kcalPerPct(-1), gaining: m.kcalPerPct(1) }, zone: m.zone().name, way: m.zone().way, zones: ZONES.map(z => ({ name: z.name, way: z.way, to: Number.isFinite(z.to) ? z.to : null, usual: !!z.usual })), aim: m.aimOn(), aims: aims.map(a => ({ aim: a, name: AIMS[a].label })),
      budget: m.budget(), gap: m.gap(), tooLow: m.low(), leastKcal: m.minKcal(), split: { ...m.form.split }, splitName: m.presetName(), splits: Object.entries(PRESETS).map(([name, split]) => ({ name, split })), grams: m.g(),
      strength: { rate: m.liftRate(), rates: LIFT, chosen: m.lift() !== undefined, is: m.liftWord(), byEndPct: (m.growth() - 1) * 100, warning: m.liftWarning() ?? null, likely: { lo: m.likely().lo, mid: m.likely().mid, hi: m.likely().hi }, index: strength().at(-1)?.index ?? null, lifts: m.lifts().map(l => ({ ...named(l.name), best: l.best, growsTo: l.best * m.growth() })) },
      plan: m.points(), before: before(), running: m.current() ? goalName(m.current()!) : null, nextFrom: next ? addDays(next, 1) : null, queued: m.queued(), hasPast: m.history().length > 0 }; },
    acts: { weight: act({ kg: maybe(num) }, ({ kg }) => m.setForm("currentKg", orUndefined(kg))), target: act({ kg: maybe(num) }, ({ kg }) => m.setForm("targetKg", orUndefined(kg))), date: act({ on: str }, ({ on }) => m.setForm("schedule", { kind: "date", date: meant(on) })), hold: act({ what: one("weight", "date") }, ({ what }) => m.holdOn(what)),
      pace: act({ pct: num }, ({ pct }) => m.setPace(held(pct))), gap: act({ kcal: num }, ({ kcal }) => m.setPace(held(m.pctFor(kcal)))),
      // Along the bar, many times a second. until: the date the whole drag keeps; without it, it keeps the target.
      slide: act({ pct: num, until: maybe(str) }, ({ pct, until }) => m.slide(held(pct), until ? meant(until) : undefined)),
      aim: act({ is: one(...aims) }, ({ is }) => m.pickAim(is)), split: act({ to: obj({ p: num, c: num, f: num }) }, ({ to }) => m.setForm("split", to)), macro: act({ macro: one("p", "c", "f"), by: num }, ({ macro, by }) => m.bump(macro, by)), strength: act({ rate: maybe(num) }, ({ rate }) => m.setLift(rate == null ? undefined : Math.max(LIFT.min, Math.min(LIFT.max, rate)))),
      // Held on the screen, and saved only with the goal. A waist stands in for a description, and the other way round.
      activity: act({ is: ACTIVITY }, ({ is }) => m.setYou({ activity: is })), bodyFat: act({ pct: num }, ({ pct }) => m.setYou({ bodyFat: pct, bodyFatSource: "guide" })),
      waist: act({ cm: maybe(num) }, ({ cm }) => m.setYou(cm ? { waistCm: cm, bodyFat: undefined, bodyFatSource: undefined } : { waistCm: undefined })),
      queue: act({ on: bool }, ({ on }) => m.setQueued(on)), unit: act({ is: one("kcal", "kJ") }, ({ is }) => saveSettings({ unit: is })), start: act(() => m.start()) },
  };
};

const spanOf = ({ g, to, status }: Span) => ({ started: g.baseline ? { kg: g.baseline.kg, activity: g.baseline.activity ?? null, bodyFat: g.baseline.bodyFat ?? null } : null, id: g.id, name: goalName(g), phase: phase(g), from: g.from, to, status, targetKg: g.targetKg ?? null, targetDate: g.targetDate ?? null, until: g.until ?? null });
/** A goal and how it went. */
export const goalReviewed = (s: Span) => { const r = reviewOf(s); return { ...spanOf(s), weeks: r.weeks, startKg: r.startKg ?? null, endKg: r.outcome.endKg ?? null, planKg: r.planKg ?? null, eating: r.eating, budgets: r.budgets, budgetMoves: r.moves, sessions: { perWeek: r.training.perWeek, target: r.training.target ?? null }, strength: { index: r.index ?? null, target: r.line ?? null } }; };
/** Once a goal is over, until you've said what's next: how it went, and the choice. It's on the day, which is always free. */
export const goalOver = () => { const over = goalOverModel();
  return { show: () => over.s() && over.r() && !over.off() ? { ...goalReviewed(over.s()!), title: over.title(), daysEarly: over.early(), easing: over.burn() ? over.easing() : null, next: over.next(), busy: over.busy() } : null,
    acts: { next: act({ is: one<Next>("new", "maintain", "later") }, ({ is }) => over.setNext(is)), goOn: act(() => over.go()) } }; };
export type GoalReviewed = ReturnType<typeof goalReviewed>;
/** Goals drawn over time: each one's days and plan, and what the days between really were. */
const timeline = (goals: Span[], from: string, to: string) => { const last = goals.at(-1);
  return { from, to, goals: goals.map(s => ({ ...spanOf(s), plan: planLine(s) })), lines: goalSeries(from, to),
    // The newest goal's strength target, in the index's own terms (100 is that goal's start).
    target: last?.status === "active" ? (l => l ? { from: last.g.from, lo: l.lo, hi: l.hi } : null)(strengthLine(last.g.strength, phase(last.g), daysBetween(last.g.from, to) / 30.44)) : null }; };
export type GoalsOverTime = ReturnType<typeof timeline>;

export const pastGoals = () => { const m = pastGoalsModel();
  return { show: () => ({ goals: goalSpans().map(goalReviewed), overTime: timeline(goalSpans(), m.from(), today()) }), acts: { open: act({ goal: str }, ({ goal }) => { const s = goalSpans().find(x => x.g.id === goal); if (s) m.pick(s); }) } }; };
export const goalReview = (s: Extract<Sheet, { name: "goalReview" }>) => { const m = goalReviewPageModel(s);
  return { show: () => { const q = m.s(); return q ? { ...goalReviewed(q), at: m.at(), of: goalSpans().length, lifts: liftChanges(q).map(l => ({ ...named(l.name), kg: l.kg, pct: l.pct })), overTime: timeline([q], q.g.from, q.to) } : null; },
    acts: { step: act({ by: int }, ({ by }) => { if (goalSpans()[m.at() + by]) m.step(by); }) } }; };
export const endGoal = () => { const m = endGoalModel();
  return { show: () => m.s ? { ...goalReviewed(m.s), after: m.after(), busy: m.busy() } : null, acts: { after: act({ what: one("maintain", "new") }, ({ what }) => m.setAfter(what)), end: act(() => m.end()) } }; };
