import { ahead, current, expenditure, from, goalPath, habits, rows, stage, standing, strength, weightTrend } from "../trends";
import { createMemo, createSignal } from "solid-js";
import { delta, macroAverages, perWeek, rolling, streak } from "../../domain/trends";
import { PRESETS, addDays, dateKey, daysBetween, gramsFromSplit } from "../../domain/calc";
import { open, today } from "../nav";
import { KCAL_PER_KG } from "../../domain/energy";
import { strengthLine } from "../../domain/periods";
import { begin } from "../start";
import { lastGoal } from "../goals";
import { catalog, diary, energyOn, state, trendOn } from "../log";
import { workPerSet } from "../../domain/strength";
import { workouts } from "../../domain/workout";
import { prsIn } from "../../domain/progress";
import { twoPart } from "../names";

export type View = "home" | "weight" | "energy" | "macros" | "training" | "habits";

export function heroModel() {
  const avg7 = createMemo(() => rolling(rows().map(d => d.logged ? d.eaten : undefined)));
  const sWeeks = createMemo(() => strength().filter(w => w.week >= addDays(from(), -6)));
  // Strength's plan: the goal's target from its start to its end.
  const lift = createMemo(() => { const c = current(); if (!c || !stage().strength) return []; const end = ahead() ?? today(), out: { date: string; mid: number; lo: number; hi: number }[] = [];
    for (let d = c.g.from > from() ? c.g.from : from(); ; d = addDays(d, 7)) { const at = d > end ? end : d, l = strengthLine(c.g.strength, c.phase, Math.max(0, daysBetween(c.g.from, at)) / 30.44); if (!l) return []; out.push({ date: at, ...l }); if (at === end) return out; } });
  const liftNote = () => { const l = lift().filter(q => q.date <= today()).at(-1), v = sWeeks().at(-1)?.index; return !l || v === undefined ? "" : v >= l.lo ? "on target" : "below target"; };
  // The goal you're in, said beside what it's about: the regime and its weight, the day's budget, what strength should do.
  const regime = () => { const c = current(), kg = c?.g.targetKg; if (!c) return ""; const name = c.phase === "lose" ? "Cut" : c.phase === "gain" ? "Gain" : "Maintain"; return kg === undefined ? name : c.phase === "maintain" ? `${name} at ${kg}` : `${name}${c.startKg === undefined ? "" : ` ${c.startKg.toFixed(1)}`} to ${kg}`; };
  const liftAim = () => { const c = current(), z = lift().at(-1); if (!c || !z) return ""; return z.mid === 100 ? "Hold 100" : `Grow to ${z.mid.toFixed(0)}`; };
  return { avg7, sWeeks, lift, liftNote, regime, liftAim };
}

export function startingModel() {
  const lines = () => [{ of: "weight" as const, what: "Weight trend", have: stage().weighIns, need: 7, unit: "weigh-ins" }, { of: "food" as const, what: "Burn estimate", have: stage().fed, need: 7, unit: "days of meals" }, { of: "training" as const, what: "Strength index", have: stage().trainedWeeks, need: 2, unit: "weeks of training" }];
  /** Adds to one of them. */
  const start = (what: "weight" | "food" | "training") => what === "weight" ? open({ name: "weigh" }) : what === "food" ? open({ name: "meal", at: Date.now() }) : begin();
  return { lines, start };
}

export function homeModel() {
  const burn = () => expenditure().on(today()), budget = () => rows().at(-1)?.budget, gap = () => budget() !== undefined && burn() ? budget()! - burn()!.kcal : undefined;
  const between = () => { const s = lastGoal(); return s ? diary().budget(s.g, s.to) : undefined; };
  // Before a weigh-in the burn is your profile's; without a full day logged, eating is today's so far.
  const burnNow = () => burn()?.kcal ?? energyOn()(today()).kcal, fedToday = () => rows().at(-1)?.total.kcal ?? 0, off = () => avg() ? avg()!.eaten.kcal - burnNow() : undefined;
  const d7 = () => delta(weightTrend(), today(), 7), d30 = () => delta(weightTrend(), today(), 30), d365 = () => delta(weightTrend(), today(), 364);
  const week = createMemo(() => rows().slice(-7)), avg = createMemo(() => macroAverages(week().map(d => ({ total: d.total, target: d.target, logged: d.logged }))));
  // The last thirty days, each against what you burned.
  const balance = createMemo(() => { const days = rows().slice(-30).map(q => q.logged && q.eaten !== undefined && q.burn !== undefined ? q.eaten - q.burn : undefined), v = days.filter((n): n is number => n !== undefined); if (!v.length) return undefined;
    const mean = v.reduce((a, b) => a + b, 0) / v.length; return { days, avg: mean, kgPerWeek: mean * 7 / KCAL_PER_KG }; });
  return { burn, budget, gap, between, burnNow, fedToday, off, d7, d30, d365, week, avg, balance };
}

