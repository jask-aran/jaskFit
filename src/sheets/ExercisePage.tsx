import * as core from "../core/training";
import { screen } from "../ui/screen";
import { For, Show, createMemo } from "solid-js";
import { fmtNum } from "../domain/training";
import { type PRKind } from "../domain/progress";
import { back, open } from "../app/nav";
import { Figure } from "../ui/Figure";
import { Full, Seg } from "../ui/kit";
import { line, linear, type Pt } from "../ui/charts";
import "../ui/trends.css";
import "../ui/goal.css";
import "../workout/workout.css";

const RANGES = [{ v: "30", label: "1M" }, { v: "91", label: "3M" }, { v: "182", label: "6M" }, { v: "365", label: "1Y" }] as const;
const day = (at: number) => new Date(at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });
const short = (at: number) => new Date(at).toLocaleDateString("en-AU", { day: "numeric", month: "short", ...(new Date(at).getFullYear() === new Date().getFullYear() ? {} : { year: "2-digit" }) });
export const PR_LABEL: Record<PRKind, string> = { e1rm: "1RM", heaviest: "Weight", volume: "Volume", reps: "Reps", km: "Distance", min: "Time" };

// A lift (Trends' "how is this lift moving?"): one measure over a range with its records marked, your bests, the
// heaviest weight at each rep count, then every session. A session opens its workout.
export default function ExercisePage(p: { exercise: string }) {
  const s = screen(core.exercisePage({ name: "exercisePage", ...p }), "points", "history"), d = () => s.data, points = () => s.line("points"), days = () => s.line("history"), change = () => d().change, top = () => d().best;
  const show = (n: number) => fmtNum(+n.toFixed(d().places));
  return <Full title={d().move} sub={d().variant} label={p.exercise} onBack={back} pane class="wo">
    <Show when={d().figure || d().muscles.length}><section class="pn-sec"><Figure name={p.exercise} figure={d().figure} /><Show when={d().muscles.length}><div class="wo-tags"><For each={d().muscles}>{(x, i) => <span data-main={i() ? undefined : ""}>{x}</span>}</For></div></Show></section></Show>
    <Show when={days().length} fallback={<section class="pn-sec"><span class="lbl">No sessions yet</span></section>}>
      <section class="pn-sec xp-hero">
        <Show when={d().measures.length > 1} fallback={<span class="lbl">{d().label}</span>}><Seg class="jf-fill" label="Measure" value={d().measure} onChange={(is) => s.act("measure", { is })} options={d().measures.map(m => ({ v: m.measure, label: m.name }))} /></Show>
        <div><span class="goal-fig">{d().now ? show(d().now!.value) : "—"} <small>{d().unit}</small></span>
          <span class="mono pn-meta">{change() !== null ? `${change()! > 0 ? "+" : change()! < 0 ? "−" : "±"}${show(Math.abs(change()!))} since ${short(points()[0].at)}` : d().now ? short(d().now!.at) : "None in this range"}</span></div>
        <Show when={points().length > 2}><LiftChart points={points().map(q => ({ at: q.at, v: q.value!, pr: q.record }))} show={show} /></Show>
        <Seg class="jf-fill" label="Range" value={d().range} onChange={(days) => s.act("range", { days })} options={[...RANGES]} />
      </section>
      <section class="pn-sec xp-recs"><div class="pn-tiles">
        <div class="pn-tile"><span class="lbl">{d().measures.length > 1 ? "Best " : ""}{d().label}</span><b class="mono">{top() ? show(top()!.value) : "—"} {d().unit}</b><span class="mono">{top() ? short(top()!.at) : ""}</span></div>
        <div class="pn-tile"><span class="lbl">PRs in range</span><b class="mono">{points().filter(q => q.record).length}</b></div></div></section>
      <Show when={d().repMaxes.some(r => r.kg > 0)}><section class="pn-sec"><span class="lbl">Heaviest weight for each rep count</span>
        <div class="pn-tiles" data-four><For each={d().repMaxes}>{(r) => <div class="pn-tile"><span class="mono">{r.reps} {r.reps === 1 ? "rep" : "reps"}</span><b class="mono">{fmtNum(r.kg)}</b><span class="mono">{short(r.at)}</span></div>}</For></div></section></Show>
      <section class="pn-sec"><span class="lbl">Sessions · {days().length}</span>
        <For each={days()}>{(q) => <button class="pn-row" aria-label={`Session ${day(q.at)}`} onClick={() => open({ name: "workout", workoutId: q.workout })}>
          <span class="pn-two"><b>{day(q.at)}<Show when={q.record}><em> PR</em></Show></b><span class="mono">{q.sets.map(x => x.reads.replaceAll(" × ", "×")).join("  ")}</span></span>
          <span class="mono">{q.value ? show(q.value) : "—"}</span></button>}</For></section>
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
