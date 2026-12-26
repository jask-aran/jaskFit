import { AddRow } from "../ui/kitchen";
import * as training from "../core/training";
import { screen } from "../ui/screen";
import { Button } from "@/components/ui/controls";
import { For, Show, createMemo } from "solid-js";
import { ChevronRight, Play, Search } from "lucide-solid";
import { addDays, dateKey } from "../domain/calendar";
import { fmtDur, fmtNum } from "../domain/training";
import { open, today } from "../app/nav";
import { Page } from "../ui/kit";
import { Btn, DropMenu, holdable } from "../ui/food";
import { line, linear, signed, type Pt } from "../ui/charts";
import "../ui/goal.css";
import "../workout/workout.css";

const day = (at: number) => {
  const k = dateKey(at), t = today();
  return k === t ? "Today" : k === addDays(t, -1) ? "Yesterday"
    : new Date(at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", ...(k.slice(0, 4) !== t.slice(0, 4) ? { year: "numeric" } : {}) });
};
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

// Workouts tab: an empty start, your templates, this week, how each lift is going, then every past workout, any of which
// starts again from its row. A template opens to be changed, like a recipe. Hold one, or a past workout, for its menu.
export default function Workouts() {
  const s = screen(training.workouts()), d = () => s.data;
  const num = (v: number, unit: string) => fmtNum(unit === "km" ? Math.round(v * 10) / 10 : Math.round(v)), over = (days: number) => days < 14 ? `${days} days` : `${Math.round(days / 7)} wk`;
  // One at a time: with a workout open there's nothing else to start. A press on it is never a hold on its row.
  const Start = (p: { name: string; go: () => void }) => <Show when={!d().running}><button class="pn-ib wo-go" aria-label={`Start ${p.name}`} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); p.go(); }}><Play fill="currentColor" stroke-width={0} /></button></Show>;
  return <Page title="Workouts" sub={`${d().week.reduce((n, x) => n + x.done, 0)} this week${d().sessionsPlanned ? ` · plan ${d().sessionsPlanned}` : ""}`} class="wo wo-tab"
    right={<Button variant="ghost" size="icon" aria-label="Exercises" onClick={() => open({ name: "exercise" })}><Search /></Button>}>
    <div class="full-pane pn-tab">
      <section class="pn-sec" data-live={d().running ? "" : undefined}>
        <Show when={d().running}>{(w) => <div class="wo-lead"><span class="lbl">In progress</span><h2>{w().name}</h2></div>}</Show>
        <div class="wo-foot" classList={{ "wo-empty": !!d().running }}><Btn small onClick={() => s.act("start", {})}>{d().running ? "Continue" : <><Play size={16} fill="currentColor" stroke-width={0} />Start empty</>}</Btn></div></section>
      <Show when={!d().running}><section class="pn-sec"><span class="lbl">Templates</span>
          <For each={d().templates} >{(p) => { const start = () => s.act("start", { template: p.id }), edit = () => open({ name: "template", templateId: p.id });
            return <DropMenu label={`${p.name} actions`} align="right" block items={() => [{ label: "Start", run: start }, { label: "Edit", run: edit }, { label: "Delete", danger: true, run: () => s.act("deleteTemplate", { template: p.id }) }]}
            trigger={(menu) => <div class="pn-row wo-past" role="button" tabindex="0" aria-label={p.name} {...holdable(menu, edit)}>
              <span class="wo-did"><span><b>{p.name}</b><span class="mono">{p.when || (p.lastAt ? day(p.lastAt) : "")}</span></span><Moves of={p.exercises} /></span><Start name={p.name} go={start} /></div>} />; }}</For>
          <AddRow onClick={() => open({ name: "template" })}>New template</AddRow></section></Show>
      <section class="pn-sec"><div class="pn-h"><span class="lbl">This week</span><button class="wo-plan" onClick={() => open({ name: "training" })}>{d().hasPlan ? "Training plan" : "Plan your training"}<ChevronRight /></button></div>
        <div class="wo-week"><For each={d().week}>{(x) => <span><i data-on={x.done ? "" : undefined} data-plan={x.planned ? "" : undefined} /><span class="mono">{x.day}</span></span>}</For></div></section>
      <Show when={d().strength.length}><section class="pn-sec"><div class="pn-h"><span class="lbl">Strength</span><span class="lbl">Est. 1RM</span></div>
        <For each={d().strength}>{(x) => { const c = () => x.change && Math.abs(x.change.by) >= (x.unit === "km" ? 0.05 : 0.5) ? x.change.by : 0;
          return <button class="pn-row wo-lift" aria-label={`${x.exercise} progress`} onClick={() => open({ name: "exercisePage", exercise: x.exercise })}>
            <span class="pn-two"><b>{x.move}</b><span class="wo-var">{x.variant}</span></span>
            <Trace pts={x.points} />
            <span class="wo-now"><b>{num(x.now, x.unit)}<small> {x.hold && x.unit === "reps" ? "sec" : x.unit}</small></b>
              <span class="mono" data-up={c() > 0 ? "" : undefined} data-down={c() < 0 ? "" : undefined}>{x.change ? `${c() ? signed(c(), x.unit === "km" || Math.abs(c()) < 10 ? 1 : 0) : "same"} · ${over(x.change.days)}` : ""}</span></span></button>; }}</For></section></Show>
      <section class="pn-sec"><span class="lbl">History</span>
        <For each={d().history} fallback={<div class="pn-row pn-quiet">No workouts yet</div>}>{(w) => { const again = () => s.act("again", { workout: w.id });
          return <DropMenu label={`${w.name} actions`} align="right" block
          items={() => [{ label: w.template ? "Update template" : "Save as template", run: () => s.act("saveAsTemplate", { workout: w.id }) }, { label: "Do again", run: again }]}
          trigger={(menu) => <div class="pn-row wo-past" role="button" tabindex="0" aria-label={`${w.name}, ${day(w.at)}`} {...holdable(menu, () => open({ name: "workout", workoutId: w.id }))}>
            <span class="wo-did"><span><b>{w.name}</b><span class="mono">{day(w.at)}</span></span><Moves of={w.did} />
              <span class="mono">{count(w.sets, "set")} · {fmtDur(w.activeMs)}</span></span>
            <Start name={`${w.name} again`} go={again} /></div>} />; }}</For></section>
    </div>
  </Page>;
}

// What a workout holds, a line for each movement.
function Moves(p: { of: { move: string; sets: number; pr?: boolean }[] }) {
  return <span class="wo-moves"><For each={p.of}>{(x) => <span><span>{x.sets}×</span>{x.move}<Show when={x.pr}><em>PR</em></Show></span>}</For></span>;
}

// An exercise's best over the last three months, by date, ending on where it is now.
function Trace(p: { pts: { at: number; v: number }[] }) {
  const W = 96, H = 32, pts = () => p.pts.filter(q => q.at >= Date.now() - 91 * 864e5);
  const at = createMemo(() => { const q = pts(); if (q.length < 2) return []; const vs = q.map(d => d.v), lo = Math.min(...vs), hi = Math.max(...vs), pad = Math.max(0, hi * 0.04 - (hi - lo)) / 2, x = linear(q[0].at, q.at(-1)!.at, 2, W - 4), y = linear(lo - pad, hi + pad, H - 4, 4); return q.map(d => [x(d.at), y(d.v)] as Pt); });
  return <svg class="wo-trace" viewBox={`0 0 ${W} ${H}`} aria-hidden="true"><Show when={at().length}><path d={line(at())} /><circle cx={at().at(-1)![0]} cy={at().at(-1)![1]} r={2.5} /></Show></svg>;
}
