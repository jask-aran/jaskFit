import { For, Show, createMemo, createSignal } from "solid-js";
import { state } from "../store/store";
import { catalog } from "../store/derived";
import { fmtNum, fmtPair } from "../domain/training";
import { byDay, prsIn, records, sessions, type PRKind, type Session } from "../domain/progress";
import { sameName } from "../domain/exercises";
import { workouts } from "../domain/workout";
import { dateKey } from "../domain/calendar";
import { back, open } from "../ctx";
import { musclesOf } from "../domain/catalog";
import { Figure, figureOf } from "../ui/Figure";
import { Full, Seg } from "../ui/kit";
import { twoPart } from "../workout/names";
import { line, linear, type Pt } from "../ui/charts";
import "../ui/trends.css";
import "../ui/goal.css";
import "../workout/workout.css";

const day = (at: number) => new Date(at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });
const short = (at: number) => new Date(at).toLocaleDateString("en-AU", { day: "numeric", month: "short", ...(new Date(at).getFullYear() === new Date().getFullYear() ? {} : { year: "2-digit" }) });
export const PR_LABEL: Record<PRKind, string> = { e1rm: "1RM", heaviest: "Weight", volume: "Volume", reps: "Reps", km: "Distance", min: "Time" };
type Measure = "e1rm" | "heaviest" | "volume" | "most" | "km" | "min";
const MEASURE: Record<Measure, { label: string; unit: string; dp: number }> = { e1rm: { label: "Est. 1RM", unit: "kg", dp: 1 }, heaviest: { label: "Heaviest", unit: "kg", dp: 1 }, volume: { label: "Volume", unit: "kg", dp: 0 }, most: { label: "Most reps", unit: "reps", dp: 0 }, km: { label: "Distance", unit: "km", dp: 1 }, min: { label: "Time", unit: "min", dp: 0 } };
const RANGES = [{ v: "30", label: "1M" }, { v: "91", label: "3M" }, { v: "182", label: "6M" }, { v: "365", label: "1Y" }] as const;

