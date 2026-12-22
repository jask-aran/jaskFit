import { Thumb, keepFigures } from "../ui/Figure";
import { Button } from "@/components/ui/controls";
import { createEffect, For, Show, createMemo } from "solid-js";
import { ChevronRight, Play, Search } from "lucide-solid";
import { haptic } from "@/components/ui/haptics";
import { deletePreset, putPreset, state } from "../store/store";
import { activeGoal } from "../store/derived";
import { workouts } from "../domain/workout";
import { addDays, dateKey } from "../domain/calendar";
import { parseKey } from "../domain/calc";
import { fmtDur, fmtNum, presetFrom, working } from "../domain/training";
import { uid } from "../domain/id";
import { sameName } from "../domain/exercises";
import { open, today } from "../ctx";
import { Page, reportSaveError, toast } from "../ui/kit";
import { Btn, DropMenu, holdable } from "../ui/food";
import { Spark } from "../ui/Spark";
import { planOf } from "../workout/plan";
import { twoPart } from "../workout/names";
import { begin, current } from "../workout/start";
import type { Preset, Workout } from "../domain/types";
import { byDay, doneExercises, prCount, sessions } from "../domain/progress";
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

// Workouts tab: the workout to start leads, then the others you could, this week, your recent lifts and every past workout. The one in
// progress is the bar under the nav. Hold a saved or past workout for its menu.
export default function Workouts() {
  const done = createMemo(() => workouts(state.events).filter((w): w is Extract<Workout, { status: "completed" }> => w.status === "completed").sort((a, b) => b.at - a.at));
  const lastOf = (name: string) => done().find(w => sameName(w.name, name));
  // Do it again: your most recent workout of each name that has sets and isn't saved, up to four.
  const repeats = createMemo(() => {
    const seen: string[] = [];
    return done().filter(w => w.sets.length && !state.presets.some(p => sameName(p.name, w.name)) && !seen.some(n => sameName(n, w.name)) && seen.push(w.name)).slice(0, 4);
  });
  const prMap = createMemo(() => new Map(done().map(w => [w.id, prCount(state.events, w)])));
  const lifts = createMemo(() => doneExercises(state.events));
  const planDays = createMemo(() => state.presets.flatMap(p => p.days ?? []));
  // Planned workouts come first, the next one due at the top; then the rest by name.
  const due = (p: Preset) => dueIn(p, today());
  const when = (p: Preset) => p.days?.length ? `${due(p) ? p.days.map(d => WEEKDAY[d]).join(", ") : "Today"} · ` : "";
  const week = createMemo(() => { const t = today(), first = addDays(t, -((parseKey(t).getDay() + 6) % 7)); return ["M", "T", "W", "T", "F", "S", "S"].map((d, i) => { const k = addDays(first, i); return { d, plan: planDays().includes(i), n: done().filter(w => dateKey(w.at) === k).length }; }); });
  const planned = () => state.settings.training?.days.length ?? activeGoal(today())?.sessionsPerWeek;
  const exercises = (w: Workout) => new Set(w.sets.map(s => s.exercise.toLowerCase())).size;
  const last = (at?: number) => at === undefined ? "" : ` · last ${day(at).replace("Today", "today").replace("Yesterday", "yesterday")}`;
  // What leads: the saved workout due next, or else the last one you did. The rest are under it.
  const starts = createMemo<(Preset | Workout)[]>(() => [...[...state.presets].sort((a, b) => due(a) - due(b) || (lastOf(a.name)?.at ?? 0) - (lastOf(b.name)?.at ?? 0) || a.name.localeCompare(b.name)), ...repeats()]);
  const lead = () => starts()[0], others = () => starts().slice(1);
  const leadWhen = () => { const s = lead()!; return "exercises" in s && s.days?.length && !due(s) ? "Today" : `${"exercises" in s ? "Next" : "Do again"}${last(lastOf(s.name)?.at)}`; };
  const leadMoves = () => { const s = lead(); if (!s) return []; return [...new Set(("exercises" in s ? s.exercises : s.sets.map(x => x.exercise)).map(x => twoPart(typeof x === "string" ? x : x.name).move))]; };
  const go = () => { const w = current(); haptic("confirm"); if (w) open({ name: "workout", workoutId: w.id }); else begin(lead()); };
  const presetMenu = (p: Preset) => [{ label: "Start", run: () => { haptic("confirm"); begin(p); } }, { label: "Delete", danger: true, run: () => { deletePreset(p.id).catch(reportSaveError); } }];
  createEffect(() => keepFigures(lifts().map(x => x.name)));
  return <Page title="Workouts" sub={`${week().reduce((n, x) => n + x.n, 0)} this week${planned() ? ` · plan ${planned()}` : ""}`} class="wo wo-tab"
    right={<Button variant="ghost" size="icon" aria-label="Exercises" onClick={() => open({ name: "exercise" })}><Search /></Button>}>
    <div class="full-pane pn-tab">
      <section class="pn-sec wo-lead" data-live={current() ? "" : undefined}>
        <span class="lbl">{current() ? "In progress" : lead() ? leadWhen() : "Start"}</span>
        <Show when={current() ? undefined : lead()} fallback={<h2>{current()?.name ?? "New workout"}</h2>}>{(s) => { const about = (menu?: () => void) => <div {...(menu ? holdable(menu, go) : {})}><h2>{s().name}</h2><p>{leadMoves().join(", ")}</p></div>;
          return <Show when={"exercises" in s()} fallback={about()}><DropMenu label={`${s().name} actions`} block items={() => presetMenu(s() as Preset)} trigger={about} /></Show>; }}</Show>
        <div class="wo-foot"><Show when={lead() && !current()}><Btn small onClick={() => begin()}>Empty</Btn></Show>
          <Btn onClick={go}>{current() ? "Continue" : <><Play size={16} fill="currentColor" stroke-width={0} />Start workout</>}</Btn></div></section>
      <Show when={!current() && others().length}><section class="pn-sec"><span class="lbl">Or start</span>
        <For each={others()}>{(s) => { const row = (menu?: () => void) => <div class="pn-row" role="button" tabindex="0" aria-label={`Start ${s.name}${"exercises" in s ? "" : " again"}`} {...holdable(menu ?? (() => {}), () => { haptic("confirm"); begin(s); })}>
            <span class="pn-two"><b>{s.name}</b><span class="mono">{"exercises" in s ? `${when(s)}${count(s.exercises.length, "exercise")}${last(lastOf(s.name)?.at)}` : `${count(exercises(s), "exercise")}${last(s.at)}`}</span></span><Play fill="currentColor" stroke-width={0} /></div>;
          return "exercises" in s ? <DropMenu label={`${s.name} actions`} align="right" block items={() => presetMenu(s)} trigger={(menu) => row(menu)} /> : row(); }}</For></section></Show>
      <section class="pn-sec"><div class="pn-h"><span class="lbl">This week</span><button class="wo-plan" onClick={() => open({ name: "training" })}>{state.settings.training ? "Training plan" : "Plan your training"}<ChevronRight /></button></div>
        <div class="wo-week"><For each={week()}>{(x) => <span><i data-on={x.n ? "" : undefined} data-plan={x.plan ? "" : undefined} /><span class="mono">{x.d}</span></span>}</For></div></section>
      <Show when={lifts().length}><section class="pn-sec"><span class="lbl">Recent exercises</span>
        <For each={lifts().slice(0, 5)}>{(x) => {
          // Best each day (est. 1RM, or distance for cardio), oldest first: the line and the change since the first day.
          const pts = createMemo(() => byDay(sessions(state.events, x.name)).map(s => s.e1rm ?? s.km).filter((v): v is number => v !== undefined));
          const delta = () => { const p = pts(); return p.length > 1 ? Math.max(...p) - p[0] : 0; };
          return <button class="pn-row wo-mv" data-fig aria-label={`${x.name} progress`} onClick={() => open({ name: "exercisePage", exercise: x.name })}>
            <Thumb name={x.name} /><span class="pn-two"><b>{twoPart(x.name).move}</b><span class="wo-var">{twoPart(x.name).variant}</span></span>
            <span class="wo-mv-s"><Show when={pts().length > 1}><Spark values={pts()} /></Show></span>
            <span class="wo-mv-n mono"><b>{pts().length ? fmtNum(Math.max(...pts())) : "—"}<Show when={pts().length}><small> {sessions(state.events, x.name).some(s => s.e1rm) ? "kg" : "km"}</small></Show></b><Show when={delta() >= 0.5}><em>+{fmtNum(Math.round(delta()))}</em></Show></span></button>;
        }}</For></section></Show>
      <section class="pn-sec"><span class="lbl">History</span>
        <For each={done()} fallback={<div class="pn-row pn-quiet">No workouts yet</div>}>{(w) => <DropMenu label={`${w.name} actions`} align="right" block
          items={() => [{ label: state.presets.some(p => sameName(p.name, w.name)) ? "Update saved workout" : "Save as workout", run: () => save(w) }, { label: "Do again", run: () => { haptic("confirm"); begin(w); } }]}
          trigger={(menu) => <div class="pn-row" role="button" tabindex="0" aria-label={w.name} {...holdable(menu, () => open({ name: "workout", workoutId: w.id }))}>
            <span class="pn-two"><b>{w.name}</b><span class="mono">{day(w.at)} · {fmtDur(w.activeMs)} · {count(working(w).length, "set")}</span></span>
            <Show when={prMap().get(w.id)}>{(n) => <span class="mono wo-pr">{count(n(), "PR")}</span>}</Show></div>} />}</For></section>
    </div>
  </Page>;
}
