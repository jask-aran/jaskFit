import { createMemo, createSignal } from "solid-js";
import { begin } from "../app/start";
import { goalOverModel, type Next } from "../app/models/goalPages";
import { open } from "../app/nav";
import { ahead, current, from, goalPath, habits, periods, projection, range, rows, setRange, stage, standing, type Range } from "../app/trends";
import { energyCardModel, habitsCardModel, heroModel, homeModel, startingModel, trainingCardModel, weightCardModel, type View } from "../app/models/trendsHome";
import { energyViewModel, habitsViewModel, macrosViewModel, trainingViewModel, weightViewModel } from "../app/models/trendsViews";
import { act, gaps, macros, one, type Act, type Contract } from "./contract";

const HABIT = one("food", "weight", "training");
const day = (d: ReturnType<typeof rows>[number]) => ({ date: d.date, kg: d.kg ?? null, trend: d.trend ?? null, eaten: d.eaten ?? null, logged: d.logged, budget: d.budget ?? null, burn: d.burn ?? null, burnLo: d.lo ?? null, burnHi: d.hi ?? null, trained: d.trained });
const plan = () => ({ now: current() ? { phase: current()!.phase, startKg: current()!.startKg ?? null } : null, periods: periods().map(p => ({ id: p.g.id, start: p.start, stop: p.stop, phase: p.phase })), path: goalPath() ?? null, projection: projection() ?? null, until: ahead() ?? null, standing: standing() ?? null });

const home = () => {
  const hero = heroModel(), m = homeModel(), weight = weightCardModel(), training = trainingCardModel(), start = startingModel(), over = goalOverModel(), energy = energyCardModel({ go: () => {}, get avg() { return m.avg(); } }), habit = habitsCardModel();
  return {
    show: () => ({ stage: stage(), starting: start.lines().map(([what, have, need, unit]) => ({ what, have, need, unit })), days: rows().map(day), ...plan(), eatenAverage: gaps(hero.avg7()), strength: hero.sWeeks().map(w => ({ week: w.week, index: w.index })), strengthPlan: hero.lift(), aims: { weight: hero.regime(), strength: hero.liftAim(), strengthIs: hero.liftNote() },
      burn: m.burnNow(), budget: m.budget() ?? null, gap: m.gap() ?? null, eatenToday: m.fedToday(), offBurn: m.off() ?? null, averages: m.avg() ?? null, changeKg: { week: m.d7() ?? null, month: weight.month() ?? null, year: m.d365() ?? null }, toGoal: weight.bar() ?? null, energyGoal: energy.goal() ?? null,
      training: { index: training.now()?.index ?? null, is: training.state4() ?? null, since: training.since().map(([what, pct]) => ({ what, pct })), records: training.prs(), sessionsPerWeek: training.sessions() }, habit: { of: habit.h(), days: habits(), count: habit.n(), run: habit.run() },
      goalOver: over.s() && over.r() ? { id: over.s()!.g.id, title: over.title(), status: over.s()!.status, putOff: over.off(), daysSince: over.since(), daysEarly: over.early(), easing: over.burn() ? over.easing() : null, next: over.next(), busy: over.busy() } : null }),
    acts: { habit: act({ of: HABIT }, ({ of }) => habit.setH(of)), begin: act({ what: one("weight", "food", "training") }, ({ what }) => { if (what === "weight") open({ name: "weigh" }); else if (what === "food") open({ name: "meal", at: Date.now() }); else begin(); }), next: act({ is: one<Next>("new", "maintain", "later") }, ({ is }) => over.setNext(is)), goOn: act(() => over.go()) },
  };
};
const PARTS = {
  home,
  weight: () => { const m = weightViewModel(); return { show: () => ({ days: rows().map(day), ...plan(), spans: m.spans().map(s => ({ name: s.l, change: s.d ?? null })), monthChange: m.month() ?? null, planPerWeek: m.planWeek() ?? null, atGoalDate: m.atEnd() ?? null, budgetChanges: m.changes().map(c => ({ date: c.date, kcal: c.kcal, before: m.before(c.date) ?? null })) }), acts: {} }; },
  energy: () => { const m = energyViewModel(); return { show: () => ({ days: rows().map(day), burn: m.ex().map(d => ({ date: d.date, kcal: d.kcal, lo: d.lo, hi: d.hi })), why: m.why() ?? null, againstBudget: m.cmp() ?? null, gapAverage: gaps(m.avgGap()), mean: m.mean() ?? null, logAgainstScale: m.scale() }), acts: {} }; },
  macros: () => { const m = macrosViewModel(); return { show: () => ({ days: rows().map(d => ({ date: d.date, logged: d.logged, total: macros(d.total), target: d.target ? macros(d.target) : null })), averages: m.avg() ?? null, onTarget: m.onTarget() ?? null }), acts: {} }; },
  training: () => { const m = trainingViewModel(); return { show: () => ({ strength: m.weeks().map(w => ({ week: w.week, index: w.index, records: m.prWeeks().has(w.week) })), work: { headline: m.work().headline ?? null, by: m.work().by }, change: m.change() ?? null, lifts: m.lifts().map(l => ({ exercise: l.name, best: l.top, points: l.pts, records: l.prs })), patterns: m.groups().map(g => ({ name: g.l, now: g.now ?? null, points: g.pts })), parts: m.regions().map(r => ({ name: r.l, setsPerWeek: r.n })), sessionsPerWeek: m.sessions() }), acts: {} }; },
  habits: () => { const m = habitsViewModel(); return { show: () => ({ of: m.h(), days: habits(), facts: m.facts().map(([what, is]) => ({ what, is })) }), acts: { habit: act({ of: HABIT }, ({ of }) => m.setH(of)) } }; },
} satisfies Record<View, () => Contract>;
export const TREND_PARTS = Object.keys(PARTS) as View[];
export const trends = () => {
  const [at, go] = createSignal<View>("home"), part = createMemo(() => PARTS[at()]());
  // Every part's acts are named here, so the schema has them; one that isn't part of what's showing does nothing.
  const pass = (name: string, a: Act) => ({ ...a, run: (args: never) => (part().acts as Contract["acts"])[name]?.run(args) });
  return { show: () => ({ part: at(), range: range(), from: from(), ...part().show() }),
    acts: { go: act({ to: one<View>(...TREND_PARTS) }, ({ to }) => go(to)), range: act({ to: one<Range>("1M", "3M", "6M", "1Y") }, ({ to }) => setRange(to)), ...Object.fromEntries(Object.entries({ habit: act({ of: HABIT }, () => {}), begin: act({ what: one("weight", "food", "training") }, () => {}), next: act({ is: one<Next>("new", "maintain", "later") }, () => {}), goOn: act(() => {}) }).map(([k, a]) => [k, pass(k, a)])) } };
};
