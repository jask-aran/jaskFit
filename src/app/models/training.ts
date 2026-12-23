import { createSheetSubmission } from "../submit";
import { close, today } from "../nav";
import { activeGoal, catalog, state } from "../log";
import { createMemo, createSignal, onCleanup } from "solid-js";
import { balance, pickLifts, setTargets, setsPerWeek, suggestSplit, trim, type Group, type Split, weekOf, weekSets } from "../../domain/program";
import { addDays, daysBetween } from "../../domain/calc";
import { expectedStrength } from "../../domain/periods";
import { LIFT, growBy, mainLifts, strengthPrior } from "../goals";
import { createStore } from "solid-js/store";
import { takePlanned } from "../names";
import { sameName } from "../../domain/exercises";
import { haptic, toast } from "../../port";
import { best, previousFor, rowFromSet } from "../../domain/training";
import { saveTraining } from "../../store/store";
import { type StrengthTarget } from "../../domain/types";

export const toRate = (t: StrengthTarget | undefined) => t?.kind === "grow" ? t.pctPerMonth : 0;
export const toTarget = (rate: number): StrengthTarget => Math.abs(rate) < 0.25 ? { kind: "hold", bandPct: 3 } : { kind: "grow", pctPerMonth: rate };

export function trainingModel() {
  const { busy, submit } = createSheetSubmission(), day = today(), goal = activeGoal(day), was = state.settings.training, cat = catalog();
  const [rate, setRate] = createSignal(goal ? toRate(goal.strength) : was?.rate ?? 0);
  const [days, setDays] = createSignal(was?.days ?? ({ 2: [0, 3], 3: [0, 2, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5] } as Record<number, number[]>)[goal?.sessionsPerWeek ?? 0] ?? [0, 1, 3, 4]);
  const [picked, setPicked] = createSignal<Split | undefined>(was?.split), [focus, setFocus] = createSignal<Group[]>(was?.focus ?? []);
  const split = () => picked() ?? suggestSplit(days().length);
  const end = () => goal ? goal.targetDate ?? goal.until ?? addDays(day, 84) : addDays(day, 84), left = () => Math.max(7, daysBetween(day, end()));
  const likely = () => expectedStrength(goal?.pacePct ?? 0, strengthPrior(day), days().length);
  const word = () => rate() > likely().hi ? "Ambitious" : rate() < likely().lo ? "Below likely" : "Likely";
  const onBar = (v: number) => (Math.min(LIFT.max, Math.max(LIFT.min, v)) - LIFT.min) / (LIFT.max - LIFT.min) * 100;
  const total = () => Math.round((growBy(rate(), left()) - 1) * 100), lift = createMemo(() => mainLifts(day)[0]);
  // What you changed by hand, by workout: its lifts, and set counts. Both outlast moving the slider or a day.
  const saved = state.presets.filter(p => p.plan).map(p => ({ ...p, name: p.name.replace(/ \d+$/, "") }));
   // "Push 2" is this plan's Push, beside one of yours
  const [lifts, setLifts] = createStore<Record<string, string[]>>(Object.fromEntries(saved.map(p => [p.name, p.exercises.map(x => x.name)])));
  const [counts, setCounts] = createStore<Record<string, number | undefined>>({});
  const key = (w: string, x: string) => w + "|" + x.toLowerCase();
  const targets = createMemo(() => setTargets(rate(), focus()));
  const outline = createMemo(() => trim(weekOf(days(), split()).map(w => ({ name: w.name, days: w.days, lifts: lifts[w.name] ? [...lifts[w.name]] : pickLifts(w.slots, state.events, day, cat, focus()) })), targets(), cat, w => !!lifts[w]));
  // Saved counts that aren't what the plan gives on its own are ones you chose.
  if (was) for (const w of balance(saved.map(p => ({ name: p.name, days: p.days ?? [0], lifts: p.exercises.map(x => x.name) })), setTargets(was.rate, was.focus), cat)) for (const x of w.exercises) {
    const n = saved.find(p => p.name === w.name)!.exercises.find(e => e.name === x.name)!.sets.length; if (n !== x.sets) setCounts(key(w.name, x.name), n); }
  const week = createMemo(() => balance(outline(), targets(), cat, (w, x) => counts[key(w, x)]));
  const now = setsPerWeek(state.events, day, cat), planned = createMemo(() => weekSets(week(), cat));
  const setsIn = (w: { exercises: { sets: number }[] }) => w.exercises.reduce((n, x) => n + x.sets, 0);
  const all = () => week().reduce((n, w) => n + setsIn(w) * w.days.length, 0);
  const listOf = (w: string) => outline().find(q => q.name === w)?.lifts ?? [];
  takePlanned((w, names) => setLifts(w, [...listOf(w), ...names.filter(n => !listOf(w).some(x => sameName(x, n)))]));
  onCleanup(() => takePlanned());
  const drop = (w: string, x: string) => { haptic("dismiss"); setLifts(w, listOf(w).filter(n => n !== x)); };
  const toggleDay = (d: number) => { haptic("select"); setDays(v => v.includes(d) ? v.filter(x => x !== d) : [...v, d].sort((a, b) => a - b)); };
  const toggleFocus = (g: Group) => { haptic("select"); setFocus(v => v.includes(g) ? v.filter(x => x !== g) : [...v, g].slice(-2)); };
  // Each lift starts from the best set of its last session, or eight reps for one you haven't done.
  const start = (name: string) => { const p = previousFor(state.events, name, Date.now()), s = p && (best(p) ?? p.at(-1)); if (!s || s.kind !== "strength") return { reps: 8 }; const { kg, reps } = rowFromSet(s); return { ...(kg === undefined ? {} : { kg }), ...(reps === undefined ? {} : { reps }) }; };
  const save = () => submit(() => saveTraining({ training: { days: days(), ...(picked() ? { split: picked()! } : {}), focus: focus(), rate: rate() },
    presets: week().filter(w => w.exercises.length).map(w => ({ name: w.name, days: w.days, exercises: w.exercises.map(x => { const rest = saved.find(p => p.name === w.name)?.exercises.find(e => e.name === x.name)?.rest; return { name: x.name, sets: Array.from({ length: x.sets }, () => start(x.name)), ...(rest === undefined ? {} : { rest }) }; }) })),
    ...(goal ? { goal: { original: goal, strength: toRate(goal.strength) === rate() && goal.strength ? goal.strength : toTarget(rate()) } } : {}) }), () => { haptic("confirm"); close(); toast("Training saved"); });
  return { busy, goal, rate, setRate, days, setPicked, focus, split, end, left, likely, word, onBar, total, lift, setCounts, key, targets, week, now, planned, setsIn, all, drop, toggleDay, toggleFocus, save };
}
