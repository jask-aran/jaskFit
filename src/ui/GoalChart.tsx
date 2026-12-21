import { For, Show, createMemo } from "solid-js";
import { addDays, dateKey, daysBetween, parseKey } from "../domain/calc";

// A goal's projection: weight from now to the end, kg on the left, months along the bottom. The time axis is held at
// least as long as the goal takes at 0.5%/wk, so slowing the pace visibly pushes the end right; after the goal the
// line carries on flat at the target.
// curve, when given, is the planned weight by day from the start (a constant percent a week curves); otherwise a line.
export default function GoalChart(p: { kg0: number; end: number; weeks: number; safeWeeks: number; byDate: boolean; from: string; curve?: (day: number) => number }) {
  const W = 322, H = 128, L = 34, R = 8, T = 14, B = 20;
  const c = createMemo(() => {
    const span = Math.ceil(Math.max(p.weeks, p.safeWeeks, 4) * 1.08) * 7;
    const lo = Math.min(p.kg0, p.end) - 0.6, hi = Math.max(p.kg0, p.end) + 0.6;
    const t0 = parseKey(p.from).getTime();
    const x = (d: number) => L + d / span * (W - L - R), y = (v: number) => T + (hi - v) / (hi - lo) * (H - T - B);
    const months: { x: number; l: string }[] = []; const d = new Date(t0); d.setDate(1);
    for (let i = 0; i < 40; i++) { d.setMonth(d.getMonth() + 1); const dd = daysBetween(p.from, dateKey(d)); if (dd > span) break; months.push({ x: x(dd), l: d.toLocaleDateString("en-AU", { month: "short" }) }); }
    const step = months.length > 6 ? Math.ceil(months.length / 6) : 1;
    const dGoal = p.weeks * 7;
    return { x, y, span, dGoal, months: months.filter((_, i) => i % step === 0), ticks: [...new Set([hi - 0.6, (hi + lo) / 2, lo + 0.6].map((v) => Math.round(v * 10) / 10))],
      endLabel: parseKey(addDays(p.from, Math.round(dGoal))).toLocaleDateString("en-AU", { day: "numeric", month: "short" }) };
  });
  return <svg class="gl2-proj" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Projected weight over time">
    <For each={c().ticks}>{(v) => <><line x1={L} x2={W - R} y1={c().y(v)} y2={c().y(v)} class="gl2-grid" /><text x={L - 6} y={c().y(v) + 3.5} class="gl2-ax" text-anchor="end">{v.toFixed(1)}</text></>}</For>
    <For each={c().months}>{(mo) => <><line x1={mo.x} x2={mo.x} y1={H - B} y2={H - B + 4} class="gl2-grid" /><text x={mo.x} y={H - 5} class="gl2-ax" text-anchor="middle">{mo.l}</text></>}</For>
    <line x1={L} x2={W - R} y1={H - B} y2={H - B} class="gl2-axis" />
    <polyline class="gl2-line" points={p.curve
      ? Array.from({ length: 25 }, (_, i) => { const d = Math.min(c().dGoal, c().span) * i / 24; return `${c().x(d).toFixed(1)},${c().y(p.curve!(d)).toFixed(1)}`; }).join(" ")
      : `${c().x(0)},${c().y(p.kg0)} ${c().x(Math.min(c().dGoal, c().span))},${c().y(p.end)}`} />
    <Show when={p.byDate}>
      <line class="gl2-after" x1={c().x(c().dGoal)} x2={c().x(c().span)} y1={c().y(p.end)} y2={c().y(p.end)} />
      <circle cx={c().x(c().dGoal)} cy={c().y(p.end)} r="3.5" class="gl2-pt" />
      <text x={Math.min(c().x(c().dGoal), W - 40)} y={c().y(p.end) - 8} class="gl2-lab" text-anchor="middle">{c().endLabel}</text>
    </Show>
    <circle cx={c().x(0)} cy={c().y(p.kg0)} r="3" class="gl2-pt" />
  </svg>;
}
