import { For, Show, createMemo, createSignal, onCleanup } from "solid-js";
import { createStore } from "solid-js/store";
import { ChevronDown, ChevronUp, Minus, Plus, X } from "lucide-solid";
import { Button } from "@/components/ui/controls";
import { haptic } from "@/components/ui/haptics";
import { state, saveTraining } from "../store/store";
import { activeGoal, catalog } from "../store/derived";
import { LIFT, PHASE, goalName, growBy, mainLifts, phase, strengthPrior } from "../store/goalPeriods";
import { expectedStrength } from "../domain/periods";
import { FOCUS_SETS, GROUPS, HOLD_SETS, MAX_SETS, SPLITS, SPREAD, balance, pickLifts, setTargets, setsPerWeek, suggestSplit, trim, weekOf, weekSets, type Group, type Split } from "../domain/program";
import { best, previousFor, rowFromSet } from "../domain/training";
import { sameName } from "../domain/exercises";
import { addDays, daysBetween, parseKey } from "../domain/calc";
import type { StrengthTarget } from "../domain/types";
import { back, close, open, today } from "../ctx";
import { Full, toast } from "../ui/kit";
import { takePlanned, twoPart } from "../workout/names";
import { createSheetSubmission } from "./submit";
import "../ui/trends.css";
import "../ui/goal.css";
import "../workout/workout.css";

const DAY = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const TOP = HOLD_SETS + LIFT.max + FOCUS_SETS + SPREAD;
const toRate = (t: StrengthTarget | undefined) => t?.kind === "grow" ? t.pctPerMonth : 0;
const toTarget = (rate: number): StrengthTarget => Math.abs(rate) < 0.25 ? { kind: "hold", bandPct: 3 } : { kind: "grow", pctPerMonth: rate };

