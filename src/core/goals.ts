import { AIMS } from "../domain/periods";
import type { Sheet } from "../machines/app";
import { STATUS as GOAL_STATUS, goalName as goalNamed, goalSeries, goalSpans, liftChanges, planLine, reviewOf } from "../app/goals";
import { back } from "../app/nav";
import { goalsModel } from "../app/models/goals";
import { endGoalModel, goalReviewPageModel, pastGoalsModel } from "../app/models/goalPages";
import { act, bool, int, maybe, num, obj, one, orUndefined, str, type Contract } from "./contract";

export const goals = () => {
  const m = goalsModel(), aims = Object.keys(AIMS) as (keyof typeof AIMS)[];
  return {
    show: () => { const p = m.preview(); return { busy: m.busy(), ready: m.started(), valid: p.valid, burn: m.burn(), burnFrom: m.burnFrom().t, weightKg: m.form.currentKg ?? null, weightFrom: m.weightFrom().t, needsWeight: m.noWeight(), targetKg: m.form.targetKg ?? null, targetRange: m.kgRange, byDate: p.byDate, endsOn: m.end(), startsOn: m.startsOn(), holding: m.hold(),
      pacePct: m.pace(), kgPerWeek: m.kgWeek(), zone: m.zone().name, aim: m.aimOn(), aims: aims.map(a => ({ aim: a, name: AIMS[a].label })), budget: m.budget(), gap: m.gap(), tooLow: m.low(), leastKcal: m.minKcal(), split: { ...m.form.split }, splitName: m.presetName(), grams: m.g(), strength: { rate: m.liftRate(), chosen: m.lift() !== undefined, is: m.liftWord(), warning: m.liftWarning() ?? null, likely: { lo: m.likely().lo, mid: m.likely().mid, hi: m.likely().hi } },
      lifts: m.lifts().map(l => ({ ...l, growsTo: l.best * m.growth() })), plan: m.points(), eaten: m.ate(), running: m.current() ? goalNamed(m.current()!) : null, canQueue: !!m.currentEnd(), queued: m.queued() }; },
    acts: { weight: act({ kg: maybe(num) }, ({ kg }) => m.setForm("currentKg", orUndefined(kg))), target: act({ kg: maybe(num) }, ({ kg }) => m.setForm("targetKg", orUndefined(kg))), date: act({ on: str }, ({ on }) => m.setForm("schedule", { kind: "date", date: on })), hold: act({ what: one("weight", "date") }, ({ what }) => m.holdOn(what)), pace: act({ pct: num }, ({ pct }) => m.setPace(pct)), gap: act({ kcal: num }, ({ kcal }) => m.setPace(m.pctFor(kcal))),
      aim: act({ is: one(...aims) }, ({ is }) => m.pickAim(is)), split: act({ to: obj({ p: num, c: num, f: num }) }, ({ to }) => m.setForm("split", to)), macro: act({ macro: one("p", "c", "f"), by: num }, ({ macro, by }) => m.bump(macro, by)), strength: act({ rate: maybe(num) }, ({ rate }) => m.setLift(orUndefined(rate))), queue: act({ on: bool }, ({ on }) => m.setQueued(on)), start: act(() => m.start()) },
  };
};
type Span = ReturnType<typeof goalSpans>[number];
const spanOf = (s: Span) => { const r = reviewOf(s); return { id: s.g.id, name: goalNamed(s.g), phase: s.g.phase ?? null, from: s.g.from, to: s.to, status: s.status, statusName: GOAL_STATUS[s.status], startKg: r.startKg ?? null, endKg: r.outcome.endKg ?? null }; };
export const pastGoals = () => { const m = pastGoalsModel(); return { show: () => ({ from: m.from(), goals: goalSpans().map(spanOf) }), acts: { open: act({ goal: str }, ({ goal }) => { const s = goalSpans().find(x => x.g.id === goal); if (s) m.pick(s); }) } }; };
export const goalReview = (s: Extract<Sheet, { name: "goalReview" }>) => { const m = goalReviewPageModel(s);
  return { show: () => { const q = m.s(); if (!q) return null; const r = reviewOf(q); return { ...spanOf(q), at: m.at(), of: goalSpans().length, weeks: r.weeks, planKg: r.planKg ?? null, eating: r.eating, budgets: r.budgets, budgetMoves: r.moves, sessions: { perWeek: r.training.perWeek, target: r.training.target ?? null }, strength: { index: r.index ?? null, target: r.line ?? null }, lifts: liftChanges(q), plan: planLine(q), lines: goalSeries(q.g.from, q.to) }; },
    acts: { step: act({ by: int }, ({ by }) => { if (goalSpans()[m.at() + by]) m.step(by); }) } }; };
export const endGoal = () => { const m = endGoalModel();
  return { show: () => m.s ? { ...spanOf(m.s), after: m.after(), busy: m.busy() } : null, acts: { after: act({ what: one("maintain", "new") }, ({ what }) => m.setAfter(what)), end: act(() => m.end()), leave: act(() => back()) } }; };
