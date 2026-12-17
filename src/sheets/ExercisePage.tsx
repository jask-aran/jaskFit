import { For, Show, createMemo } from "solid-js";
import { state } from "../store/store";
import { equipLabel, findExercise, partLabel } from "../domain/exercises";
import { fmtNum, fmtSet } from "../domain/training";
import { prsIn, records, sessions, type PRKind, type Session } from "../domain/progress";
import { workouts } from "../domain/workout";
import { back, open } from "../ctx";
import { Bar, Section } from "../ui/food";
import "../workout/workout.css";

const date = (at: number) => new Date(at).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "2-digit" });
export const PR_LABEL: Record<PRKind, string> = { e1rm: "1RM", heaviest: "Weight", volume: "Volume", reps: "Reps", km: "Distance", min: "Time" };

// The exercise page: what this exercise is, your records (PRs), a chart of your best each session, and every
// session you've done it in, newest first, with the PRs that session set.
export default function ExercisePage(p: { exercise: string }) {
  const def = () => findExercise(p.exercise);
  const list = createMemo(() => sessions(state.events, p.exercise));
  const rec = createMemo(() => records(list()));
  const cardio = () => !!def()?.cardio || (list().length > 0 && list().every(s => s.e1rm === undefined && (s.km || s.min)));
  const prs = createMemo(() => {
    const byId = new Map(workouts(state.events).map(w => [w.id, w]));
    return new Map(list().map(s => { const w = byId.get(s.workoutId); return [s.workoutId, w ? prsIn(state.events, w).find(x => x.exercise.toLowerCase() === p.exercise.toLowerCase())?.kinds ?? [] : []]; }));
  });
  const point = (s: Session) => cardio() ? (s.km ?? s.min) : s.e1rm;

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
        <div class="xp-recs">
          <Show when={!cardio()} fallback={<>
            <div><b>{rec().km ? fmtNum(rec().km!.value) : "–"}</b><span>Longest km</span></div>
            <div><b>{rec().min ? fmtNum(Math.round(rec().min!.value)) : "–"}</b><span>Longest min</span></div>
          </>}>
            <div><b>{rec().e1rm ? fmtNum(Math.round(rec().e1rm!.value)) : "–"}</b><span>Est. 1RM kg</span></div>
            <div><b>{rec().heaviest ? fmtNum(rec().heaviest!.value) : "–"}</b><span>Heaviest kg</span></div>
            <div><b>{rec().volume ? fmtNum(Math.round(rec().volume!.value)) : "–"}</b><span>Best volume</span></div>
          </Show>
        </div>
        <Show when={list().filter(point).length > 1}><Chart values={list().filter(point).map(s => ({ at: s.at, v: point(s)! }))} /></Show>
        <Show when={rec().repMaxes.length}>
          <Section>Rep records</Section>
          <For each={rec().repMaxes}>{(r) => <div class="xp-rep">
            <span>{r.reps} {r.reps === 1 ? "rep" : "reps"}</span><b class="mono">{fmtNum(r.value)} kg</b><span>{date(r.at)}</span>
          </div>}</For>
        </Show>
        <Section>History · {list().length}</Section>
        <For each={[...list()].reverse()}>{(s) =>
          <div class="jf-row wo-card" role="button" tabindex="0" aria-label={`Session ${date(s.at)}`} onClick={() => open({ name: "workout", workoutId: s.workoutId })}>
            <div class="wo-card-h"><b>{date(s.at)}</b>
              <span class="xp-prs"><For each={prs().get(s.workoutId) ?? []}>{(k) => <span class="wo-best">{PR_LABEL[k]} PR</span>}</For></span></div>
            <For each={s.sets}>{(x, i) => <div class="wo-card-l"><span>{i() + 1}{x.kind === "strength" && x.warmup ? " · warm-up" : ""}</span><span class="mono">{fmtSet(x)}</span></div>}</For>
          </div>}</For>
      </Show>
    </div></div>
  </div>;
}

// Best per session over time: a line through each session, the last one marked.
function Chart(p: { values: { at: number; v: number }[] }) {
  const W = 320, H = 80, PAD = 6;
  const pts = () => {
    const v = p.values, lo = Math.min(...v.map(x => x.v)), hi = Math.max(...v.map(x => x.v)), t0 = v[0].at, t1 = v.at(-1)!.at;
    return v.map(x => [PAD + (t1 > t0 ? (x.at - t0) / (t1 - t0) : 0.5) * (W - 2 * PAD), H - PAD - (hi > lo ? (x.v - lo) / (hi - lo) : 0.5) * (H - 2 * PAD)] as const);
  };
  const hi = () => Math.max(...p.values.map(x => x.v)), lo = () => Math.min(...p.values.map(x => x.v));
  return <div class="xp-chart">
    <div class="xp-axis"><span>{fmtNum(Math.round(hi()))}</span><span>{hi() > lo() ? fmtNum(Math.round(lo())) : ""}</span></div>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Best each session" preserveAspectRatio="none">
      <polyline points={pts().map(q => q.join(",")).join(" ")} />
    </svg>
    <div class="xp-dates"><span>{date(p.values[0].at)}</span><span>{date(p.values.at(-1)!.at)}</span></div>
  </div>;
}
