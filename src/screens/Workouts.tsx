import { For, Show, createMemo, createSignal, onCleanup } from "solid-js";
import { Play, Pause } from "lucide-solid";
import { haptic } from "@/components/ui/haptics";
import { state } from "../store/store";
import { activeDuration, workouts } from "../domain/workout";
import { addDays, dateKey } from "../domain/calendar";
import { best, blockName, exerciseOrder, rowsFor, fmtClock, fmtDur, fmtNum, fmtSet, volume, working } from "../domain/training";
import { sameName } from "../domain/exercises";
import { open, today } from "../ctx";
import { Page } from "../ui/kit";
import { Section } from "../ui/food";
import { planOf } from "../workout/plan";
import { begin, current } from "../workout/start";
import type { Workout } from "../domain/types";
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

// Workouts tab: the workout you're in (or a way to start one), past workouts to do again, and the history.
export default function Workouts() {
  const [now, setNow] = createSignal(Date.now());
  const tick = setInterval(() => setNow(Date.now()), 1000); onCleanup(() => clearInterval(tick));
  const done = createMemo(() => workouts(state.events).filter((w): w is Extract<Workout, { status: "completed" }> => w.status === "completed").sort((a, b) => b.at - a.at));
  const week = createMemo(() => { const from = addDays(today(), -6); return done().filter(w => dateKey(w.at) >= from).length; });
  // Do it again: your most recent workout of each name that has sets, up to four.
  const repeats = createMemo(() => {
    const seen: string[] = [];
    return done().filter(w => w.sets.length && !seen.some(n => sameName(n, w.name)) && seen.push(w.name)).slice(0, 4);
  });
  return <Page title="Workouts" sub={week() ? `${week()} in the last 7 days` : undefined}>
    <Show when={current()} fallback={<div class="wo-start"><button class="ui-frost" onClick={() => { haptic("confirm"); begin(); }}><Play size={18} />Start a workout</button></div>}>
      {(w) => <div class="flist"><button class="frow jf-row wo-live" role="button" onClick={() => open({ name: "workout", workoutId: w().id })} aria-label={`Open ${w().name}`}>
        <span class="wo-dot" data-paused={w().status === "paused" ? "" : undefined}>{w().status === "paused" ? <Pause size={14} /> : null}</span>
        <div class="frow-n"><div>{w().name}</div><small>{w().status === "paused" ? "Paused" : "In progress"} · {summary(w()) || "No sets yet"}</small></div>
        <b class="wo-clock">{fmtClock(activeDuration(w(), now()))}</b>
      </button></div>}
    </Show>
    <Show when={repeats().length}>
      <div class="fpad"><Section>Do again</Section></div>
      <div class="flist"><For each={repeats()}>{(w) => <button class="frow jf-row" role="button" onClick={() => { haptic("confirm"); begin(w); }} aria-label={`Start ${w.name} again`}>
        <div class="frow-n"><div>{w.name}</div><small>{summary(w)}</small></div><span class="frow-a">{day(w.at)}</span>
      </button>}</For></div>
    </Show>
    <div class="fpad"><Section>{done().length ? `History · ${done().length}` : "History"}</Section></div>
    <div class="flist" style={{ "padding-bottom": "calc(var(--size-5xl) + var(--safe-b))" }}>
      <For each={done()} fallback={<div class="af2-empty">Your finished workouts show up here.</div>}>{(w) =>
        <button class="jf-row wo-card" onClick={() => open({ name: "workout", workoutId: w.id })} aria-label={w.name}>
          <div class="wo-card-h"><b>{w.name}</b><span>{day(w.at)}</span></div>
          <For each={lines(w)}>{(l) => <div class="wo-card-l"><span>{l.n} × {l.name}</span><span class="mono">{l.best}</span></div>}</For>
          <div class="wo-card-f mono"><span>{fmtDur(w.activeMs)}</span><Show when={volume(w)}><span>{fmtNum(Math.round(volume(w)))} kg</span></Show></div>
        </button>}</For>
    </div>
  </Page>;
}