// A lift (Trends' "how is this lift moving?"): one measure over a range with its records marked, your bests, the
// heaviest weight at each rep count, then every session. A session opens its workout.
export default function ExercisePage(p: { exercise: string }) {
  const muscles = () => musclesOf(catalog().variant(p.exercise).movement);
  const list = createMemo(() => sessions(state.events, p.exercise));
  const days = createMemo(() => byDay(list())), rec = createMemo(() => records(days()));
  const cardio = () => catalog().variant(p.exercise).variant.tracks === "distance" || (list().length > 0 && list().every(s => s.e1rm === undefined && (s.km || s.min)));
  const [picked, setPicked] = createSignal<Measure>(), [range, setRange] = createSignal<typeof RANGES[number]["v"]>("91");
  const tracks = () => catalog().variant(p.exercise).variant.tracks, held = () => tracks() === "time";
  // With no weight to compare, a lift is its most reps, or its longest hold.
  const options = (): Measure[] => cardio() ? ["km", "min"] : held() || !list().some(s => s.e1rm) ? ["most"] : ["e1rm", "heaviest", "volume"];
  const measure = () => { const m = picked(); return m && options().includes(m) ? m : options()[0]; };
  const value = (s: Session) => s[measure()] || undefined, show = (n: number) => fmtNum(+n.toFixed(MEASURE[measure()].dp));
  const inRange = createMemo(() => { const from = Date.now() - +range() * 864e5; return days().filter(s => s.at >= from && value(s)); });
  const prDays = createMemo(() => new Set(workouts(state.events).filter(w => w.status === "completed" && prsIn(state.events, w).some(x => sameName(x.exercise, p.exercise))).map(w => dateKey(w.at))));
  const isPR = (s: Session) => prDays().has(dateKey(s.at));
  const now = () => inRange().at(-1), change = () => { const a = inRange()[0], b = now(); return a && b && a !== b ? value(b)! - value(a)! : undefined; };
  const label = () => held() ? "Longest hold" : MEASURE[measure()].label, units = () => held() ? "s" : MEASURE[measure()].unit;
  const top = () => { const m = measure(); if (m !== "most") return rec()[m]; const b = days().reduce<Session | undefined>((a, s) => (s.most ?? 0) > (a?.most ?? 0) ? s : a, undefined); return b && { value: b.most!, at: b.at }; };
  return <Full title={twoPart(p.exercise).move} sub={twoPart(p.exercise).variant} label={p.exercise} onBack={back} pane class="wo">
    <Show when={figureOf(p.exercise) || muscles().length}><section class="pn-sec"><Figure name={p.exercise} /><Show when={muscles().length}><div class="wo-tags"><For each={muscles()}>{(x, i) => <span data-main={i() ? undefined : ""}>{x}</span>}</For></div></Show></section></Show>
    <Show when={list().length} fallback={<section class="pn-sec"><span class="lbl">No sessions yet</span></section>}>
      <section class="pn-sec xp-hero">
        <Show when={options().length > 1} fallback={<span class="lbl">{label()}</span>}><Seg class="jf-fill" label="Measure" value={measure()} onChange={setPicked} options={options().map(v => ({ v, label: MEASURE[v].label }))} /></Show>
        <div><span class="goal-fig">{now() ? show(value(now()!)!) : "—"} <small>{units()}</small></span>
          <span class="mono pn-meta">{change() !== undefined ? `${change()! > 0 ? "+" : change()! < 0 ? "−" : "±"}${show(Math.abs(change()!))} since ${short(inRange()[0].at)}` : now() ? short(now()!.at) : "None in this range"}</span></div>
        <Show when={inRange().length > 2}><LiftChart points={inRange().map(s => ({ at: s.at, v: value(s)!, pr: isPR(s) }))} show={show} /></Show>
        <Seg class="jf-fill" label="Range" value={range()} onChange={setRange} options={[...RANGES]} />
      </section>
      <section class="pn-sec xp-recs"><div class="pn-tiles">
        <div class="pn-tile"><span class="lbl">{options().length > 1 ? "Best " : ""}{label()}</span><b class="mono">{top() ? show(top()!.value) : "—"} {units()}</b><span class="mono">{top() ? short(top()!.at) : ""}</span></div>
        <div class="pn-tile"><span class="lbl">PRs in range</span><b class="mono">{inRange().filter(isPR).length}</b></div></div></section>
      <Show when={!held() && rec().repMaxes.some(r => r.value > 0)}><section class="pn-sec"><span class="lbl">Heaviest weight for each rep count</span>
        <div class="pn-tiles" data-four><For each={rec().repMaxes}>{(r) => <div class="pn-tile"><span class="mono">{r.reps} {r.reps === 1 ? "rep" : "reps"}</span><b class="mono">{fmtNum(r.value)}</b><span class="mono">{short(r.at)}</span></div>}</For></div></section></Show>
      <section class="pn-sec"><span class="lbl">Sessions · {days().length}</span>
        <For each={[...days()].reverse()}>{(s) => <button class="pn-row" aria-label={`Session ${day(s.at)}`} onClick={() => open({ name: "workout", workoutId: s.workoutId })}>
          <span class="pn-two"><b>{day(s.at)}<Show when={isPR(s)}><em> PR</em></Show></b><span class="mono">{s.sets.filter(x => x.kind === "cardio" || !x.warmup).map(x => fmtPair(x, tracks()).replaceAll(" × ", "×")).join("  ")}</span></span>
          <span class="mono">{value(s) ? show(value(s)!) : "—"}</span></button>}</For></section>
    </Show>
  </Full>;
}

function LiftChart(p: { points: { at: number; v: number; pr: boolean }[]; show: (n: number) => string }) {
  const W = 330, H = 150, R = 290, B = 126;
  const c = createMemo(() => { const v = p.points.map(q => q.v), lo = Math.min(...v), hi = Math.max(...v), pad = (hi - lo || hi * 0.05) * 0.2;
    const x = linear(p.points[0].at, p.points.at(-1)!.at, 4, R - 8), y = linear(lo - pad, hi + pad, B, 10);
    return { pts: p.points.map(q => ({ ...q, p: [x(q.at), y(q.v)] as Pt })), ticks: [...new Map([hi, (hi + lo) / 2, lo].map(t => [p.show(t), t])).entries()].map(([s, t]) => ({ s, y: y(t) })) }; });
  return <svg class="tr-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Best each session">
    <For each={c().ticks}>{(t) => <><line class="g" x1="0" x2={R} y1={t.y} y2={t.y} /><text class="ax" x={R + 6} y={t.y + 3}>{t.s}</text></>}</For>
    <path class="s-line" d={line(c().pts.map(q => q.p))} />
    <For each={c().pts}>{(q) => <circle class={q.pr ? "pr" : "s-dot"} cx={q.p[0]} cy={q.p[1]} r={q.pr ? 3.5 : 2} />}</For>
    <text class="ax" x="0" y={H - 6}>{short(p.points[0].at)}</text><text class="ax" x={R} y={H - 6} text-anchor="end">{short(p.points.at(-1)!.at)}</text>
  </svg>;
}
