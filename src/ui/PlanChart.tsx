import { For, Show, createMemo } from "solid-js";
import { daysBetween, parseKey, addDays, dateKey } from "../domain/calc";
import { area, dateScale, line, linear, ticks, within, type Pt } from "./charts";

type At = { date: string; v: number };
/** One measure on the shared run of days. In every lane a solid line is what you did, dots are single days, grey dashes
    are the plan, a dotted line in the lane's colour is what's ahead, and the soft band is its likely range. */
export type Lane = {
  name: string; tone: string; value: string; unit?: string; /** What it's meant to be, beside the figure. */ aim?: string; note?: string; warn?: boolean;
  you: (At | undefined)[]; dots?: At[]; plan?: At[]; ahead?: At[]; range?: { date: string; lo: number; hi: number }[];
  /** A second line it's read against, the gap to it shaded: what you burn, under what you eat. */
  against?: { name: string; pts: At[] };
  /** Where a stage began, the plan's or the chart's own: its figure is written at the point. The first counts most, when two are close. */
  starts?: (At | undefined)[];
  /** Where it arrives, when the chart reaches that far. */
  goal?: At & { label: string };
  /** span: the least the scale covers, so a small wobble looks small. */
  h: number; step: number; span?: number; /** Made up, to show what the lane is for. */ sample?: boolean; fmt: (v: number, step: number) => string;
};
/** Weight, eating and strength stacked on one run of days, past and ahead, for Trends and for planning a goal. */
export function PlanChart(p: { from: string; today: string; to?: string; lanes: Lane[]; label: string; cursor?: string; onPick?: (date: string | undefined) => void }) {
  const W = 340, L = 2, R = 36, right = W - R;
  // One scale from end to end, so a slope reads the same before today as after it.
  const end = () => p.to && p.to > p.today ? p.to : p.today, next = () => end() > p.today, x = createMemo(() => dateScale(p.from, end(), L, right)), now = () => x()(p.today);
  const short = (k: string) => parseKey(k).toLocaleDateString("en-AU", { day: "numeric", month: "short" }), half = (l: string) => l.length * 3 + 4;
  // Today close to the start stands in for the first date.
  const early = () => now() < L + 60;
  // The dates marked, each with its name under it: days or weeks counted from today, or months, the closest set that fits.
  const days = createMemo(() => {
    const wide = (right - L) / Math.max(1, daysBetween(p.from, end())), n = [1, 2, 7, 14].find(k => k * wide >= 46), out: { x: number; l: string }[] = [];
    const mark = (d: string, l: string) => { if (d > p.from && d < end()) out.push({ x: x()(d), l }); };
    if (n) for (let k = -Math.floor(daysBetween(p.from, p.today) / n) * n; k < daysBetween(p.today, end()); k += n) { const d = addDays(p.today, k); if (k) mark(d, short(d)); }
    else { const by = [1, 2, 3, 6].find(m => m * 30 * wide >= 32) ?? 12, d = parseKey(p.from); d.setDate(1);
      for (d.setMonth(d.getMonth() + 1); dateKey(d) < end(); d.setMonth(d.getMonth() + 1)) if (d.getMonth() % by === 0) mark(dateKey(d), d.toLocaleDateString("en-AU", { month: "short" })); }
    return out.filter(m => m.x - half(m.l) > (early() ? L : L + 38) && Math.abs(m.x - now()) > half(m.l) + 16 && m.x + half(m.l) < right - half(short(end())));
  });
  // Every line is cut to the days on the chart.
  const lanes = createMemo(() => p.lanes.map((l): Lane => { const a = p.from, b = end(), on = <T extends { date: string }>(q?: T[]) => q && within(q, a, b), shown = (q: At) => q.date >= a && q.date <= b;
    return { ...l, you: l.you.filter(q => !q || shown(q)), dots: l.dots?.filter(shown), plan: on(l.plan), ahead: on(l.ahead), range: on(l.range), against: l.against && { ...l.against, pts: on(l.against.pts)! } }; }));
  const pick = (e: PointerEvent) => { if (!p.onPick) return; const b = (e.currentTarget as HTMLElement).getBoundingClientRect(), f = ((e.clientX - b.left) / b.width * W - L) / (now() - L); p.onPick(addDays(p.from, Math.round(Math.max(0, Math.min(1, f)) * daysBetween(p.from, p.today)))); };
  const Dates = () => <svg class="tr-svg pc-days" viewBox={`0 0 ${W} 14`} aria-hidden="true"><Show when={!early()}><text class="ax" x={L} y={10}>{short(p.from)}</text></Show>
      <For each={days()}>{(m) => <text class="ax" x={m.x} y={10} text-anchor="middle">{m.l}</text>}</For>
      <text class="ax" data-now x={Math.max(L + 16, now())} y={10} text-anchor="middle">{p.today === dateKey(Date.now()) ? "Today" : short(p.today)}</text><Show when={next()}><text class="ax" x={right} y={10} text-anchor="middle">{short(end())}</text></Show></svg>;
  return <div class="pc" role="img" aria-label={p.label} onPointerDown={(e) => { if (p.onPick) { e.currentTarget.setPointerCapture(e.pointerId); pick(e); } }} onPointerMove={(e) => { if (e.buttons || e.pointerType === "mouse") pick(e); }}
    onPointerUp={(e) => { if (e.pointerType !== "mouse") p.onPick?.(undefined); }} onPointerLeave={() => p.onPick?.(undefined)}>
    <For each={lanes()}>{(l) => {
      const all = () => [...l.you, ...(l.dots ?? []), ...(l.plan ?? []), ...(l.ahead ?? []), ...(l.against?.pts ?? []), l.goal].filter((q): q is At => !!q).map(q => q.v).concat((l.range ?? []).flatMap(q => [q.lo, q.hi]));
      const edge = l.starts ? 16 : 8, T = edge, B = () => l.h - edge, marks = createMemo(() => { const v = all(), lo = Math.min(...v), hi = Math.max(...v), more = Math.max(0, (l.span ?? 0) - (hi - lo)) / 2; return v.length ? ticks(lo - more, hi + more, l.step, Math.floor((B() - T) / 17)) : [0, l.step]; });
      const y = (v: number) => linear(marks()[0], marks().at(-1)!, B(), T)(v), pts = (q: (At | undefined)[]) => q.map(d => d && [x()(d.date), y(d.v)] as Pt), last = () => l.you.filter((q): q is At => !!q).at(-1);
      // The figure at the far end sits in the margin with the scale's own, which step aside for it.
      const clear = (v: number) => [l.goal, l.against?.pts.at(-1)].every(q => !q || Math.abs(y(v) - y(q.v)) > 11);
      // On the side the line leaves free: over a start it falls from, under one it climbs from.
      const starts = () => { const out: At[] = []; for (const q of l.starts ?? []) if (q && q.date >= p.from && q.date <= p.today && out.every(o => Math.abs(x()(o.date) - x()(q.date)) > 40)) out.push(q); return out; }, below = () => { const a = starts()[0], b = l.goal ?? last(); return !!a && !!b && b.v > a.v; };
      return <div class="pc-lane" style={{ "--tone": l.tone }}><div class="pc-head"><span>{l.name}</span><b>{l.value}<Show when={l.unit}><small> {l.unit}</small></Show></b><Show when={l.aim}><i>{l.aim}</i></Show><em data-warn={l.warn ? "" : undefined}>{l.note}</em></div>
        {/* With nothing to draw yet, a lane is its heading. */}
        <Show when={all().length}><svg class="tr-svg" viewBox={`0 0 ${W} ${l.h}`} aria-hidden="true">
          <For each={days()}>{(m) => <line class="pc-month" x1={m.x} x2={m.x} y1={T} y2={B()} />}</For>
          <For each={marks()}>{(v) => <><line class="g" x1={L} x2={right} y1={y(v)} y2={y(v)} /><Show when={clear(v)}><text class="ax" x={right + 6} y={y(v) + 3.5}>{l.fmt(v, marks()[1] - marks()[0])}</text></Show></>}</For>
          <Show when={next()}><line class="today" x1={now()} x2={now()} y1={0} y2={l.h} /></Show>
          <Show when={l.range?.length}><path class="pc-range" d={area(l.range!.map(q => [x()(q.date), y(q.hi)] as Pt), l.range!.map(q => [x()(q.date), y(q.lo)] as Pt))} /></Show>
          <Show when={l.against}>{(a) => <><path class="pc-range" d={area(pts(l.ahead ?? []) as Pt[], pts(a().pts) as Pt[])} /><path class="pc-against" d={line(pts(a().pts))} /><Show when={a().pts.at(-1)}>{(q) => <text class="pc-end" data-against x={right + 6} y={y(q().v) + 3.5}>{l.fmt(q().v, l.step)}</text>}</Show></>}</Show>
          <Show when={l.plan}><path class="plan" d={line(pts(l.plan!))} /></Show>
          <For each={l.dots}>{(d) => <circle class="pc-dot" cx={x()(d.date)} cy={y(d.v)} r={1.7} />}</For>
          <Show when={l.ahead}><path class="pc-ahead" d={line(pts(l.ahead!))} /></Show>
          <path class="pc-you" d={line(pts(l.you))} />
          <Show when={l.goal}>{(g) => <><circle class="pc-goal" cx={x()(g().date)} cy={y(g().v)} r={3.5} /><text class="pc-end" x={right + 6} y={y(g().v) + 3.5}>{g().label}</text></>}</Show>
          <For each={starts()}>{(q) => <><circle class="pc-start" cx={x()(q.date)} cy={y(q.v)} r={2.6} /><text class="pc-end" data-start x={x()(q.date) < L + 12 ? L : x()(q.date) + 5} y={y(q.v) + (below() ? 14 : -7)}>{q.v.toFixed(1)}</text></>}</For>
          <Show when={last() && !p.cursor}><circle class="pc-now" cx={x()(last()!.date)} cy={y(last()!.v)} r={4} /></Show>
          <Show when={p.cursor}><line class="cursor" x1={x()(p.cursor!)} x2={x()(p.cursor!)} y1={0} y2={l.h} /></Show>
        </svg><Dates /></Show></div>; }}</For>
  </div>;
}

