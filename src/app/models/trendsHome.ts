import { ahead, current, expenditure, from, goalPath, habits, rows, stage, standing, strength, timeScale, weightTrend } from "../trends";
import { createMemo, createSignal } from "solid-js";
import { delta, macroAverages, perWeek, rolling, streak } from "../../domain/trends";
import { PRESETS, addDays, dateKey, daysBetween, gramsFromSplit, parseKey } from "../../domain/calc";
import { open, today } from "../nav";
import { strengthLine } from "../../domain/periods";
import { begin } from "../start";
import { lastGoal } from "../goals";
import { catalog, diary, energyOn, state, trendOn } from "../log";
import { workPerSet } from "../../domain/strength";
import { workouts } from "../../domain/workout";
import { prsIn } from "../../domain/progress";
import { twoPart } from "../names";

type Pt = [number, number];

export type View = "home" | "weight" | "energy" | "macros" | "training" | "habits";

export function heroModel() {
  const W = 340, P = 30, L1: Pt = [16, 114], L3: Pt = [232, 280], H = 298;
  const r = rows, x = () => timeScale(W - P).x, now = () => timeScale(W - P).now;
  const avg7 = createMemo(() => rolling(r().map(d => d.logged ? d.eaten : undefined)));
  const sWeeks = createMemo(() => strength().filter(w => w.week >= addDays(from(), -6)));
  const week = (w: string) => w < from() ? from() : w;
  // Strength's plan: the goal's target from its start to its end.
  const lift = createMemo(() => { const c = current(); if (!c || !stage().strength) return []; const end = ahead() ?? today(), out: { date: string; mid: number; lo: number; hi: number }[] = [];
    for (let d = c.g.from > from() ? c.g.from : from(); ; d = addDays(d, 7)) { const at = d > end ? end : d, l = strengthLine(c.g.strength, c.phase, Math.max(0, daysBetween(c.g.from, at)) / 30.44); if (!l) return []; out.push({ date: at, ...l }); if (at === end) return out; } });
  const liftNote = () => { const l = lift().filter(q => q.date <= today()).at(-1), v = sWeeks().at(-1)?.index; return !l || v === undefined ? "" : v >= l.lo ? "on target" : "below target"; };
  // The goal you're in, said beside what it's about: the regime and its weight, the day's budget, what strength should do.
  const regime = () => { const c = current(), kg = c?.g.targetKg; if (!c) return ""; const name = c.phase === "lose" ? "Cut" : c.phase === "gain" ? "Gain" : "Maintain"; return kg === undefined ? name : `${name} ${c.phase === "maintain" ? "at" : "to"} ${kg}`; };
  const liftAim = () => { const c = current(), z = lift().at(-1); if (!c || !z) return ""; return z.mid === 100 ? "Hold 100" : `Grow to ${z.mid.toFixed(0)}`; };
  return { W, P, L1, L3, H, r, x, now, avg7, sWeeks, week, lift, liftNote, regime, liftAim };
}

export function startingModel() {
  const lines = () => [["Weight trend", stage().weighIns, 7, "weigh-ins", "var(--c-weight)", () => open({ name: "weigh" })], ["Burn estimate", stage().fed, 7, "days of meals", "var(--c-energy)", () => open({ name: "meal", at: Date.now() })],
    ["Strength index", stage().trainedWeeks, 2, "weeks of training", "var(--c-train)", () => begin()]] as const;
  return { lines };
}

export function homeModel() {
  const burn = () => expenditure().on(today()), budget = () => rows().at(-1)?.budget, gap = () => budget() !== undefined && burn() ? budget()! - burn()!.kcal : undefined;
  const between = () => { const s = lastGoal(); return s ? diary().budget(s.g, s.to) : undefined; };
  // Before a weigh-in the burn is your profile's; without a full day logged, eating is today's so far.
  const burnNow = () => burn()?.kcal ?? energyOn()(today()).kcal, fedToday = () => rows().at(-1)?.total.kcal ?? 0, off = () => avg() ? avg()!.eaten.kcal - burnNow() : undefined;
  const d7 = () => delta(weightTrend(), today(), 7), d365 = () => delta(weightTrend(), today(), 364);
  const week = createMemo(() => rows().slice(-7)), avg = createMemo(() => macroAverages(week().map(d => ({ total: d.total, target: d.target, logged: d.logged }))));
  return { burn, budget, gap, between, burnNow, fedToday, off, d7, d365, avg };
}