export function weightCardModel() {
  const kg = () => rows().at(-1)?.trend, month = () => delta(weightTrend(), today(), 28);
  const bar = () => { const c = current(), g = goalPath(); if (!c || !g || c.startKg === undefined || kg() === undefined || Math.abs(g.target - c.startKg) < 0.3) return undefined;
    const at = (v: number) => Math.max(0, Math.min(1, (v - c.startKg!) / (g.target - c.startKg!))) * 100, s = standing(), toward = Math.sign(g.target - c.startKg);
    return { start: c.startKg, target: g.target, fill: at(kg()!), plan: s ? at(kg()! - s.gap * toward * (s.state === "ahead" ? 1 : s.state === "behind" ? -1 : 0)) : undefined }; };
  return { kg, month, bar };
}

export function energyCardModel(p: { avg: ReturnType<typeof macroAverages> }) {
  // With no full day in the last week it's today so far, against your budget, or your burn without a goal.
  const aim = createMemo(() => { const t = rows().at(-1)?.target; if (t) return t; const k = energyOn()(today()).kcal; return { kcal: k, ...gramsFromSplit(k, PRESETS.Balanced) }; });
  const goal = () => p.avg ? p.avg.target.kcal ? p.avg.target : undefined : aim();
  return { goal };
}

export function trainingCardModel() {
  const now = () => strength().at(-1), c = () => current(), line = () => c() && now() ? strengthLine(c()!.g.strength, c()!.phase, Math.max(0, daysBetween(c()!.g.from, today())) / 30.44) : undefined;
  const state4 = () => { const l = line(); return !l || !now() ? undefined : now()!.index >= l.lo ? { good: true, t: c()!.phase === "lose" ? "Holding on the cut" : "On target" } : { good: false, t: "Below target" }; };
  // Since the goal began: each as a % change, drawn either side of nothing.
  const since = createMemo(() => { const g = c()?.g; if (!g || daysBetween(g.from, today()) < 14) return [];
    const a = trendOn()(g.from), b = trendOn()(today()), days = daysBetween(g.from, today()), w = (f: string, t: string) => workPerSet(state.events, f, t, trendOn(), catalog()).headline, w0 = days >= 42 ? w(g.from, addDays(g.from, 27)) : undefined, w1 = w(addDays(today(), -27), today());
    return [["Bodyweight", a && b ? (b / a - 1) * 100 : undefined], ["Strength index", now() ? now()!.index - 100 : undefined], ["Work per set", w0 && w1 ? (w1 / w0 - 1) * 100 : undefined]].filter(q => q[1] !== undefined) as [string, number][]; });
  const prs = createMemo(() => { const from = addDays(today(), -27), out = new Set<string>(); for (const w of workouts(state.events)) if (w.status === "completed" && dateKey(w.at) >= from) for (const x of prsIn(state.events, w)) out.add(twoPart(x.exercise).move); return [...out]; });
  const sessions = () => perWeek(habits(), "training", 4);
  return { now, state4, since, prs, sessions };
}

export function habitsCardModel() {
  const [h, setH] = createSignal<"food" | "weight" | "training">("food"), n = () => habits().filter(d => d[h()]).length;
  const run = () => { const k = h(); return k !== "training" && !n() ? "No streak yet" : k === "training" ? `${perWeek(habits(), k, 12).toFixed(1)} a week` : `${streak(habits(), k)}-day streak`; };
  return { h, setH, n, run };
}
