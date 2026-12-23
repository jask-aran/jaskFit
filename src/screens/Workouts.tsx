import { workoutsModel, save } from "../app/models/workouts";
import { state } from "../app/log";
import { Button } from "@/components/ui/controls";
import { For, Show, createMemo } from "solid-js";
import { ChevronRight, Play, Search } from "lucide-solid";
import { addDays, dateKey } from "../domain/calendar";
import { fmtDur, working } from "../domain/training";
import { sameName } from "../domain/exercises";
import { open, today } from "../app/nav";
import { Page } from "../ui/kit";
import { Btn, DropMenu, holdable } from "../ui/food";
import { line, linear, signed, type Pt } from "../ui/charts";
import { twoPart } from "../app/names";
import { current } from "../app/start";
import type { Preset, Workout } from "../domain/types";
import "../ui/goal.css";
import "../workout/workout.css";

const day = (at: number) => {
  const k = dateKey(at), t = today();
  return k === t ? "Today" : k === addDays(t, -1) ? "Yesterday"
    : new Date(at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", ...(k.slice(0, 4) !== t.slice(0, 4) ? { year: "numeric" } : {}) });
};
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

// Workouts tab: your templates and an empty start, this week, how each lift is going, then every past workout, any of which
// starts again from its row. Hold a template or a past workout for its menu.
export default function Workouts() {
  const { done, lastOf, prMap, when, week, planned, templates, moves, did, go, again, presetMenu, lifts, num, over } = workoutsModel();
  // One at a time: with a workout open there's nothing else to start. A press on it is never a hold on its row.
  const Start = (p: { name: string; from: Preset | Workout }) => <Show when={!current()}><button class="pn-ib wo-go" aria-label={`Start ${p.name}`} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); again(p.from); }}><Play fill="currentColor" stroke-width={0} /></button></Show>;
  return <Page title="Workouts" sub={`${week().reduce((n, x) => n + x.n, 0)} this week${planned() ? ` · plan ${planned()}` : ""}`} class="wo wo-tab"
    right={<Button variant="ghost" size="icon" aria-label="Exercises" onClick={() => open({ name: "exercise" })}><Search /></Button>}>
    <div class="full-pane pn-tab">
      <section class="pn-sec" data-live={current() ? "" : undefined}>
        <Show when={current()} fallback={<><span class="lbl">Templates</span>
          <For each={templates()} fallback={<div class="pn-row pn-quiet">No templates yet</div>}>{(p) => <DropMenu label={`${p.name} actions`} align="right" block items={() => presetMenu(p)}
            trigger={(menu) => <div class="pn-row wo-past" role="button" tabindex="0" aria-label={p.name} {...holdable(menu, menu)}>
              <span class="wo-did"><span><b>{p.name}</b><span class="mono">{when(p) || (lastOf(p.name) ? day(lastOf(p.name)!.at) : "")}</span></span><span>{moves(p.exercises.map(x => ({ name: x.name, sets: x.sets.length })))}</span></span><Start name={p.name} from={p} /></div>} />}</For></>}>
          {(w) => <div class="wo-lead"><span class="lbl">In progress</span><h2>{w().name}</h2></div>}</Show>
        <div class="wo-foot wo-empty"><Btn onClick={go}>{current() ? "Continue" : <><Play size={16} fill="currentColor" stroke-width={0} />Start empty</>}</Btn></div></section>
      <section class="pn-sec"><div class="pn-h"><span class="lbl">This week</span><button class="wo-plan" onClick={() => open({ name: "training" })}>{state.settings.training ? "Training plan" : "Plan your training"}<ChevronRight /></button></div>
        <div class="wo-week"><For each={week()}>{(x) => <span><i data-on={x.n ? "" : undefined} data-plan={x.plan ? "" : undefined} /><span class="mono">{x.d}</span></span>}</For></div></section>
      <Show when={lifts().length}><section class="pn-sec"><div class="pn-h"><span class="lbl">Strength</span><span class="lbl">Est. 1RM</span></div>
        <For each={lifts()}>{(x) => { const c = () => x.change && Math.abs(x.change.by) >= (x.unit === "km" ? 0.05 : 0.5) ? x.change.by : 0;
          return <button class="pn-row wo-lift" aria-label={`${x.name} progress`} onClick={() => open({ name: "exercisePage", exercise: x.name })}>
            <span class="pn-two"><b>{twoPart(x.name).move}</b><span class="wo-var">{twoPart(x.name).variant}</span></span>
            <Trace pts={x.pts} />
            <span class="wo-now"><b>{num(x.now, x.unit)}<small> {x.held && x.unit === "reps" ? "sec" : x.unit}</small></b>
              <span class="mono" data-up={c() > 0 ? "" : undefined} data-down={c() < 0 ? "" : undefined}>{x.change ? `${c() ? signed(c(), x.unit === "km" || Math.abs(c()) < 10 ? 1 : 0) : "same"} · ${over(x.change.days)}` : ""}</span></span></button>; }}</For></section></Show>
      <section class="pn-sec"><span class="lbl">History</span>
        <For each={done()} fallback={<div class="pn-row pn-quiet">No workouts yet</div>}>{(w) => <DropMenu label={`${w.name} actions`} align="right" block
          items={() => [{ label: state.presets.some(p => sameName(p.name, w.name)) ? "Update template" : "Save as template", run: () => save(w) }, { label: "Do again", run: () => again(w) }]}
          trigger={(menu) => <div class="pn-row wo-past" role="button" tabindex="0" aria-label={`${w.name}, ${day(w.at)}`} {...holdable(menu, () => open({ name: "workout", workoutId: w.id }))}>
            <span class="wo-did"><span><b>{w.name}</b><span class="mono">{day(w.at)}</span></span><span>{did(w)}</span>
              <span class="mono">{count(working(w).length, "set")} · {fmtDur(w.activeMs)}<Show when={prMap().get(w.id)}>{(n) => <span class="wo-pr"> · {count(n(), "PR")}</span>}</Show></span></span><Start name={`${w.name} again`} from={w} /></div>} />}</For></section>
    </div>
  </Page>;
}

// An exercise's best over the last three months, by date, ending on where it is now.
function Trace(p: { pts: { at: number; v: number }[] }) {
  const W = 96, H = 32, pts = () => p.pts.filter(q => q.at >= Date.now() - 91 * 864e5);
  const at = createMemo(() => { const q = pts(); if (q.length < 2) return []; const vs = q.map(d => d.v), lo = Math.min(...vs), hi = Math.max(...vs), pad = Math.max(0, hi * 0.04 - (hi - lo)) / 2, x = linear(q[0].at, q.at(-1)!.at, 2, W - 4), y = linear(lo - pad, hi + pad, H - 4, 4); return q.map(d => [x(d.at), y(d.v)] as Pt); });
  return <svg class="wo-trace" viewBox={`0 0 ${W} ${H}`} aria-hidden="true"><Show when={at().length}><path d={line(at())} /><circle cx={at().at(-1)![0]} cy={at().at(-1)![1]} r={2.5} /></Show></svg>;
}
