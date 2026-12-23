import { sure } from "../ui/sure";
import { Button } from "@/components/ui/controls";
import { For, Show, createMemo } from "solid-js";
import { ChevronRight, Play, Search } from "lucide-solid";
import { haptic } from "@/components/ui/haptics";
import { deletePreset, putPreset, state } from "../store/store";
import { activeGoal, catalog } from "../store/derived";
import { workouts } from "../domain/workout";
import { addDays, dateKey } from "../domain/calendar";
import { parseKey } from "../domain/calc";
import { fmtDur, fmtNum, presetFrom, working } from "../domain/training";
import { uid } from "../domain/id";
import { sameName } from "../domain/exercises";
import { open, today } from "../ctx";
import { Page, reportSaveError, toast } from "../ui/kit";
import { Btn, DropMenu, holdable } from "../ui/food";
import { line, linear, signed, type Pt } from "../ui/charts";
import { planOf } from "../workout/plan";
import { twoPart } from "../workout/names";
import { begin, current } from "../workout/start";
import type { Preset, Workout } from "../domain/types";
import { byDay, doneExercises, lately, prCount, sessions } from "../domain/progress";
import { dueIn } from "../domain/quick";
import "../ui/goal.css";
import "../workout/workout.css";

const day = (at: number) => {
  const k = dateKey(at), t = today();
  return k === t ? "Today" : k === addDays(t, -1) ? "Yesterday"
    : new Date(at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", ...(k.slice(0, 4) !== t.slice(0, 4) ? { year: "numeric" } : {}) });
};
const WEEKDAY = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const save = (w: Workout) => {
  const same = state.presets.find(p => sameName(p.name, w.name));
  putPreset({ ...presetFrom(w, planOf(w.id), same?.id ?? uid()), ...(same?.days ? { days: same.days } : {}), ...(same?.plan ? { plan: true as const } : {}) }).then(() => toast(same ? `Updated ${w.name}` : `Saved ${w.name}`)).catch(reportSaveError);
};

// Workouts tab: your templates and an empty start, this week, how each lift is going, then every past workout, any of which
// starts again from its row. Hold a template or a past workout for its menu.
export default function Workouts() {
  const done = createMemo(() => workouts(state.events).filter((w): w is Extract<Workout, { status: "completed" }> => w.status === "completed").sort((a, b) => b.at - a.at));
  const lastOf = (name: string) => done().find(w => sameName(w.name, name));
  const prMap = createMemo(() => new Map(done().map(w => [w.id, prCount(state.events, w)])));
  const planDays = createMemo(() => state.presets.flatMap(p => p.days ?? []));
  const due = (p: Preset) => dueIn(p, today());
  const when = (p: Preset) => p.days?.length ? due(p) ? p.days.map(d => WEEKDAY[d]).join(", ") : "Today" : "";
  const week = createMemo(() => { const t = today(), first = addDays(t, -((parseKey(t).getDay() + 6) % 7)); return ["M", "T", "W", "T", "F", "S", "S"].map((d, i) => { const k = addDays(first, i); return { d, plan: planDays().includes(i), n: done().filter(w => dateKey(w.at) === k).length }; }); });
  const planned = () => state.settings.training?.days.length ?? activeGoal(today())?.sessionsPerWeek;
  // The next one due first, then the one you've left longest.
  const templates = createMemo(() => [...state.presets].sort((a, b) => due(a) - due(b) || (lastOf(a.name)?.at ?? 0) - (lastOf(b.name)?.at ?? 0) || a.name.localeCompare(b.name)));
  // What was done, as sets of each exercise in order: "3 × Bench press".
  const moves = (xs: { name: string; sets: number }[]) => { const m = new Map<string, number>(); for (const x of xs) { const k = twoPart(x.name).move; m.set(k, (m.get(k) ?? 0) + x.sets); } return [...m].map(([k, n]) => `${n} × ${k}`).join(", "); };
  const did = (w: Workout) => moves(working(w).map(s => ({ name: s.exercise, sets: 1 })));
  const go = () => { const w = current(); haptic("confirm"); if (w) open({ name: "workout", workoutId: w.id }); else begin(); };
  const again = (from: Preset | Workout) => { haptic("confirm"); begin(from); };
  const presetMenu = (p: Preset) => [{ label: "Start", run: () => again(p) }, { label: "Delete", danger: true, run: () => { void sure(`Delete the ${p.name} template?`, "Delete").then(yes => yes ? deletePreset(p.id).then(() => toast(`Deleted ${p.name}`, () => putPreset(p))) : undefined).catch(reportSaveError); } }];
  // One at a time: with a workout open there's nothing else to start. A press on it is never a hold on its row.
  const Start = (p: { name: string; from: Preset | Workout }) => <Show when={!current()}><button class="pn-ib wo-go" aria-label={`Start ${p.name}`} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); again(p.from); }}><Play fill="currentColor" stroke-width={0} /></button></Show>;
  const lifts = createMemo(() => doneExercises(state.events).slice(0, 6).flatMap(x => { const l = lately(byDay(sessions(state.events, x.name))); return l ? [{ name: x.name, held: catalog().variant(x.name).variant.tracks === "time", ...l }] : []; }));
  const num = (v: number, unit: string) => fmtNum(unit === "km" ? Math.round(v * 10) / 10 : Math.round(v)), over = (d: number) => d < 14 ? `${d} days` : `${Math.round(d / 7)} wk`;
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