// Training (Training goal board), the page after New goal: how strong, which days, and the week that gets you there.
// Days pick the split until you do. The strength goal and focus set each muscle's hard sets, and the workouts are filled
// from the lifts you already do. Saving puts them on the Workouts tab.
export default function Training() {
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
  const saved = state.presets.filter(p => p.plan).map(p => ({ ...p, name: p.name.replace(/ \d+$/, "") }));   // "Push 2" is this plan's Push, beside one of yours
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
  const fmt = (n: number) => String(Math.round(n));

  const [openW, setOpenW] = createSignal<string>();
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

  return <Full title="Training" sub={goal ? `${PHASE[phase(goal)]} · ${goalName(goal)}` : "No goal"} onBack={back} pane class="wo tp"
    foot={<Button variant="primary" size="lg" class="block" disabled={busy() || !days().length} onClick={save}>{days().length ? "Save training" : "Pick a day"}</Button>}>
    <section class="pn-sec"><div class="pn-h"><span class="lbl">Strength by {parseKey(end()).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}</span></div>
      <div class="goal-fig">{total() ? `${total() > 0 ? "+" : "−"}${Math.abs(total())}%` : "Hold"} <small><Show when={lift()}>{(l) => <>{twoPart(l().name).move} {Math.round(l().best)} → {Math.round(l().best * growBy(rate(), left()))} kg</>}</Show></small></div>
      <div class="goal-pace goal-lift-bar"><div aria-hidden="true"><i style={{ left: `${onBar(likely().lo)}%`, width: `${onBar(likely().hi) - onBar(likely().lo)}%` }} /></div>
        <input type="range" min={LIFT.min} max={LIFT.max} step="0.1" value={rate()} aria-label="Strength goal, % a month" aria-valuetext={`${word()}, ${total()}%`} onInput={(e) => setRate(+e.currentTarget.value)} /></div>
      <div class="goal-zone goal-lift"><span>Weaker</span><b>{word()}</b><span>Stronger</span></div></section>
    <section class="pn-sec"><div class="pn-h"><span class="lbl">Days</span><span class="mono pn-meta">{days().length} a week</span></div>
      <div class="tp-days" role="group" aria-label="Training days"><For each={DAY}>{(d, i) => <button aria-label={d} aria-pressed={days().includes(i())} onClick={() => toggleDay(i())}>{d[0]}</button>}</For></div></section>
    <section class="pn-sec"><span class="lbl">Split</span>
      <div class="wo-chips" role="group" aria-label="Split"><For each={Object.entries(SPLITS) as [Split, string][]}>{([k, l]) => <button aria-pressed={split() === k} onClick={() => { haptic("select"); setPicked(k); }}>{l}</button>}</For></div></section>
    <section class="pn-sec"><div class="pn-h"><span class="lbl">Focus</span><span class="mono pn-meta">{focus().length} of 2</span></div>
      <div class="wo-chips" role="group" aria-label="Focus muscles"><For each={GROUPS}>{(g) => <button aria-pressed={focus().includes(g)} onClick={() => toggleFocus(g)}>{g}</button>}</For></div></section>
    <section class="pn-sec"><div class="pn-h"><span class="lbl">Hard sets a week</span><span class="mono pn-meta">{all()} · {days().length ? Math.round(all() / days().length) : 0} a session</span></div>
      <For each={targets()}>{(t) => { const n = () => planned().get(t.group) ?? 0, w = now.get(t.group) ?? 0, pc = (v: number) => `${Math.min(100, v / TOP * 100)}%`;
        return <div class="tp-mus" aria-label={`${t.group}: ${fmt(w)} a week lately, ${fmt(n())} planned, target ${t.lo} to ${t.hi}`}><span>{t.group}</span><i><b style={{ left: pc(t.lo), width: `${SPREAD / TOP * 100}%` }} /><em style={{ left: pc(w) }} /></i><span class="mono">{fmt(w)} → <span data-low={Math.round(n()) < t.lo ? "" : undefined}>{fmt(n())}</span></span></div>; }}</For>
      <div class="tr-key"><span><i style={{ background: "var(--c-train)" }} />Target</span><span><i style={{ background: "var(--fg)" }} />Last 4 weeks</span></div></section>
    <section class="pn-sec"><span class="lbl">Workouts</span>
      <For each={week()}>{(w) => <><button class="pn-row" aria-expanded={openW() === w.name} onClick={() => setOpenW(openW() === w.name ? undefined : w.name)}>
        <span class="pn-two"><b>{w.name}</b><span class="mono">{w.days.map(d => DAY[d].slice(0, 3)).join(", ")} · {w.exercises.map(x => twoPart(x.name).move).join(", ")}</span></span><span class="mono pn-meta">{setsIn(w)} sets</span>{openW() === w.name ? <ChevronUp /> : <ChevronDown />}</button>
        <Show when={openW() === w.name}><div class="tp-lifts"><For each={w.exercises}>{(x) => <div><span class="pn-one"><b>{twoPart(x.name).move}</b> <span>· {twoPart(x.name).variant}</span></span>
            <button class="pn-ib" data-small aria-label={`Fewer sets of ${x.name}`} disabled={x.sets <= 1} onClick={() => { haptic("select"); setCounts(key(w.name, x.name), x.sets - 1); }}><Minus /></button><span class="mono tp-n">{x.sets}</span>
            <button class="pn-ib" data-small aria-label={`More sets of ${x.name}`} disabled={x.sets >= MAX_SETS * 2} onClick={() => { haptic("select"); setCounts(key(w.name, x.name), x.sets + 1); }}><Plus /></button>
            <button class="pn-ib" data-small aria-label={`Remove ${x.name} from ${w.name}`} onClick={() => drop(w.name, x.name)}><X /></button></div>}</For>
          <button class="pn-row pn-quiet" onClick={() => open({ name: "exercise", planned: w.name })}><span class="pn-lead"><Plus />Add exercise</span></button></div></Show></>}</For></section>
  </Full>;
}
