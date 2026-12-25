import { unfold } from "../ui/arrive";
import * as core from "../core/training";
import { screen } from "../ui/screen";
import { haptic } from "../port";
import { For, Show, createSignal } from "solid-js";
import { ChevronDown, ChevronUp, Minus, Plus, X } from "lucide-solid";
import { Button } from "@/components/ui/controls";
import { PHASE } from "../app/goals";
import { alongBar } from "../ui/charts";
import { parseKey } from "../domain/calc";
import { back } from "../app/nav";
import { Full } from "../ui/kit";
import "../ui/trends.css";
import "../ui/goal.css";
import "../workout/workout.css";

const DAY = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

// Training (Training goal board), the page after New goal: how strong, which days, and the week that gets you there.
// Days pick the split until you do. The strength goal and focus set each muscle's hard sets, and the workouts are filled
// from the lifts you already do. Saving puts them on the Workouts tab.
export default function Training() {
  const s = screen(core.training()), d = () => s.data;
  const fmt = (n: number) => String(Math.round(n));

  const [openW, setOpenW] = createSignal<string>();

  return <Full title="Training" sub={d().goal ? `${PHASE[d().goal!.phase]} · ${d().goal!.name}` : "No goal"} onBack={back} pane class="wo tp"
    foot={<Button variant="primary" size="lg" class="block" disabled={d().busy || !d().days.length} onClick={() => s.act("save")}>{d().days.length ? "Save training" : "Pick a day"}</Button>}>
    <section class="pn-sec"><div class="pn-h"><span class="lbl">Strength by {parseKey(d().endsOn).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}</span></div>
      <div class="goal-fig">{d().totalPct ? `${d().totalPct > 0 ? "+" : "−"}${Math.abs(d().totalPct)}%` : "Hold"} <small><Show when={d().mainLift}>{(l) => <>{l().move} {Math.round(l().best)} → {Math.round(l().growsTo)} kg</>}</Show></small></div>
      <div class="goal-pace goal-lift-bar"><div aria-hidden="true"><i style={alongBar(d().rates, d().likely)} /></div>
        <input type="range" min={d().rates.min} max={d().rates.max} step="0.1" value={d().rate} aria-label="Strength goal, % a month" aria-valuetext={`${d().rateIs}, ${d().totalPct}%`} onInput={(e) => s.act("rate", { to: +e.currentTarget.value })} /></div>
      <div class="goal-zone goal-lift"><span>Weaker</span><b>{d().rateIs}</b><span>Stronger</span></div></section>
    <section class="pn-sec"><div class="pn-h"><span class="lbl">Days</span><span class="mono pn-meta">{d().days.length} a week</span></div>
      <div class="tp-days" role="group" aria-label="Training days"><For each={DAY}>{(name, i) => <button aria-label={name} aria-pressed={d().days.includes(i())} onClick={() => s.act("day", { day: i() })}>{name[0]}</button>}</For></div></section>
    <section class="pn-sec"><span class="lbl">Split</span>
      <div class="wo-chips" role="group" aria-label="Split"><For each={d().splits}>{(x) => <button aria-pressed={d().split === x.split} onClick={() => { haptic("select"); s.act("split", { is: x.split }); }}>{x.name}</button>}</For></div></section>
    <section class="pn-sec"><div class="pn-h"><span class="lbl">Focus</span><span class="mono pn-meta">{d().focus.length} of 2</span></div>
      <div class="wo-chips" role="group" aria-label="Focus muscles"><For each={d().groups}>{(g) => <button aria-pressed={d().focus.includes(g)} onClick={() => s.act("focus", { group: g })}>{g}</button>}</For></div></section>
    <section class="pn-sec"><div class="pn-h"><span class="lbl">Hard sets a week</span><span class="mono pn-meta">{d().sets} · {d().days.length ? Math.round(d().sets / d().days.length) : 0} a session</span></div>
      <For each={d().targets}>{(t) => { const pc = (v: number) => `${Math.min(100, v / d().top * 100)}%`;
        return <div class="tp-mus" aria-label={`${t.group}: ${fmt(t.now)} a week lately, ${fmt(t.planned)} planned, target ${t.lo} to ${t.hi}`}><span>{t.group}</span><i><b style={{ left: pc(t.lo), width: `${(t.hi - t.lo) / d().top * 100}%` }} /><em style={{ left: pc(t.now) }} /></i><span class="mono">{fmt(t.now)} → <span data-low={Math.round(t.planned) < t.lo ? "" : undefined}>{fmt(t.planned)}</span></span></div>; }}</For>
      <div class="tr-key"><span><i style={{ background: "var(--c-train)" }} />Target</span><span><i style={{ background: "var(--fg)" }} />Last 4 weeks</span></div></section>
    <section class="pn-sec"><span class="lbl">Workouts</span>
      <For each={d().week}>{(w) => <><button class="pn-row" aria-expanded={openW() === w.name} onClick={() => setOpenW(openW() === w.name ? undefined : w.name)}>
        <span class="pn-two"><b>{w.name}</b><span class="mono">{w.days.map(k => DAY[k].slice(0, 3)).join(", ")} · {w.exercises.map(x => x.move).join(", ")}</span></span><span class="mono pn-meta">{w.sets} sets</span>{openW() === w.name ? <ChevronUp /> : <ChevronDown />}</button>
        <Show when={openW() === w.name}><div class="tp-lifts" ref={unfold}><For each={w.exercises}>{(x) => <div><span class="pn-one"><b>{x.move}</b> <span>· {x.variant}</span></span>
            <button class="pn-ib" data-small aria-label={`Fewer sets of ${x.exercise}`} disabled={x.sets <= 1} onClick={() => { haptic("select"); s.act("sets", { workout: w.name, exercise: x.exercise, to: x.sets - 1 }); }}><Minus /></button><span class="mono tp-n">{x.sets}</span>
            <button class="pn-ib" data-small aria-label={`More sets of ${x.exercise}`} disabled={x.sets >= d().mostSets} onClick={() => { haptic("select"); s.act("sets", { workout: w.name, exercise: x.exercise, to: x.sets + 1 }); }}><Plus /></button>
            <button class="pn-ib" data-small aria-label={`Remove ${x.exercise} from ${w.name}`} onClick={() => s.act("drop", { workout: w.name, exercise: x.exercise })}><X /></button></div>}</For>
          <button class="pn-row pn-quiet" onClick={() => s.act("addTo", { workout: w.name })}><span class="pn-lead"><Plus />Add exercise</span></button></div></Show></>}</For></section>
  </Full>;
}