export function weightCardModel() {
  const kg = () => rows().at(-1)?.trend, month = () => delta(weightTrend(), today(), 28);
  const bar = () => { const c = current(), g = goalPath(); if (!c || !g || c.startKg === undefined || kg() === undefined || Math.abs(g.target - c.startKg) < 0.3) return undefined;
    const at = (v: number) => Math.max(0, Math.min(1, (v - c.startKg!) / (g.target - c.startKg!))) * 100, s = standing(), toward = Math.sign(g.target - c.startKg);
    return { start: c.startKg, target: g.target, fill: at(kg()!), plan: s ? at(kg()! - s.gap * toward * (s.state === "ahead" ? 1 : s.state === "behind" ? -1 : 0)) : undefined }; };
  return { kg, month, bar };
}

export function energyCardModel(p: { go: (v: View) => void; avg: ReturnType<typeof macroAverages> }) {
  const [mode, setMode] = createSignal<"eaten" | "left">("eaten"), now = () => rows().at(-1);
  // With no full day in the last week it's today so far, against your budget, or your burn without a goal.
  const aim = createMemo(() => { const t = now()?.target; if (t) return t; const k = energyOn()(today()).kcal; return { kcal: k, ...gramsFromSplit(k, PRESETS.Balanced) }; });
  const goal = () => p.avg ? p.avg.target.kcal ? p.avg.target : undefined : aim();
  const kcal = () => mode() === "eaten" ? p.avg?.eaten.kcal ?? now()?.total.kcal ?? 0 : now()?.budget !== undefined ? now()!.budget! - (now()!.eaten ?? 0) : undefined;
  const grams = (k: "p" | "c" | "f") => mode() === "eaten" ? p.avg?.eaten[k] ?? now()?.total[k] ?? 0 : now()?.target ? now()!.target![k] - now()!.total[k] : undefined;
  const pace = () => delta(weightTrend(), today(), 28);
  return { mode, setMode, now, goal, kcal, grams, pace };
}

export function trainingCardModel() {
  const now = () => strength().at(-1), c = () => current(), line = () => c() && now() ? strengthLine(c()!.g.strength, c()!.phase, Math.max(0, daysBetween(c()!.g.from, today())) / 30.44) : undefined;
  const state4 = () => { const l = line(); return !l || !now() ? undefined : now()!.index >= l.lo ? { good: true, t: c()!.phase === "lose" ? "Holding on the cut" : "On target" } : { good: false, t: "Below target" }; };
  // Since the goal began: each as a % change, drawn either side of nothing.
  const since = createMemo(() => { const g = c()?.g; if (!g || daysBetween(g.from, today()) < 14) return [];
    const a = trendOn()(g.from), b = trendOn()(today()), days = daysBetween(g.from, today()), w = (f: string, t: string) => workPerSet(state.events, f, t, trendOn(), catalog()).headline, w0 = days >= 42 ? w(g.from, addDays(g.from, 27)) : undefined, w1 = w(addDays(today(), -27), today());
    return [["Bodyweight", a && b ? (b / a - 1) * 100 : undefined, "var(--c-weight)"], ["Strength index", now() ? now()!.index - 100 : undefined, "var(--c-train)"], ["Work per set", w0 && w1 ? (w1 / w0 - 1) * 100 : undefined, "var(--c-train)"]].filter(q => q[1] !== undefined) as [string, number, string][]; });
  const span = () => Math.max(8, ...since().map(q => Math.abs(q[1])));
  const prs = createMemo(() => { const from = addDays(today(), -27), out = new Set<string>(); for (const w of workouts(state.events)) if (w.status === "completed" && dateKey(w.at) >= from) for (const x of prsIn(state.events, w)) out.add(twoPart(x.exercise).move); return [...out]; });
  const sessions = () => perWeek(habits(), "training", 4);
  return { now, c, state4, since, span, prs, sessions };
}

export function habitsCardModel() {
  const [h, setH] = createSignal<"food" | "weight" | "training">("food"), TONE = { food: "var(--c-energy)", weight: "var(--c-weight)", training: "var(--c-train)" } as const;
  const pad = () => { const d = habits(), lead = (parseKey(d[0].date).getDay() + 6) % 7; return [...Array(lead).fill(undefined), ...d]; }, n = () => habits().filter(d => d[h()]).length;
  const run = () => { const k = h(); return k !== "training" && !n() ? "No streak yet" : k === "training" ? `${perWeek(habits(), k, 12).toFixed(1)} a week` : `${streak(habits(), k)}-day streak`; };
  return { h, setH, TONE, pad, n, run };
}
