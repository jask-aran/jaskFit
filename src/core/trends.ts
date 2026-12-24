import { createMemo, createSignal } from "solid-js";
import { goalOverModel, type Next } from "../app/models/goalPages";
import { lastGoal } from "../app/goals";
import { budgetDays, chartDays, current, from, goalPath, habits, periods, projection, range, rows, setRange, stage, standing, type Range } from "../app/trends";
import { energyCardModel, habitsCardModel, heroModel, homeModel, startingModel, trainingCardModel, weightCardModel, type View } from "../app/models/trendsHome";
import { energyViewModel, habitsViewModel, macrosViewModel, trainingViewModel, weightViewModel } from "../app/models/trendsViews";
import { act, gaps, macros, named, one, type Act, type Contract } from "./contract";
import { goalReviewed } from "./goals";
import { subscription } from "./subscription";
import { locked } from "../app/subscription";

const HABIT = one("food", "weight", "training");
/** A day of the range: what you weighed and ate, and what you burned. The first is where the range starts, the last is today. */
const day = (d: ReturnType<typeof rows>[number]) => ({ date: d.date, kg: d.kg ?? null, trend: d.trend ?? null, eaten: d.eaten ?? null, logged: d.logged, budget: d.budget ?? null, burn: d.burn ?? null, burnLo: d.lo ?? null, burnHi: d.hi ?? null, trained: d.trained });
export type TrendDay = ReturnType<typeof day>;
const plan = () => { const c = current(), g = c?.g; return { plan: c && g ? { phase: c.phase, from: g.from, startKg: c.startKg ?? null, targetKg: g.targetKg ?? null, targetDate: g.targetDate ?? null, until: g.until ?? null, kcal: g.kcal } : null,
  periods: periods().map(p => ({ id: p.g.id, start: p.start, stop: p.stop, phase: p.phase })), path: goalPath() ?? null, projection: projection() ?? null, standing: standing() ?? null }; };

