import { For, Show, createMemo } from "solid-js";
import { daysBetween, parseKey, addDays, dateKey } from "../domain/calc";
import { area, line, linear, nice, type Pt } from "./charts";

type At = { date: string; v: number };
/** One measure on the shared run of days. In every lane a solid line is what you did, dots are single days, grey dashes
    are the plan, a dotted line in the lane's colour is what's ahead, and the soft band is its likely range. */
export type Lane = {
  name: string; tone: string; value: string; unit?: string; /** What it's meant to be, beside the figure. */ aim?: string; note?: string; warn?: boolean;
  you: (At | undefined)[]; dots?: At[]; plan?: At[]; ahead?: At[]; range?: { date: string; lo: number; hi: number }[];
  /** A second line it's read against, the gap to it shaded: what you burn, under what you eat. */
  against?: { name: string; pts: At[] };
  /** Where it's heading: the figure at the far end. */
  goal?: At & { label: string };
  /** span: the least the scale covers, so a small wobble looks small. */
  h: number; step: number; span?: number; fmt: (v: number) => string;
};
/** Weight, eating and strength stacked on one run of days, past and ahead, for Trends and for planning a goal. */
export function PlanChart(p: { from: string; today: string; to?: string; lanes: Lane[]; label: string; cursor?: string; share?: number; onPick?: (date: string | undefined) => void }) {
  const W = 340, L = 2, R = 36, right = W - R;
  const past = () => Math.max(1, daysBetween(p.from, p.today)), next = () => p.to && p.to > p.today ? daysBetween(p.today, p.to) : 0;
  const now = () => next() ? L + (right - L) * (p.share ?? Math.max(0.56, past() / (past() + next()))) : right;
  const x = (d: string) => d <= p.today ? L + Math.max(0, daysBetween(p.from, d)) / past() * (now() - L) : now() + daysBetween(p.today, d) / Math.max(1, next()) * (right - now());
  const short = (k: string) => parseKey(k).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
  // The dates marked: each side of today at its own spacing, since the past is drawn wider than what's ahead. Weeks back
  // from today, or months, whichever is the closest set whose names fit; every line has its date under it.
  const marks = (a: string, b: string) => {
    const wide = Math.abs(x(b) - x(a)) / Math.max(1, daysBetween(a, b));
    for (const n of [7, 14]) if (n * wide >= 46) { const back = a === p.from, out: { x: number; l: string }[] = [];
      for (let k = n; k < daysBetween(a, b); k += n) { const d = back ? addDays(b, -k) : addDays(a, k); out.push({ x: x(d), l: short(d) }); } return out; }
    const n = [1, 2, 3, 6].find(m => m * 30 * wide >= 28) ?? 12, out: { x: number; l: string }[] = [], d = parseKey(a); d.setDate(1);
    for (d.setMonth(d.getMonth() + 1); dateKey(d) < b; d.setMonth(d.getMonth() + 1)) if (d.getMonth() % n === 0) out.push({ x: x(dateKey(d)), l: d.toLocaleDateString("en-AU", { month: "short" }) });
    return out;
  };
  const days = createMemo(() => [...marks(p.from, p.today), ...(next() ? marks(p.today, p.to!) : [])].filter(m => { const half = m.l.length * 3 + 4;
    return m.x - half > L + 38 && Math.abs(m.x - now()) > half + (next() ? 16 : 32) && (!next() || m.x + half < W - 38); }));
  const pick = (e: PointerEvent) => { if (!p.onPick) return; const b = (e.currentTarget as HTMLElement).getBoundingClientRect(), f = ((e.clientX - b.left) / b.width * W - L) / (now() - L); p.onPick(addDays(p.from, Math.round(Math.max(0, Math.min(1, f)) * past()))); };
  const Dates = () => <svg class="tr-svg pc-days" viewBox={`0 0 ${W} 14`} aria-hidden="true"><text class="ax" x={L} y={10}>{short(p.from)}</text>
      <For each={days()}>{(m) => <text class="ax" x={m.x} y={10} text-anchor="middle">{m.l}</text>}</For>
      <text class="ax" data-now x={now()} y={10} text-anchor={next() ? "middle" : "end"}>{p.today === dateKey(Date.now()) ? "Today" : short(p.today)}</text><Show when={next()}><text class="ax" x={W} y={10} text-anchor="end">{short(p.to!)}</text></Show></svg>;
  return <div class="pc" role="img" aria-label={p.label} onPointerDown={(e) => { if (p.onPick) { e.currentTarget.setPointerCapture(e.pointerId); pick(e); } }} onPointerMove={(e) => { if (e.buttons || e.pointerType === "mouse") pick(e); }}
    onPointerUp={(e) => { if (e.pointerType !== "mouse") p.onPick?.(undefined); }} onPointerLeave={() => p.onPick?.(undefined)}>
    <For each={p.lanes}>{(l) => {
      const all = () => [...l.you, ...(l.dots ?? []), ...(l.plan ?? []), ...(l.ahead ?? []), ...(l.against?.pts ?? []), l.goal].filter((q): q is At => !!q).map(q => q.v).concat((l.range ?? []).flatMap(q => [q.lo, q.hi]));
      const s = createMemo(() => { const v = all(), lo = Math.min(...v), hi = Math.max(...v), more = Math.max(0, (l.span ?? 0) - (hi - lo)) / 2; return v.length ? nice(lo - more, hi + more, l.step) : { lo: 0, hi: l.step }; }), T = 8, B = () => l.h - 8;
      const y = (v: number) => linear(s().lo, s().hi, B(), T)(v), pts = (q: (At | undefined)[]) => q.map(d => d && [x(d.date), y(d.v)] as Pt), last = () => l.you.filter((q): q is At => !!q).at(-1);
      // The figure at the far end sits in the margin with the scale's own, which step aside for it.
      const clear = (v: number) => !l.goal || Math.abs(y(v) - y(l.goal.v)) > 11;
      return <div class="pc-lane" style={{ "--tone": l.tone }}><div class="pc-head"><span>{l.name}</span><b>{l.value}<Show when={l.unit}><small> {l.unit}</small></Show></b><Show when={l.aim}><i>{l.aim}</i></Show><em data-warn={l.warn ? "" : undefined}>{l.note}</em></div>
        {/* With nothing to draw yet, a lane is its heading. */}
        <Show when={all().length}><svg class="tr-svg" viewBox={`0 0 ${W} ${l.h}`} aria-hidden="true">
          <For each={days()}>{(m) => <line class="pc-month" x1={m.x} x2={m.x} y1={T} y2={B()} />}</For>
          <For each={[s().hi, s().lo]}>{(v) => <><line class="g" x1={L} x2={right} y1={y(v)} y2={y(v)} /><Show when={clear(v)}><text class="ax" x={right + 6} y={y(v) + 3.5}>{l.fmt(v)}</text></Show></>}</For>
          <Show when={next()}><line class="today" x1={now()} x2={now()} y1={0} y2={l.h} /></Show>
          <Show when={l.range?.length}><path class="pc-range" d={area(l.range!.map(q => [x(q.date), y(q.hi)] as Pt), l.range!.map(q => [x(q.date), y(q.lo)] as Pt))} /></Show>
          <Show when={l.against}>{(a) => <><path class="pc-range" d={area(pts(l.ahead ?? []) as Pt[], pts(a().pts) as Pt[])} /><path class="pc-against" d={line(pts(a().pts))} /><Show when={a().pts.at(-1)}>{(q) => <text class="pc-end" data-against x={right + 6} y={y(q().v) + 3.5}>{l.fmt(q().v)}</text>}</Show></>}</Show>
          <Show when={l.plan}><path class="plan" d={line(pts(l.plan!))} /></Show>
          <For each={l.dots}>{(d) => <circle class="pc-dot" cx={x(d.date)} cy={y(d.v)} r={1.7} />}</For>
          <Show when={l.ahead}><path class="pc-ahead" d={line(pts(l.ahead!))} /></Show>
          <path class="pc-you" d={line(pts(l.you))} />
          <Show when={l.goal}>{(g) => <><circle class="pc-goal" cx={x(g().date)} cy={y(g().v)} r={3.5} /><text class="pc-end" x={right + 6} y={y(g().v) + 3.5}>{g().label}</text></>}</Show>
          <Show when={last() && !p.cursor}><circle class="pc-now" cx={x(last()!.date)} cy={y(last()!.v)} r={4} /></Show>
          <Show when={p.cursor}><line class="cursor" x1={x(p.cursor!)} x2={x(p.cursor!)} y1={0} y2={l.h} /></Show>
        </svg><Dates /></Show></div>; }}</For>
  </div>;
}
