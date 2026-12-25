import * as core from "../core/training";
import { screen } from "../ui/screen";
import { For, Show, createMemo, createSignal } from "solid-js";
import { fmtNum } from "../domain/training";
import { type PRKind } from "../domain/progress";
import { back, open } from "../app/nav";
import { Figure, Muscles } from "../ui/Figure";
import { Full, Seg } from "../ui/kit";
import { area, line, linear, ticks, type Pt } from "../ui/charts";
import "../ui/trends.css";
import "../ui/goal.css";
import "../workout/workout.css";

const RANGES = [{ v: "30", label: "1M" }, { v: "91", label: "3M" }, { v: "182", label: "6M" }, { v: "365", label: "1Y" }] as const;
const day = (at: number) => new Date(at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });
const short = (at: number) => new Date(at).toLocaleDateString("en-AU", { day: "numeric", month: "short", ...(new Date(at).getFullYear() === new Date().getFullYear() ? {} : { year: "2-digit" }) });
export const PR_LABEL: Record<PRKind, string> = { e1rm: "1RM", heaviest: "Weight", volume: "Volume", reps: "Reps", km: "Distance", min: "Time" };

// A lift (Trends' "how is this lift moving?"): where it stands, how it got there on one chart, its records, then
// every session. A finger on the chart reads any session; a session in the list opens its workout.
export default function ExercisePage(p: { exercise: string }) {
  const s = screen(core.exercisePage({ name: "exercisePage", ...p }), "points", "history"), d = () => s.data, points = () => s.line("points"), days = () => s.line("history");
  const show = (n: number) => fmtNum(+n.toFixed(d().places)), signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "\u2212" : "\u00b1"}${show(Math.abs(n))}`;
  const [at, setAt] = createSignal<number>(), [all, setAll] = createSignal(false);
  // The session under the finger, else the latest in the range.
  const read = () => points().find(q => q.at === at()) ?? points().at(-1);
  const sets = (q: { sets: { reads: string }[] }) => q.sets.map(x => x.reads).join("  \u00b7  ");
  const value = () => read()?.value ?? d().now?.value;
  const note = () => {
    const q = read(); if (!q) return d().now ? short(d().now!.at) : "None in this range";
    if (at() !== undefined) { const h = days().find(x => x.at === q.at); return `${day(q.at)}${h ? ` \u00b7 ${sets(h)}` : ""}`; }
    return d().change !== null ? `${signed(d().change!)} ${d().unit} since ${short(points()[0].at)}` : short(q.at);
  };
  const prs = () => points().filter(q => q.record).length;
  // What a session moved by, against the one before it.
  const step = (i: number) => { const a = days()[i].value, b = days().slice(i + 1).find(x => x.value)?.value; return a && b ? +(a - b).toFixed(d().places) : 0; };
  const reps = (n: number) => `${n} ${n === 1 ? "rep" : "reps"}`;
  return <Full title={d().move} sub={d().variant} label={p.exercise} onBack={back} pane class="wo">
    <Show when={d().figure || d().muscles.length}><section class="pn-sec"><Figure name={p.exercise} figure={d().figure} /><Muscles muscles={d().muscles} /></section></Show>
    <Show when={days().length} fallback={<section class="pn-sec"><span class="lbl">No sessions yet</span></section>}>
      <section class="pn-sec xp-hero">
        <Show when={d().measures.length > 1}><Seg class="jf-fill" label="Measure" value={d().measure} onChange={(is) => { setAt(undefined); s.act("measure", { is }); }} options={d().measures.map(m => ({ v: m.measure, label: m.name }))} /></Show>
        <div class="xp-now">
          <Show when={d().measures.length < 2}><span class="lbl">{d().label}</span></Show>
          <span class="goal-fig">{value() !== undefined ? show(value()!) : "\u2014"} <small>{d().unit}</small></span>
          <div class="pn-h"><span class="pn-meta">{note()}</span><Show when={prs() && at() === undefined}><span class="pn-meta xp-pr">{prs()} {prs() === 1 ? "PR" : "PRs"}</span></Show></div></div>
        <Show when={points().length}><LiftChart points={points().map(q => ({ at: q.at, v: q.value!, pr: q.record }))} show={show} places={d().places} picked={at()} onPick={setAt} /></Show>
        <Seg class="jf-fill" label="Range" value={d().range} onChange={(days) => { setAt(undefined); s.act("range", { days }); }} options={[...RANGES]} />
      </section>
      <section class="pn-sec"><span class="lbl">Records</span>
        <dl class="xp-recs">
          <Show when={d().best}>{(b) => <><dt>Best {d().label.toLowerCase().replace("1rm", "1RM")}</dt><dd>{short(b().at)}</dd><dd>{show(b().value)} {d().unit}</dd></>}</Show>
          <For each={d().repMaxes.filter(r => r.kg > 0)}>{(r) => <><dt>{reps(r.reps!)}</dt><dd>{short(r.at)}</dd><dd>{fmtNum(r.kg)} kg</dd></>}</For>
        </dl></section>
      <section class="pn-sec"><div class="pn-h"><span class="lbl">History · {days().length}</span><span class="lbl">{d().label}</span></div>
        <For each={all() ? days() : days().slice(0, SHOWN)}>{(q, i) => <button class="pn-row xp-row" aria-label={`Session ${day(q.at)}`} onClick={() => open({ name: "workout", workoutId: q.workout })}>
          <span class="pn-two"><b>{day(q.at)}<Show when={q.record}><em> PR</em></Show></b><span class="xp-sets">{sets(q)}</span></span>
          <span class="xp-val"><b>{q.value ? `${show(q.value)} ${d().unit}` : "\u2014"}</b><Show when={step(i())}><span data-up={step(i()) > 0 ? "" : undefined}>{signed(step(i()))}</span></Show></span></button>}</For>
        <Show when={!all() && days().length > SHOWN}><button class="wo-more" onClick={() => setAll(true)}>Show all {days().length}</button></Show></section>
    </Show>
  </Full>;
}
const SHOWN = 8;

// Every session in the range on one scale, from the first to the latest. Records are the larger green points.
function LiftChart(p: { points: { at: number; v: number; pr: boolean }[]; show: (n: number) => string; places: number; picked?: number; onPick: (at: number | undefined) => void }) {
  const W = 336, H = 184, L = 4, R = W - 40, T = 10, B = 158;
  const c = createMemo(() => {
    const v = p.points.map(q => q.v), least = p.places ? 2.5 : 100, lo = Math.min(...v), hi = Math.max(...v), flat = hi - lo < least;
    const marks = ticks(flat ? lo - least : lo, flat ? hi + least : hi, least, 4), y = linear(marks[0], marks.at(-1)!, B, T);
    const first = p.points[0].at, last = p.points.at(-1)!.at, x = last > first ? linear(first, last, L, R) : () => (L + R) / 2;
    const pts = p.points.map(q => ({ ...q, p: [x(q.at), y(q.v)] as Pt }));
    const dates = last > first ? [{ x: L, at: first, to: "start" }, ...(p.points.length > 2 ? [{ x: (L + R) / 2, at: (first + last) / 2, to: "middle" }] : []), { x: R, at: last, to: "end" }] : [{ x: (L + R) / 2, at: first, to: "middle" }];
    return { pts, dates, marks: marks.map(m => ({ s: p.show(m), y: y(m) })) };
  });
  const on = () => c().pts.find(q => q.at === p.picked);
  const pick = (e: PointerEvent) => { const box = (e.currentTarget as Element).getBoundingClientRect(), x = (e.clientX - box.left) / box.width * W;
    p.onPick(c().pts.reduce((a, q) => Math.abs(q.p[0] - x) < Math.abs(a.p[0] - x) ? q : a).at); };
  return <svg class="tr-svg xp-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Every session in the range" data-mobile-swipe-ignore
    onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); pick(e); }} onPointerMove={(e) => { if (e.buttons || e.pointerType === "mouse") pick(e); }}
    onPointerUp={(e) => { if (e.pointerType !== "mouse") p.onPick(undefined); }} onPointerCancel={() => p.onPick(undefined)} onPointerLeave={() => p.onPick(undefined)}>
    <For each={c().marks}>{(m) => <><line class="g" x1={L} x2={R} y1={m.y} y2={m.y} /><text class="ax" x={R + 8} y={m.y + 3.5}>{m.s}</text></>}</For>
    <Show when={c().pts.length > 1}><path class="s-band" d={area(c().pts.map(q => q.p), [[c().pts[0].p[0], B], [c().pts.at(-1)!.p[0], B]])} /><path class="s-line" d={line(c().pts.map(q => q.p))} /></Show>
    <Show when={on()}>{(q) => <line class="cursor" x1={q().p[0]} x2={q().p[0]} y1={T} y2={B} />}</Show>
    <For each={c().pts}>{(q) => <circle class={q.pr ? "pr" : "s-dot"} cx={q.p[0]} cy={q.p[1]} r={(q.pr ? 4 : 2.5) + (q.at === p.picked ? 2 : 0)} />}</For>
    <For each={c().dates}>{(t) => <text class="ax" x={t.x} y={H - 6} text-anchor={t.to as "start" | "middle" | "end"}>{short(t.at)}</text>}</For>
  </svg>;
}
