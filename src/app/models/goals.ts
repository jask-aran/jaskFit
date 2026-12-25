import { createSheetSubmission } from "../submit";
import { PRESETS, addDays, dateKey, daysBetween, goalHistory, gramsFromSplit, minimumBudget, parseKey } from "../../domain/calc";
import { activeGoal, diary, energyOn, estimateWith, expenditure, state, strength, weightTrend } from "../log";
import { HOLD_PCT, STALE_DAYS, adjustMacro, asWeightGoal, endOn, goalSource, openGoal, projectGoal, signedPace, withPace } from "../../machines/goal";
import { profileOn } from "../../domain/profile";
import { createStore } from "solid-js/store";
import { createMemo, createSignal } from "solid-js";
import { energyPerKg } from "../../domain/expenditure";
import { KCAL_PER_KG } from "../../domain/energy";
import { AIMS, expectedStrength, phaseOf, plannedPath, queueGoal } from "../../domain/periods";
import { workouts } from "../../domain/workout";
import { LIFT, growBy, mainLifts, strengthPrior } from "../goals";
import { type Settings, type StrengthTarget } from "../../domain/types";
import { type PlanPoint } from "../goals";
import { rolling } from "../../domain/trends";
import { saveGoal } from "../../store/store";
import { uid } from "../../domain/id";
import { close, replace } from "../nav";
import { toast } from "../../port";
import { saveSettings } from "../settings";
import { reviseProfile } from "../../domain/profile";
import { startingBodyFat } from "../../domain/expenditure";

export const fmtD = (k: string) => parseKey(k).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
// The pace bar's stretches, in % of body weight a week. The usual ranges are the ones worth aiming for.
export const ZONES: { to: number; name: string; way: "lose" | "hold" | "gain"; usual?: true }[] = [
  { to: -1, name: "Hard cut", way: "lose" }, { to: -0.5, name: "Cut", way: "lose", usual: true }, { to: -HOLD_PCT, name: "Slow cut", way: "lose" },
  { to: HOLD_PCT, name: "Maintain", way: "hold", usual: true },
  { to: 0.25, name: "Slow gain", way: "gain" }, { to: 0.5, name: "Lean gain", way: "gain", usual: true }, { to: Infinity, name: "Fast gain", way: "gain" },
];
// A pace on an edge belongs to the usual range beside it.
export const zoneOf = (pct: number) => { const p = Math.round(pct * 100) / 100; return ZONES.findIndex((z, i) => i === 0 ? p < z.to : i === 2 ? p <= z.to : i === 3 ? p < z.to : i === 4 ? p < z.to : p <= z.to); };

