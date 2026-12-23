import { trainingModel } from "../app/models/training";
import { haptic } from "../port";
import { For, Show, createSignal } from "solid-js";
import { ChevronDown, ChevronUp, Minus, Plus, X } from "lucide-solid";
import { Button } from "@/components/ui/controls";
import { LIFT, PHASE, goalName, growBy, phase } from "../app/goals";
import { FOCUS_SETS, GROUPS, HOLD_SETS, MAX_SETS, SPLITS, SPREAD, type Split } from "../domain/program";
import { best } from "../domain/training";
import { parseKey } from "../domain/calc";
import { back, open } from "../app/nav";
import { Full } from "../ui/kit";
import { twoPart } from "../app/names";
import "../ui/trends.css";
import "../ui/goal.css";
import "../workout/workout.css";

const DAY = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const TOP = HOLD_SETS + LIFT.max + FOCUS_SETS + SPREAD;

// Training (Training goal board), the page after New goal: how strong, which days, and the week that gets you there.
// Days pick the split until you do. The strength goal and focus set each muscle's hard sets, and the workouts are filled
// from the lifts you already do. Saving puts them on the Workouts tab.
export default function Training() {
  const { busy, goal, rate, setRate, days, setPicked, focus, split, end, left, likely, word, onBar, total, lift, setCounts, key, targets, week, now, planned, setsIn, all, drop, toggleDay, toggleFocus, save } = trainingModel();
  const fmt = (n: number) => String(Math.round(n));

  const [openW, setOpenW] = createSignal<string>();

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
