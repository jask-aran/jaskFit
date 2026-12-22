import { For, Show, createMemo } from "solid-js";
import { addDays, dateKey, daysBetween, parseKey } from "../domain/calc";
import { E, toU, unit } from "../ctx";
import { area, line, linear, signed, type Pt } from "./charts";

// The goal drawn as Trends draws it: weight on top (the last weeks of your trend, then the planned path in the goal's
// colour, labelled with its pace), and under it what you eat against what you burn, the gap between them shaded.
export type PlanPoint = { day: number; kg: number; eat: number; burn: number; lift: number; lo: number; hi: number };
export default function GoalChart(p: { points: PlanPoint[]; past: { date: string; trend: number }[]; from: string; pace: number; tone: string; index: { week: string; index: number }[] }) {
  const W = 340, H = 304, L = 2, R = 44, T1 = 24, B1 = 112, T2 = 156, B2 = 200, T3 = 236, B3 = 280;
  const c = createMemo(() => {
    const pts = p.points, last = pts.at(-1)!, days = Math.max(7, last.day), back = Math.round(days * 0.25), right = W - R;
    const now = L + (right - L) * 0.2;
    const past = p.past.filter(w => w.date <= p.from && daysBetween(w.date, p.from) <= back);
    const x = (d: number) => d <= 0 ? now + d / back * (now - L) : now + d / days * (right - now);
    const kgs = [...pts.map(q => q.kg), ...past.map(w => w.trend)], pad = Math.max(0.4, (Math.max(...kgs) - Math.min(...kgs)) * 0.12);
    const y = linear(Math.min(...kgs) - pad, Math.max(...kgs) + pad, B1, T1);
    const es = pts.flatMap(q => [q.eat, q.burn]), ep = Math.max(60, (Math.max(...es) - Math.min(...es)) * 0.15);
    const e = linear(Math.min(...es) - ep, Math.max(...es) + ep, B2, T2);
    // Strength, with today as 100: the last weeks of your index, then the goal with the likely range behind it.
    const at100 = p.index.at(-1)?.index, was = at100 ? p.index.map(w => ({ day: -daysBetween(w.week, p.from), v: w.index / at100 * 100 })).filter(w => w.day <= 0 && -w.day <= back) : [];
    const ss = [...pts.flatMap(q => [q.lift, q.lo, q.hi]), ...was.map(w => w.v)], s = linear(Math.min(...ss, 98) - 0.5, Math.max(...ss, 102) + 0.5, B3, T3);
    const months: { x: number; l: string }[] = [], d = parseKey(p.from); d.setDate(1);
    for (let i = 0; i < 60; i++) { d.setMonth(d.getMonth() + 1); const at = daysBetween(p.from, dateKey(d)); if (at >= days) break; months.push({ x: x(at), l: d.toLocaleDateString("en-AU", { month: "short" }) }); }
    const every = Math.ceil(months.length / 5) || 1, mid = pts[Math.floor(pts.length / 2)], first = pts[0];
    return { x, y, e, s, was, now, right, past, first, last, mid, days, over: first.eat >= first.burn, apart: Math.abs(first.eat - first.burn) > 60,
      months: months.filter((m, i) => i % every === 0 && m.x > now + 34 && m.x < right - 34) };
  });
  const path = (f: (q: PlanPoint) => number): Pt[] => p.points.map(q => [c().x(q.day), f(q)]);
  const day = (k: string) => parseKey(k).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
  // The pace sits above the line, on whichever side is open: to the right of a fall, to the left of a rise.
  const paceAt = () => ({ x: c().x(c().mid.day) + (p.pace < 0 ? 6 : -6), y: c().y(c().mid.kg) - 9, a: p.pace < 0 ? "start" as const : "end" as const });
  return <svg class="tr-svg goal-chart" style={{ "--tone": p.tone }} viewBox={`0 0 ${W} ${H}`} role="img"
    aria-label={`From ${c().first.kg.toFixed(1)} to ${c().last.kg.toFixed(1)} kg by ${day(addDays(p.from, c().last.day))}, eating ${E(c().first.eat)} ${unit()} a day`}>
    <text class="lane" x={L} y={10}>Weight · kg</text>
    <text class="lane" x={L} y={T2 - 20}>Eat and burn · {unit()}</text>
    <text class="lane" x={L} y={T3 - 12}>Strength · today is 100</text>
    <line class="today" x1={c().now} x2={c().now} y1={T1 - 8} y2={B3} />
    <For each={c().months}>{(m) => <><line class="g" x1={m.x} x2={m.x} y1={T1 - 8} y2={B3} /><text class="ax" x={m.x} y={H - 4} text-anchor="middle">{m.l}</text></>}</For>
    <path class="w-line" d={line(c().past.map(w => [c().x(-daysBetween(w.date, p.from)), c().y(w.trend)] as Pt))} />
    <path class="goal-area" d={area(path(q => c().y(q.kg)), path(() => B1))} />
    <path class="goal-line" d={line(path(q => c().y(q.kg)))} />
    <circle class="goal-dot" cx={c().now} cy={c().y(c().first.kg)} r={3} /><circle class="goal-dot" cx={c().right} cy={c().y(c().last.kg)} r={4} />
    <text class="goal-num" x={c().right + 7} y={c().y(c().last.kg) + 4}>{c().last.kg.toFixed(1)}</text>
    <Show when={Math.abs(p.pace) >= 0.01}><text class="goal-pace" x={paceAt().x} y={paceAt().y} text-anchor={paceAt().a}>{signed(p.pace, 2)} kg/wk</text></Show>
    <path class="goal-gap" d={area(path(q => c().e(q.eat)), path(q => c().e(q.burn)))} />
    <path class="e-burn" d={line(path(q => c().e(q.burn)))} /><path class="goal-eat" d={line(path(q => c().e(q.eat)))} />
    <text class="goal-eat-l" x={c().right + 7} y={c().e(c().last.eat) + 4}>{Math.round(toU(c().last.eat)).toLocaleString("en-AU")}</text>
    <text class="goal-eat-l" x={c().now + 5} y={c().e(c().first.eat) + (c().over || !c().apart ? -6 : 13)}>Eat</text>
    <Show when={c().apart}><text class="goal-burn-l" x={c().now + 5} y={c().e(c().first.burn) + (c().over ? 13 : -6)}>Burn</text></Show>
    <path class="goal-likely" d={area(path(q => c().s(q.hi)), path(q => c().s(q.lo)))} />
    <path class="s-line" d={line(c().was.map(w => [c().x(w.day), c().s(w.v)] as Pt))} /><path class="s-line" d={line(path(q => c().s(q.lift)))} />
    <text class="goal-lift-l" x={c().right + 7} y={c().s(c().last.lift) + 4}>{c().last.lift.toFixed(0)}</text>
    <text class="ax" x={c().now} y={H - 4} text-anchor="middle">{p.from === dateKey(Date.now()) ? "Today" : day(p.from)}</text>
    <text class="ax" x={c().right} y={H - 4} text-anchor="middle">{day(addDays(p.from, c().last.day))}</text>
  </svg>;
}
