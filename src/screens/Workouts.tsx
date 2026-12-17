import { For, Show, createMemo, createSignal, onCleanup } from "solid-js";
import { Play, Pause } from "lucide-solid";
import { haptic } from "@/components/ui/haptics";
import { deletePreset, putPreset, state } from "../store/store";
import { activeDuration, workouts } from "../domain/workout";
import { addDays, dateKey } from "../domain/calendar";
import { best, blockName, exerciseOrder, presetFrom, rowsFor, fmtClock, fmtDur, fmtNum, fmtSet, volume, working } from "../domain/training";
import { uid } from "../domain/id";
import { sameName } from "../domain/exercises";
import { open, today } from "../ctx";
import { Page, reportSaveError, toast } from "../ui/kit";
import { DropMenu, Section, holdable } from "../ui/food";
import { planOf } from "../workout/plan";
import { begin, current } from "../workout/start";
import type { Preset, Workout } from "../domain/types";
import { doneExercises, prCount, records, sessions } from "../domain/progress";
import "../workout/workout.css";

const day = (at: number) => {
  const k = dateKey(at), t = today();
  return k === t ? "Today" : k === addDays(t, -1) ? "Yesterday"
    : new Date(at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", ...(k.slice(0, 4) !== t.slice(0, 4) ? { year: "numeric" } : {}) });
};
export const summary = (w: Workout) => {
  const ex = [...new Set(exerciseOrder(w, planOf(w.id)).map(blockName))].filter(n => w.sets.some(s => sameName(s.exercise, n)));
  const v = volume(w);
  return [`${working(w).length} set${working(w).length === 1 ? "" : "s"}`, v ? `${fmtNum(Math.round(v))} kg` : "", ex.length ? ex.slice(0, 3).join(", ") + (ex.length > 3 ? ` +${ex.length - 3}` : "") : ""].filter(Boolean).join(" · ");
};

// History, as Strong lays it out: each exercise as "sets × name" with its best set, then time and volume.
const lines = (w: Workout) => exerciseOrder(w, planOf(w.id)).map(key => {
  const ids = new Set(rowsFor(w, planOf(w.id), key).map(r => r.id)), name = blockName(key);
  const sets = working(w).filter(s => ids.has(s.id)), top = best(sets), last = sets.at(-1);
  return { name, n: sets.length, best: top ? fmtSet(top) : last ? fmtSet(last) : "" };
}).filter(l => l.n);

const presetLine = (p: Preset) => {
  const n = p.exercises.length;
  return `${n} exercise${n === 1 ? "" : "s"} · ` + p.exercises.slice(0, 3).map(e => e.name).join(", ") + (n > 3 ? ` +${n - 3}` : "");
};
// Near the bottom of the screen a held row's menu opens above it.
const low = (el?: HTMLElement) => !!el && el.getBoundingClientRect().bottom > innerHeight * 0.6;
const save = (w: Workout) => {
  const same = state.presets.find(p => sameName(p.name, w.name));
  putPreset(presetFrom(w, planOf(w.id), same?.id ?? uid())).then(() => toast(same ? `Updated ${w.name}` : `Saved ${w.name}`)).catch(reportSaveError);
};

// Workouts tab: the workout you're in (or a way to start one), past workouts to do again, and the history.
export default function Workouts() {
  const [now, setNow] = createSignal(Date.now());
  const tick = setInterval(() => setNow(Date.now()), 1000); onCleanup(() => clearInterval(tick));
  const done = createMemo(() => workouts(state.events).filter((w): w is Extract<Workout, { status: "completed" }> => w.status === "completed").sort((a, b) => b.at - a.at));
  const week = createMemo(() => { const from = addDays(today(), -6); return done().filter(w => dateKey(w.at) >= from).length; });
  // Do it again: your most recent workout of each name that has sets, up to four.
  const repeats = createMemo(() => {
    const seen: string[] = [];
    return done().filter(w => w.sets.length && !state.presets.some(p => sameName(p.name, w.name)) && !seen.some(n => sameName(n, w.name)) && seen.push(w.name)).slice(0, 4);
  });
  const prMap = createMemo(() => new Map(done().map(w => [w.id, prCount(state.events, w)])));
  const lifts = createMemo(() => doneExercises(state.events).slice(0, 6));
  return <Page title="Workouts" sub={week() ? `${week()} in the last 7 days` : undefined}>
    <Show when={current()} fallback={<div class="wo-start"><button class="ui-frost" onClick={() => { haptic("confirm"); begin(); }}><Play size={18} />Start a workout</button></div>}>
      {(w) => <div class="flist"><button class="frow jf-row wo-live" role="button" onClick={() => open({ name: "workout", workoutId: w().id })} aria-label={`Open ${w().name}`}>
        <span class="wo-dot" data-paused={w().status === "paused" ? "" : undefined}>{w().status === "paused" ? <Pause size={14} /> : null}</span>
        <div class="frow-n"><div>{w().name}</div><small>{w().status === "paused" ? "Paused" : "In progress"} · {summary(w()) || "No sets yet"}</small></div>
        <b class="wo-clock">{fmtClock(activeDuration(w(), now()))}</b>
      </button></div>}
    </Show>
    <Show when={state.presets.length}>
      <div class="fpad"><Section>Saved workouts</Section></div>
      <div class="flist"><For each={[...state.presets].sort((a, b) => a.name.localeCompare(b.name))}>{(p) => {
        let el: HTMLElement | undefined;
        return <DropMenu label={`${p.name} actions`} align="right" block up={() => low(el)}
          items={() => [{ label: "Start", run: () => { haptic("confirm"); begin(p); } }, { label: "Delete", danger: true, run: () => deletePreset(p.id).catch(reportSaveError) }]}
          trigger={(open) => <div ref={(x) => (el = x)} class="frow jf-row" role="button" tabindex="0" aria-label={`Start ${p.name}`}
            {...holdable(open, () => { haptic("confirm"); begin(p); })}>
            <div class="frow-n"><div>{p.name}</div><small>{presetLine(p)}</small></div>
          </div>} />;
      }}</For></div>
    </Show>
    <Show when={repeats().length}>
      <div class="fpad"><Section>Do again</Section></div>
      <div class="flist"><For each={repeats()}>{(w) => <button class="frow jf-row" role="button" onClick={() => { haptic("confirm"); begin(w); }} aria-label={`Start ${w.name} again`}>
        <div class="frow-n"><div>{w.name}</div><small>{summary(w)}</small></div><span class="frow-a">{day(w.at)}</span>
      </button>}</For></div>
    </Show>
    <Show when={lifts().length}>
      <div class="fpad"><Section>Exercises</Section></div>
      <div class="flist"><For each={lifts()}>{(x) => {
        const r = () => records(sessions(state.events, x.name));
        return <div class="frow jf-row" role="button" tabindex="0" aria-label={`${x.name} progress`} onClick={() => open({ name: "exercisePage", exercise: x.name })}>
          <div class="frow-n"><div>{x.name}</div><small>{day(x.at)}</small></div>
          <span class="frow-a mono">{r().e1rm ? `${fmtNum(Math.round(r().e1rm!.value))} kg 1RM` : r().km ? `${fmtNum(r().km!.value)} km` : ""}</span>
        </div>;
      }}</For></div>
    </Show>
    <div class="fpad"><Section>{done().length ? `History · ${done().length}` : "History"}</Section></div>
    <div class="flist" style={{ "padding-bottom": "calc(var(--size-5xl) + var(--safe-b))" }}>
      <For each={done()} fallback={<div class="af2-empty">Your finished workouts show up here.</div>}>{(w) => {
        let el: HTMLElement | undefined;
        const saved = () => state.presets.some(p => sameName(p.name, w.name));
        return <DropMenu label={`${w.name} actions`} align="right" block up={() => low(el)}
          items={() => [{ label: saved() ? "Update saved workout" : "Save as workout", run: () => save(w) }, { label: "Do again", run: () => { haptic("confirm"); begin(w); } }]}
          trigger={(openMenu) =>
        <div ref={(x) => (el = x)} class="jf-row wo-card" role="button" tabindex="0" aria-label={w.name} {...holdable(openMenu, () => open({ name: "workout", workoutId: w.id }))}>
          <div class="wo-card-h"><b>{w.name}</b><span>{day(w.at)}</span></div>
          <For each={lines(w)}>{(l) => <div class="wo-card-l"><span>{l.n} × {l.name}</span><span class="mono">{l.best}</span></div>}</For>
          <div class="wo-card-f mono"><span>{fmtDur(w.activeMs)}</span><Show when={volume(w)}><span>{fmtNum(Math.round(volume(w)))} kg</span></Show><Show when={prMap().get(w.id)}>{(n) => <span class="wo-best">{n()} PR{n() === 1 ? "" : "s"}</span>}</Show></div>
        </div>} />;
      }}</For>
    </div>
  </Page>;
}
