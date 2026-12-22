import { For, Show, createMemo } from "solid-js";
import { fmtK, line, linear, nice, signed, dateScale, type Pt } from "./charts";
import { PHASE, dayOf, goalSeries, phase, planLine } from "../store/goalPeriods";
import { toU, unit } from "../ctx";
import { strengthLine, type Span } from "../domain/periods";
import { daysBetween } from "../domain/calendar";

// Goals over time: weight with each plan dashed behind it, the week's eating against budget, and strength against its
// target. Each goal is a band with its phase; tapping one opens it.
export default function GoalTimeline(p: { spans: Span[]; from: string; to: string; bands?: boolean; strength?: boolean; onPick?: (s: Span) => void }) {
  const W = 340, R = 300, T1 = 24, B1 = 100, T2 = 132, B2 = 186, T3 = 218, B3 = 262;
  const bottom = () => p.strength ? B3 : B2, H = () => bottom() + 20;
  const x = createMemo(() => dateScale(p.from, p.to, 0, R)), at = (d: string) => x()(d < p.from ? p.from : d > p.to ? p.to : d);
  const s = createMemo(() => goalSeries(p.from, p.to)), plans = createMemo(() => p.spans.map(q => planLine(q)));
  const w = createMemo(() => { const v = [...s().trend.map(q => q.kg), ...plans().flat().map(q => q.kg)].filter((n): n is number => n !== undefined); const n = nice(Math.min(...v), Math.max(...v), 1, 0.2); return { ...n, y: linear(n.lo, n.hi, B1, T1) }; });
  const e = createMemo(() => { const r = Math.ceil(Math.max(200, ...s().weeks.map(q => Math.abs(q.v ?? 0))) / 100) * 100; return { r, y: linear(-r, r, B2, T2) }; });
  const i = createMemo(() => { const v = s().index.map(q => q.v), n = nice(Math.min(97, ...v), Math.max(103, ...v), 2); return { ...n, y: linear(n.lo, n.hi, B3, T3) }; });
  const step = () => R / Math.max(1, s().weeks.length);
  // The newest goal's strength target, in the index's own terms (100 is that goal's start).
  const target = () => { const q = p.spans.at(-1); return q && q.status === "active" ? { x: at(q.g.from), l: strengthLine(q.g.strength, phase(q.g), daysBetween(q.g.from, p.to) / 30.44) } : undefined; };
  return <svg class="tr-svg" viewBox={`0 0 ${W} ${H()}`} role="img" aria-label="Weight, eating against budget and strength across your goals">
    <Show when={p.bands}><For each={p.spans}>{(q, k) => { const a = () => at(q.g.from), b = () => at(q.to), name = () => PHASE[phase(q.g)];
      return <g class="gt-band" data-now={q.status === "active" ? "" : undefined} onClick={() => p.onPick?.(q)}><rect x={a()} y={2} width={Math.max(1, b() - a())} height={bottom() - 2} /><Show when={k() && a() > 0}><line x1={a()} x2={a()} y1={2} y2={bottom()} /></Show>
        <Show when={b() - Math.max(a(), 74) > name().length * 6.5 + 6}><text class="lane" x={b() - 4} y={12} text-anchor="end">{name()}</text></Show></g>; }}</For></Show>
    <text class="lane" x={0} y={T1 - 12}>Weight · kg</text>
    <For each={[w().hi, w().lo]}>{(v) => <><line class="g" x1={0} x2={R} y1={w().y(v)} y2={w().y(v)} /><text class="ax" x={R + 6} y={w().y(v) + 3}>{v}</text></>}</For>
    <For each={plans()}>{(q) => <path class="plan" d={line(q.map(d => [at(d.date), w().y(d.kg)] as Pt))} />}</For>
    <path class="w-line" d={line(s().trend.map(d => d.kg === undefined ? undefined : [at(d.date), w().y(d.kg)] as Pt))} />
    <text class="lane" x={0} y={T2 - 10}>{p.bands ? "Eaten" : "Weekly average"} vs budget · {unit()}/day</text>
    <For each={[e().r, 0, -e().r]}>{(v) => <><line class={v ? "g" : "plan"} x1={0} x2={R} y1={e().y(v)} y2={e().y(v)} /><text class="ax" x={R + 6} y={e().y(v) + 3}>{v ? `${v > 0 ? "+" : "−"}${fmtK(toU(Math.abs(v)))}` : "budget"}</text></>}</For>
    <For each={s().weeks}>{(q, k) => <Show when={q.v !== undefined}><rect class="e-bar" x={(k() + 0.2) * step()} width={step() * 0.6} y={e().y(Math.max(0, q.v!))} height={Math.max(1, Math.abs(e().y(q.v!) - e().y(0)))} /></Show>}</For>
    <Show when={p.strength}>
      <text class="lane" x={0} y={T3 - 10}>Strength index</text>
      <For each={[i().hi, i().lo]}>{(v) => <><line class="g" x1={0} x2={R} y1={i().y(v)} y2={i().y(v)} /><text class="ax" x={R + 6} y={i().y(v) + 3}>{v}</text></>}</For>
      <Show when={target()?.l}><rect class="s-band" x={target()!.x} width={Math.max(0, R - target()!.x)} y={i().y(Math.min(i().hi, target()!.l!.hi))} height={Math.max(0, i().y(Math.max(i().lo, target()!.l!.lo)) - i().y(Math.min(i().hi, target()!.l!.hi)))} /></Show>
      <path class="s-line" d={line(s().index.map(d => [at(d.date), i().y(d.v)] as Pt))} />
    </Show>
    <text class="ax" x={0} y={H() - 5}>{dayOf(p.from)}</text><text class="ax" x={R} y={H() - 5} text-anchor="end">{p.spans.at(-1)?.status === "active" ? "Today" : dayOf(p.to)}</text>
  </svg>;
}
export const kgChange = (r: { startKg?: number; outcome: { endKg?: number } }) => r.startKg !== undefined && r.outcome.endKg !== undefined ? `${signed(r.outcome.endKg - r.startKg)} kg` : "—";
