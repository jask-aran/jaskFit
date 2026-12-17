import { For, Show, createMemo, createUniqueId } from "solid-js";
import { state } from "../store/store";
import { equipLabel, findExercise, partLabel } from "../domain/exercises";
import { fmtNum, fmtSet } from "../domain/training";
import { byDay, prsIn, records, sessions, type PRKind, type Session } from "../domain/progress";
import { workouts } from "../domain/workout";
import { dateKey } from "../domain/calendar";
import { back, open } from "../ctx";
import { Bar, Section } from "../ui/food";
import type { WorkoutSet } from "../domain/types";
import "../workout/workout.css";

const date = (at: number) => new Date(at).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "2-digit" });
export const PR_LABEL: Record<PRKind, string> = { e1rm: "1RM", heaviest: "Weight", volume: "Volume", reps: "Reps", km: "Distance", min: "Time" };

// The exercise page: what this exercise is, your records (PRs), a chart of your best each session, and every
// session you've done it in, newest first, with the PRs that session set.
export default function ExercisePage(p: { exercise: string }) {
  const def = () => findExercise(p.exercise);
  const list = createMemo(() => sessions(state.events, p.exercise));
  // Records count a day as one session, as the history shows it.
  const rec = createMemo(() => records(byDay(list())));
  const cardio = () => !!def()?.cardio || (list().length > 0 && list().every(s => s.e1rm === undefined && (s.km || s.min)));
  const prs = createMemo(() => {
    const byId = new Map(workouts(state.events).map(w => [w.id, w]));
    return new Map(list().map(s => { const w = byId.get(s.workoutId); return [s.workoutId, w ? prsIn(state.events, w).find(x => x.exercise.toLowerCase() === p.exercise.toLowerCase())?.kinds ?? [] : []]; }));
  });
  const days = createMemo(() => byDay(list()));
  const dayPR = (s: Session) => list().some(x => dateKey(x.at) === dateKey(s.at) && (prs().get(x.workoutId) ?? []).length);
  const point = (s: Session) => cardio() ? (s.km ?? s.min) : s.e1rm;
  const heroValue = () => cardio() ? (rec().km ?? rec().min)?.value : rec().e1rm?.value;
  // How far the best has come: the record against the first session's best.
  const gain = () => { const first = list().find(point), h = heroValue(); return first && h && h - point(first)! > 0.5 ? h - point(first)! : undefined; };

  return <div class="full fmeal wo" role="dialog" aria-label={p.exercise}>
    <Bar onBack={back} />
    <div class="wo-head">
      <div class="wo-title">
        <div class="wo-when">{def() ? `${partLabel(def()!.part)} · ${equipLabel(def()!.equip)}` : "Your own"}</div>
        <h1>{p.exercise}</h1>
      </div>
    </div>
    <div class="fscroll" style={{ "padding-top": "var(--space-xl)" }}><div class="flist" style={{ "padding-bottom": "calc(var(--space-3xl) + var(--safe-b))" }}>
      <Show when={list().length} fallback={<div class="af2-empty">No sessions yet.</div>}>
        <div class="xp-hero">
          <div class="xp-big">
            <span class="xp-k">{cardio() ? "Longest" : "Est. 1RM"}</span>
            <div><b>{fmtNum(Math.round(heroValue() ?? 0))}</b><small>{cardio() ? (rec().km ? "km" : "min") : "kg"}</small></div>
            <Show when={gain()}><span class="xp-gain">+{fmtNum(Math.round(gain()!))} since {date(list()[0].at)}</span></Show>
          </div>
          <Show when={!cardio()}><div class="xp-side">
            <div><b>{rec().heaviest ? fmtNum(rec().heaviest!.value) : "–"}</b><span>Heaviest kg</span></div>
            <div><b>{rec().volume ? fmtNum(Math.round(rec().volume!.value)) : "–"}</b><span>Best volume</span></div>
          </div></Show>
        </div>
        <Show when={days().filter(point).length > 1}><Chart values={days().filter(point).map(s => ({ at: s.at, v: point(s)! }))} /></Show>
        <Show when={rec().repMaxes.length}>
          <Section>Rep records</Section>
          <div class="xp-reps" data-mobile-swipe-ignore data-bleed><For each={rec().repMaxes}>{(r) => <div class="xp-tile">
            <span>{r.reps} {r.reps === 1 ? "rep" : "reps"}</span><b>{fmtNum(r.value)}<small>kg</small></b>
          </div>}</For></div>
        </Show>
        <Section>History · {days().length}</Section>
        <For each={[...days()].reverse()}>{(s) =>
          <div class="jf-row xp-day" role="button" tabindex="0" aria-label={`Session ${date(s.at)}`} onClick={() => open({ name: "workout", workoutId: s.workoutId })}>
            <div class="xp-day-h">
              <b>{date(s.at)}</b>
              <Show when={dayPR(s)}><span class="wo-best">PR</span></Show>
              <span class="xp-day-sum">{s.sets.length} {s.sets.length === 1 ? "set" : "sets"}{s.volume ? ` · ${fmtNum(Math.round(s.volume))} kg` : ""}</span>
            </div>
            <div class="xp-runs"><For each={runs(s.sets)}>{(r) => <span class="xp-run" data-warm={r.warm ? "" : undefined}>{r.label}<Show when={r.n > 1}><small>×{r.n}</small></Show></span>}</For></div>
          </div>}</For>
      </Show>
    </div></div>
  </div>;
}

// Repeated sets collapse: 60 kg × 8 three times in a row is one chip, ×3.
function runs(sets: readonly WorkoutSet[]) {
  const out: { label: string; n: number; warm: boolean }[] = [];
  for (const x of sets) {
    const label = fmtSet(x), warm = x.kind === "strength" && !!x.warmup, last = out.at(-1);
    if (last && last.label === label && last.warm === warm) last.n++; else out.push({ label, n: 1, warm });
  }
  return out;
}

// Best per session over time: a line through each session, the last one marked.
function Chart(p: { values: { at: number; v: number }[] }) {
  const W = 320, H = 80, PAD = 6;
  const pts = () => {
    const v = p.values, lo = Math.min(...v.map(x => x.v)), hi = Math.max(...v.map(x => x.v)), t0 = v[0].at, t1 = v.at(-1)!.at;
    return v.map(x => [PAD + (t1 > t0 ? (x.at - t0) / (t1 - t0) : 0.5) * (W - 2 * PAD), H - PAD - (hi > lo ? (x.v - lo) / (hi - lo) : 0.7) * (H - 2 * PAD)] as const);
  };
  const hi = () => Math.max(...p.values.map(x => x.v)), lo = () => Math.min(...p.values.map(x => x.v));
  const fade = createUniqueId();
  return <div class="xp-chart">
    <div class="xp-axis"><span>{fmtNum(Math.round(hi()))}</span><span>{hi() > lo() ? fmtNum(Math.round(lo())) : ""}</span></div>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Best each session" preserveAspectRatio="none">
      <defs><linearGradient id={fade} x1="0" y1="0" x2="0" y2="1"><stop offset="0" /><stop offset="1" /></linearGradient></defs>
      <polygon fill={`url(#${fade})`} points={`${pts()[0][0]},${H} ${pts().map(q => q.join(",")).join(" ")} ${pts().at(-1)![0]},${H}`} />
      <polyline points={pts().map(q => q.join(",")).join(" ")} />
    </svg>
    <div class="xp-dates"><span>{date(p.values[0].at)}</span><span>{date(p.values.at(-1)!.at)}</span></div>
  </div>;
}