export function goalsModel() {
  const { busy, submit } = createSheetSubmission();
  const at = Date.now(), from = dateKey(at);
  // What you've said of yourself here but not saved: it's tried on the figures, and kept only when the goal starts.
  const [you, setYouRaw] = createSignal<Partial<Settings>>();
  const setYou = (patch: Partial<Settings>) => setYouRaw({ ...you(), ...patch });
  const settings = () => you() ? reviseProfile(state.settings, { ...state.settings, ...you() }, from, state.events.some(e => dateKey(e.at) < from)) : state.settings;
  const tried = createMemo(() => you() ? estimateWith(settings()) : undefined);
  const energy = () => tried()?.energyOn ?? energyOn();
  const fatNow = () => startingBodyFat(settings(), weightTrend().at(-1)?.trend ?? 75);
  // One burn figure for the whole screen: the expenditure model's, or the profile formula before there's a weigh-in.
  const est = () => tried() ? tried()!.on(from) : expenditure().on(from);
  const now = () => { const b = energy()(from), e = est(); return e ? { ...b, kcal: e.kcal, confidence: Math.max(b.confidence, 0.01) } : b; };
  const base = now();
  const editor = openGoal(state.events, at, base);
  const profile = () => profileOn(settings(), from);
  const [form, setForm] = createStore(asWeightGoal(editor.initial, projectGoal(editor.initial, from, base, profile()), from, activeGoal(from)?.until));
  const preview = createMemo(() => projectGoal(form, from, now(), profile()));
  const pace = () => signedPace(form, preview()), kgWeek = () => pace() / 100 * preview().kg;
  const end = () => endOn(form, preview(), from), days = () => Math.max(7, daysBetween(from, end()));
  const zone = () => ZONES[zoneOf(pace())] ?? ZONES[3];
  // The pace bar holds the target weight and moves the date, unless you hold the date instead. From maintenance there's
  // no target to hold, so the weight slides, for the rest of that drag.
  const [hold, setHold] = createSignal<"weight" | "date">("weight");
  const holdOn = (v: "weight" | "date") => { if (v === "date") setForm("schedule", { kind: "date", date: end() }); setHold(v); };
  // A preset or a typed pace can ask for the other direction, which no held weight allows: that keeps the date.
  const setPace = (pct: number) => {
    const across = Math.abs(pct) < HOLD_PCT || Math.sign(pct) !== Math.sign(pace());
    setForm(withPace(form, preview(), pct, from, across ? "date" : hold()));
  };
  // A drag along the pace bar. until: the date it keeps for as long as it lasts; without one it keeps the target weight.
  const slide = (pct: number, until?: string) => setForm(withPace(form, preview(), pct, from, until ? "date" : "weight", until));
  const kcalPerPct = (dir: number) => { const e = est(); return (e ? energyPerKg(e.fat, dir < 0 ? Math.min(e.k, 0.55) : Math.max(e.k, 1)) : KCAL_PER_KG) * preview().kg / 700; };
  const pctFor = (kcal: number) => kcal / kcalPerPct(kcal);
  const minKcal = () => minimumBudget(profile());
  const g = () => gramsFromSplit(budget(), form.split);
  const presetName = () => Object.entries(PRESETS).find(([, v]) => v.p === form.split.p && v.c === form.split.c && v.f === form.split.f)?.[0] ?? "Custom";
  const bump = (k: "p" | "c" | "f", change: number) => setForm("split", s => adjustMacro(s, k, change));
  const pickAim = (k: keyof typeof AIMS) => { const a = AIMS[k]; setLift(undefined); setForm("split", { ...PRESETS[a.split] }); setPace(a.pacePct); };
  // Each preset covers a stretch of the bar, so it stays lit while you tune around it.
  const aimOn = (): keyof typeof AIMS => pace() <= -HOLD_PCT ? "lose" : pace() < HOLD_PCT ? "recomp" : pace() <= 0.5 ? "lean" : "fast";
  // ---- The goal period this makes (Goal model board): the budget path, and the strength to expect at this pace.
  const current = () => activeGoal(from);
  // Sessions a week come from what you've been doing, not another question.
  const perWeek = createMemo(() => { const n = workouts(state.events).filter(w => w.status === "completed" && dateKey(w.at) > addDays(from, -28) && dateKey(w.at) <= from).length;
    return n ? n / 4 : current()?.sessionsPerWeek ?? 3; });
  // Queue: start this goal the day after the current one ends, instead of today.
  const currentEnd = () => { const c = current(), e = c && (c.targetDate ?? c.until); return e && e >= from ? e : undefined; };
  const [queued, setQueued] = createSignal(false);
  const startsOn = () => queued() && currentEnd() ? addDays(currentEnd()!, 1) : from, later = () => daysBetween(from, startsOn());
  const prior = createMemo(() => strengthPrior(from));
  // Strength is one number: % a month on the index. It sits at what's likely for this weight pace until you move it.
  const likely = () => expectedStrength(pace(), prior(), perWeek());
  const saved = current()?.strength;
  const [lift, setLift] = createSignal<number | undefined>(saved?.kind === "grow" ? saved.pctPerMonth : saved?.kind === "hold" ? 0 : undefined);
  const liftRate = () => lift() ?? Math.min(LIFT.max, Math.max(LIFT.min, Math.round(likely().mid * 10) / 10));
  const target = (): StrengthTarget => Math.abs(liftRate()) < 0.25 ? { kind: "hold", bandPct: 3 } : { kind: "grow", pctPerMonth: liftRate() };
  const liftWord = () => liftRate() > likely().hi ? "Ambitious" : liftRate() < likely().lo ? "Below likely" : "Likely";
  const liftWarning = () => liftRate() > likely().hi ? pace() <= -HOLD_PCT ? "Hard to do while losing weight this fast" : "More than this pace usually gives"
    : liftRate() < likely().lo && pace() >= HOLD_PCT ? "Gaining weight without this strength adds more fat" : undefined;
  const plan = createMemo(() => {
    const e = est(); if (!e || form.mode !== "byDate" || !preview().byDate) return undefined;
    const g = { from, targetKg: preview().target, targetDate: preview().date, path: "percent" as const, pacePct: pace() };
    return plannedPath(g, { ...e, fat: e.fat * preview().kg / e.mass, lean: e.lean * preview().kg / e.mass }, profile().activity, days());
  });
  const budget = () => plan()?.[0]?.budget ?? preview().kcal, burn = () => preview().maintenance, gap = () => budget() - burn();
  // The path's last day has nothing left to change, so its budget is the one from the last full day of change.
  const lifted = (d: number) => ({ lift: 100 * growBy(liftRate(), d), lo: 100 * growBy(likely().lo, d), hi: 100 * growBy(likely().hi, d) });
  const points = createMemo((): PlanPoint[] => {
    const pl = plan(), n = 24;
    if (!pl) return Array.from({ length: n + 1 }, (_, i) => { const d = days() * i / n; return { day: d, kg: preview().kg + kgWeek() * d / 7, eat: budget(), burn: burn(), ...lifted(d) }; });
    let moving = pl.length - 1; while (moving > 0 && Math.abs(pl[moving].kg - pl[moving - 1].kg) <= 1e-6) moving--;
    moving = Math.max(0, moving - 2);
    return Array.from({ length: n + 1 }, (_, i) => { const d = Math.round((pl.length - 1) * i / n), q = pl[Math.min(d, moving)]; return { day: d, kg: pl[d].kg, eat: q.budget, burn: q.burn, ...lifted(d) }; });
  });
  // What you've been eating, as Trends averages it.
  const ate = createMemo(() => { const f = addDays(startsOn(), -120), d = diary().range(f, 121).map(q => { const s = energyOn()(q.date) && energyOn().intake(q.date).status; return { date: q.date, v: s === "complete" || s === "inferred" ? q.total.kcal : undefined }; }), a = rolling(d.map(q => q.v)); return d.flatMap((q, i) => a[i] === undefined ? [] : [{ date: q.date, v: a[i]! }]); });
  const low = () => Math.min(...points().map(q => q.eat)) < minKcal();
  // Your main lifts now and where that strength target puts them by the end, as estimated one-rep maxes.
  const growth = () => growBy(liftRate(), days());
  const lifts = createMemo(() => mainLifts(from));
  const start = () => {
    if (!preview().valid) return;
    const next = editor.build(form, now(), profile()), s0 = strength().at(-1)?.index;
    const goal = { ...next.goal, phase: phaseOf(pace()), strength: target(), ...(current()?.sessionsPerWeek ? { sessionsPerWeek: current()!.sessionsPerWeek } : {}),
      ...(preview().byDate ? { pacePct: Math.round(pace() * 1000) / 1000, path: "percent" as const, kcal: Math.round(budget()) } : { until: end() }),
      // What you said of yourself as it started, kept with it: both change over time.
      ...(next.goal.baseline ? { baseline: { ...next.goal.baseline, ...(s0 ? { strength: s0 } : {}), activity: profile().activity, bodyFat: Math.round(fatNow().pct * 10) / 10 } } : {}) } as typeof next.goal;
    const q = queued() && currentEnd() ? startsOn() : undefined;
    const mine = you();
    return submit(async () => { if (mine) await saveSettings(mine); return saveGoal(q ? { goal: queueGoal(goal, q, current()!.id, state.events.find(e => e.kind === "goal" && e.from === q)?.id ?? uid()), original: goalSource(state.events, q) } : { ...next, goal }); },
      () => { if (q) close(); else replace({ name: "training" }); toast(q ? `Next goal starts ${fmtD(q)}` : "New goal started"); });
  };
  const history = createMemo(() => goalHistory(state.events, energyOn(), weightTrend().filter(w => w.date <= from)));
  const kgRange = { min: Math.max(30, Math.floor(base.kg) - 35), max: Math.ceil(base.kg) + 35 };
  const noWeight = () => !(form.currentKg! > 0);
  // Where the two starting figures come from.
  const lastW = editor.source.weight, lastAge = lastW ? daysBetween(dateKey(lastW.at), from) : undefined;
  const ago = (n: number) => n === 0 ? "today" : n === 1 ? "yesterday" : n < 14 ? `${n} days ago` : `${Math.round(n / 7)} weeks ago`;
  const weightFrom = () => noWeight() ? lastAge === undefined ? { t: "Weigh in", warn: true } : { t: `Weigh in again · ${lastW!.kg.toFixed(1)} ${ago(lastAge)}`, warn: true }
    : form.currentKg !== lastW?.kg || lastAge! > STALE_DAYS ? { t: "Saves as today's" } : { t: `Weighed ${ago(lastAge!)}` };
  const burnFrom = () => { const b = energy()(from);
    if (b.evidenceAge === undefined || b.matchedDays < 7 || b.confidence < 0.2) return { t: "From your profile", part: "you" as const };
    return b.evidenceAge > STALE_DAYS ? { t: `From your log, ${ago(b.evidenceAge)}`, warn: true } : { t: "From your log" }; };
  // With no weight at all there is nothing to work out yet.
  const started = () => !noWeight() || !!lastW;
  return { busy, settings, setYou, fatNow, from, est, form, setForm, preview, pace, kgWeek, end, zone, hold, holdOn, setPace, slide, kcalPerPct, pctFor, minKcal, g, presetName, bump, pickAim, aimOn, current, currentEnd, queued, setQueued, startsOn, later, likely, lift, setLift, liftRate, liftWord, liftWarning, budget, burn, gap, points, ate, low, growth, lifts, start, history, kgRange, noWeight, weightFrom, burnFrom, started };
}