/** One lane as a small plot by itself: the same lines, dots, plan and range, with no figures and no scale. */
export function LanePlot(p: { of: Lane; from: string; today: string; to?: string }) {
  const W = 190, H = 56, E = 5, end = () => p.to && p.to > p.today ? p.to : p.today, x = createMemo(() => dateScale(p.from, end(), E, W - E)), cut = <T extends { date: string }>(q?: readonly T[]) => within(q ?? [], p.from, end());
  const you = () => p.of.you.filter(q => !q || q.date >= p.from), dots = () => (p.of.dots ?? []).filter(q => q.date >= p.from), plan = () => cut(p.of.plan), ahead = () => cut(p.of.ahead), range = () => cut(p.of.range);
  const y = createMemo(() => { const v = [...you(), ...dots(), ...plan(), ...ahead()].filter((q): q is At => !!q).map(q => q.v).concat(range().flatMap(q => [q.lo, q.hi])), lo = Math.min(...v), hi = Math.max(...v), more = Math.max(0, (p.of.span ?? 0) - (hi - lo)) / 2; return linear(lo - more, hi + more, H - E, E); });
  const pts = (q: (At | undefined)[]) => q.map(d => d && [x()(d.date), y()(d.v)] as Pt), last = () => you().filter((q): q is At => !!q).at(-1);
  return <svg class="tr-svg pc" viewBox={`0 0 ${W} ${H}`} style={{ "--tone": p.of.tone }} aria-hidden="true"><Show when={end() > p.today}><line class="today" x1={x()(p.today)} x2={x()(p.today)} y1={0} y2={H} /></Show>
    <Show when={range().length}><path class="pc-range" d={area(range().map(q => [x()(q.date), y()(q.hi)] as Pt), range().map(q => [x()(q.date), y()(q.lo)] as Pt))} /></Show>
    <path class="plan" d={line(pts(plan()))} /><For each={dots()}>{(d) => <circle class="pc-dot" cx={x()(d.date)} cy={y()(d.v)} r={1.4} />}</For><path class="pc-ahead" d={line(pts(ahead()))} /><path class="pc-you" d={line(pts(you()))} />
    <Show when={last()}>{(q) => <circle class="pc-now" cx={x()(q().date)} cy={y()(q().v)} r={3.5} />}</Show></svg>;
}