const home = () => {
  const hero = heroModel(), m = homeModel(), weight = weightCardModel(), training = trainingCardModel(), start = startingModel(), over = goalOverModel(), energy = energyCardModel({ get avg() { return m.avg(); } }), habit = habitsCardModel();
  return {
    show: () => { const now = rows().at(-1), b = m.balance(); return { stage: stage(), starting: start.lines(), days: rows().map(day), ...chartDays(r => r.trend !== undefined || r.eaten !== undefined || r.trained), ...plan(), eatenAverage: gaps(hero.avg7()), strength: hero.sWeeks().map(w => ({ week: w.week, index: w.index })), strengthPlan: hero.lift(), aims: { weight: hero.regime(), strength: hero.liftAim(), strengthIs: hero.liftNote() },
      burn: m.burnNow(), burnMeasured: !!m.burn(), budget: m.budget() ?? null, gap: m.gap() ?? null, betweenGoals: !!lastGoal(), betweenBudget: m.between() ?? null, eatenToday: m.fedToday(), offBurn: m.off() ?? null, averages: m.avg() ?? null,
      changeKg: { week: m.d7() ?? null, fourWeeks: weight.month() ?? null, month: m.d30() ?? null, year: m.d365() ?? null }, toGoal: weight.bar() ?? null, energyGoal: energy.goal() ?? null,
      today: { total: macros(now!.total), target: now!.target ? macros(now!.target) : null }, week: m.week().map(d => ({ date: d.date, logged: d.eaten !== undefined, total: { ...macros(d.total), kcal: d.eaten ?? 0 }, target: d.target ? macros(d.target) : null })),
      balance: b ? { days: gaps(b.days), avg: b.avg, kgPerWeek: b.kgPerWeek } : null,
      training: { index: training.now()?.index ?? null, is: training.state4() ?? null, since: training.since().map(([what, pct]) => ({ what, pct })), records: training.prs(), sessionsPerWeek: training.sessions() }, habit: { of: habit.h(), count: habit.n(), run: habit.run() }, habitDays: habits(),
      goalOver: over.s() && over.r() ? { ...goalReviewed(over.s()!), title: over.title(), putOff: over.off(), daysSince: over.since(), daysEarly: over.early(), easing: over.burn() ? over.easing() : null, next: over.next(), busy: over.busy() } : null }; },
    acts: { habit: act({ of: HABIT }, ({ of }) => habit.setH(of)), begin: act({ what: one("weight", "food", "training") }, ({ what }) => start.start(what)), next: act({ is: one<Next>("new", "maintain", "later") }, ({ is }) => over.setNext(is)), goOn: act(() => over.go()) },
  };
};
/** Each part of Trends. trends() is whichever one is showing; a UI in the same process can open a part by itself. */
export const TRENDS = {
  home,
  weight: () => { const m = weightViewModel();
    return { show: () => { const w = m.weighed(), c = m.closer(); return { stage: stage(), days: rows().map(day), ...chartDays(r => r.trend !== undefined), ...plan(), spans: m.spans().map(s => ({ name: s.l as string, change: s.d ?? null })), monthChange: m.month() ?? null, planPerWeek: m.planWeek() ?? null, atGoalDate: m.atEnd() ?? null, weighIns: { days: w.length, averageKg: w.length ? w.reduce((n, d) => n + d.kg!, 0) / w.length : null },
      weekByWeek: c ? { left: c.weeks.map(q => q.left), done: c.done } : null, budgets: budgetDays().map(d => ({ date: d.date, kcal: d.kcal })), budgetChanges: m.changes().map(d => ({ date: d.date, kcal: d.kcal, before: m.before(d.date) ?? null, reason: d.reason as string })) }; }, acts: {} }; },
  energy: () => { const m = energyViewModel(), balance = (b: ReturnType<typeof m.vsBurn>) => ({ weeks: gaps(b.weeks), avg: b.avg ?? null });
    return { show: () => ({ learning: stage().learning, days: rows().map(day), burn: m.ex().map(d => ({ date: d.date, kcal: d.kcal, lo: d.lo, hi: d.hi })), why: (w => w ? { total: w.total, body: w.body, adaptation: w.adaptation, learned: w.learned } : null)(m.why()), againstBudget: m.cmp() ?? null, gapAverage: gaps(m.avgGap()), mean: m.mean() ?? null, balance: { burn: balance(m.vsBurn()), budget: balance(m.vsBudget()) }, logAgainstScale: m.scale().map(q => ({ log: q.log, scale: q.scale ?? null })) }), acts: {} }; },
  macros: () => { const m = macrosViewModel(); return { show: () => ({ days: rows().map(d => ({ date: d.date, any: d.eaten !== undefined, logged: d.logged, total: macros(d.total), target: d.target ? macros(d.target) : null })), weeks: m.weeks(), averages: m.avg() ?? null, onTarget: m.onTarget() }), acts: {} }; },
  training: () => { const m = trainingViewModel(), start = startingModel();
    return { show: () => ({ from: from(), stage: stage(), strength: m.weeks().map(w => ({ week: w.week, index: w.index, lo: w.lo, hi: w.hi, lifts: w.lifts, records: m.prWeeks().has(w.week) })), target: m.target(), work: { headline: m.work().headline ?? null, by: m.work().by }, change: m.change() ?? null, lifts: m.lifts().map(l => ({ ...named(l.name), best: l.top, points: l.pts, records: l.prs })), patterns: m.groups().map(g => ({ name: g.l, now: g.now ?? null, points: g.pts })), parts: m.regions().map(r => ({ name: r.l, setsPerWeek: r.n })), sessionsPerWeek: m.sessions(), sessionsPlanned: current()?.g.sessionsPerWeek ?? null }),
      acts: { begin: act({ what: one("weight", "food", "training") }, ({ what }) => start.start(what)) } }; },
  habits: () => { const m = habitsViewModel(); return { show: () => ({ of: m.h(), days: habits(), facts: m.facts().map(([what, is]) => ({ what, is })), byWeekday: m.byDay() }), acts: { habit: act({ of: HABIT }, ({ of }) => m.setH(of)) } }; },
} satisfies Record<View, () => Contract>;
export const TREND_PARTS = Object.keys(TRENDS) as View[];
/** Which part of Trends is showing, over which days. */
export const trendsAt = () => { const [at, go] = createSignal<View>("home");
  return { show: () => ({ part: at(), range: range(), from: from(), locked: locked() }), acts: { go: act({ to: one<View>(...TREND_PARTS) }, ({ to }) => go(to)), range: act({ to: one<Range>("1M", "3M", "6M", "1Y") }, ({ to }) => setRange(to)) } }; };
export const trends = () => {
  const frame = trendsAt(), at = createMemo(() => frame.show().part), part = createMemo(() => TRENDS[at()]()), offer = subscription();
  // Every part's acts are named here, so the schema has them; one that isn't part of what's showing does nothing.
  const pass = (name: string, a: Act) => ({ ...a, run: (args: never) => locked() ? undefined : (part().acts as Contract["acts"])[name]?.run(args) });
  return { show: () => ({ ...frame.show(), ...(locked() ? { subscription: offer.show() } : part().show()) }),
    acts: { ...frame.acts, ...offer.acts, ...Object.fromEntries(Object.entries({ habit: act({ of: HABIT }, () => {}), begin: act({ what: one("weight", "food", "training") }, () => {}), next: act({ is: one<Next>("new", "maintain", "later") }, () => {}), goOn: act(() => {}) }).map(([k, a]) => [k, pass(k, a)])) } };
};
