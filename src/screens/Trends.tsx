import { For, Show, createMemo, createSignal } from "solid-js";
import { state } from "../store/store";
import { rangeView, addDays, parseKey, dateKey, trend, weighIns, expenditure, goalOn, currentKg } from "../domain/calc";
import { open, E, unit, today, toU } from "../ctx";
import { Page, Seg } from "../ui/kit";

type R = "1M" | "3M" | "6M" | "1Y";
const DAYS: Record<R, number> = { "1M": 30, "3M": 91, "6M": 182, "1Y": 365 };
type M = "weight" | "burn" | "intake";
const W = 350, H = 220, L = 6, RT = 40, T = 10, B = 20; // the chart in SVG units; values are labelled on the right

// Trends, as MacroFactor does it: one quantity at a time over a range, the number for that range above it.
// Weight: each weigh-in and the trend through them. Expenditure: what you burn, learned from your log. Intake: what
// you ate each day against what you burn (energy balance), with no colour for over or under. Drag to read a day.
export default function Trends() {
  const [r, setR] = createSignal<R>("1M");
  const [m, setM] = createSignal<M>("weight");
  const [cur, setCur] = createSignal<number | null>(null);
  const n = () => DAYS[r()];
  const from = () => addDays(today(), -(n() - 1));
  const t0 = () => parseKey(from()).getTime();
  const days = createMemo(() => rangeView(state.events, from(), n()));
  const goal = () => goalOn(state.events, today());

  // Expenditure as it stood on each day (sampled on long ranges, held between samples).
  const burn = createMemo(() => { const st = Math.max(1, Math.ceil(n() / 60)); const out: number[] = []; let v = 0;
    for (let i = 0; i < n(); i++) { if (i % st === 0 || i === n() - 1) v = expenditure(state.events, state.settings, addDays(from(), i)).kcal; out.push(v); } return out; });
  const intake = (i: number) => days()[i].meals.length ? days()[i].total.kcal : undefined;
  const ws = createMemo(() => trend(weighIns(state.events)).filter((w) => w.at >= t0()));
  const dayOf = (at: number) => Math.min(n() - 1, Math.max(0, Math.floor((at - t0()) / 864e5)));
  const trendOn = (i: number) => { let v: number | undefined; for (const w of ws()) if (dayOf(w.at) <= i) v = w.trend; return v; };

  // The scale of whichever quantity is shown.
  const scale = createMemo(() => {
    if (m() === "weight") { const vs = ws().flatMap((w) => [w.kg, w.trend]); if (!vs.length) return { lo: 0, hi: 1 };
      const lo = Math.min(...vs), hi = Math.max(...vs), pad = Math.max(0.4, (hi - lo) * 0.12); return { lo: Math.floor((lo - pad) * 2) / 2, hi: Math.ceil((hi + pad) * 2) / 2 }; }
    const vs = m() === "burn" ? burn() : [...burn(), ...days().map((_, i) => intake(i) ?? 0)];
    const lo = m() === "burn" ? Math.floor((Math.min(...vs) - 150) / 100) * 100 : 0; return { lo, hi: Math.ceil((Math.max(...vs) + 150) / 100) * 100 };
  });
  const x = (i: number) => L + i / Math.max(1, n() - 1) * (W - L - RT);
  const y = (v: number) => T + (scale().hi - v) / (scale().hi - scale().lo || 1) * (H - T - B);
  const fmtV = (kc: number) => { if (m() === "weight") return kc.toFixed(1); const v = toU(kc); return v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)); };
  const fmtDay = (i: number, long = false) => parseKey(addDays(from(), i)).toLocaleDateString("en-AU", long ? { weekday: "short", day: "numeric", month: "short" } : { day: "numeric", month: "short" });
  const pts = (vals: (number | undefined)[]) => vals.map((v, i) => v === undefined ? "" : `${x(i).toFixed(1)},${y(v).toFixed(1)}`).filter(Boolean).join(" ");

  // The number above the chart: the day under your finger, else the range (now, and the change or the average).
  const logged = () => days().map((_, i) => intake(i)).filter((v): v is number => v !== undefined);
  const avg = (vs: number[]) => vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : undefined;
  const sign = (v: number, d = 1) => (v > 0 ? "+" : v < 0 ? "−" : "±") + Math.abs(v).toFixed(d);
  const read = () => {
    const i = cur();
    if (m() === "weight") {
      if (i !== null) return { v: trendOn(i)?.toFixed(1) ?? "—", u: "kg", s: fmtDay(i, true) };
      const ch = ws().length > 1 ? ws()[ws().length - 1].trend - ws()[0].trend : undefined;
      return { v: currentKg(state.events)?.toFixed(1) ?? "—", u: "kg", s: ch === undefined ? undefined : `${sign(ch)} kg`, good: ch !== undefined && goal()?.targetKg !== undefined && (goal()!.targetKg! < (currentKg(state.events) ?? 0) ? ch < -0.05 : ch > 0.05) };
    }
    if (m() === "burn") return i !== null ? { v: E(burn()[i]), u: unit(), s: fmtDay(i, true) } : { v: E(burn()[n() - 1]), u: unit(), s: `avg ${E(avg(burn())!)}` };
    if (i !== null) return { v: intake(i) === undefined ? "—" : E(intake(i)!), u: unit(), s: `${fmtDay(i, true)} · burn ${E(burn()[i])}` };
    // Balance pairs each logged day's intake with that day's expenditure.
    const a = avg(logged()), bal = avg(days().flatMap((_, j) => intake(j) === undefined ? [] : [intake(j)! - burn()[j]]));
    return { v: a === undefined ? "—" : E(a), u: unit(), s: bal === undefined ? undefined : `${sign(toU(bal), 0)} a day` };
  };

  let svg!: SVGSVGElement;
  const pick = (e: PointerEvent) => { const b = svg.getBoundingClientRect(); const px = (e.clientX - b.left) / b.width * W; setCur(Math.max(0, Math.min(n() - 1, Math.round((px - L) / (W - L - RT) * (n() - 1))))); };
  const last7 = createMemo(() => rangeView(state.events, addDays(today(), -6), 7));
  const prog = () => { const g = goal(), k = currentKg(state.events); if (!g?.targetKg || k === undefined) return undefined;
    const all = trend(weighIns(state.events)); const st = all.filter((w) => dateKey(w.at) <= g.from).pop()?.trend ?? all[0]?.trend ?? k; const tot = st - g.targetKg;
    return { pct: tot ? Math.max(0, Math.min(1, (st - k) / tot)) : 1, left: Math.abs(k - g.targetKg) }; };

  return <Page title="Trends" right={<Seg label="Range" value={r()} onChange={(v) => { setR(v); setCur(null); }} options={(["1M", "3M", "6M", "1Y"] as R[]).map((v) => ({ v, label: v }))} />}>
    <div class="ts">
      <Seg class="ts-m" label="Show" value={m()} onChange={(v) => { setM(v); setCur(null); }} options={[{ v: "weight", label: "Weight" }, { v: "burn", label: "Expenditure" }, { v: "intake", label: "Intake" }]} />
      <div class="bd-kc ts-num"><span class="mono bd-big">{read().v}</span><span class="mono bd-den"> {read().u}</span><Show when={read().s}><span class="mono ts-s" data-good={read().good ? "" : undefined}>{read().s}</span></Show></div>

      <svg ref={svg} class="ts-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${m()} over time`}
        onPointerDown={(e) => { svg.setPointerCapture(e.pointerId); pick(e); }} onPointerMove={(e) => { if (e.buttons || e.pointerType === "mouse") pick(e); }}
        onPointerUp={(e) => { if (e.pointerType !== "mouse") setCur(null); }} onPointerLeave={() => setCur(null)}>
        <For each={[0, 0.5, 1]}>{(f) => { const v = () => scale().hi - f * (scale().hi - scale().lo); return <>
          <line x1={L} x2={W - RT} y1={y(v())} y2={y(v())} class="ts-grid" /><text x={W - RT + 6} y={y(v()) + 3.5} class="ts-ax">{fmtV(v())}</text></>; }}</For>
        <For each={[0, Math.floor((n() - 1) / 2), n() - 1]}>{(i) => <text x={x(i)} y={H - 5} text-anchor={i === 0 ? "start" : i === n() - 1 ? "end" : "middle"} class="ts-ax">{fmtDay(i)}</text>}</For>
        <Show when={m() === "weight"}>
          <Show when={goal()?.targetKg !== undefined && goal()!.targetKg! >= scale().lo && goal()!.targetKg! <= scale().hi}><line x1={L} x2={W - RT} y1={y(goal()!.targetKg!)} y2={y(goal()!.targetKg!)} class="ts-goal" /></Show>
          <For each={ws()}>{(w) => <circle cx={x(dayOf(w.at))} cy={y(w.kg)} r="2.2" class="ts-dot" />}</For>
          <Show when={ws().length > 1}><polyline class="ts-line" points={ws().map((w) => `${x(dayOf(w.at)).toFixed(1)},${y(w.trend).toFixed(1)}`).join(" ")} /></Show>
        </Show>
        <Show when={m() === "intake"}><For each={days()}>{(_, i) => <Show when={intake(i())}>{(v) => { const bw = Math.max(0.8, (W - L - RT) / n() * 0.6); return <rect x={x(i()) - bw / 2} y={y(v())} width={bw} height={y(0) - y(v())} rx={Math.min(1.5, bw / 2)} class="ts-bar" />; }}</Show>}</For></Show>
        <Show when={m() !== "weight"}><polyline class={m() === "burn" ? "ts-line" : "ts-ref"} points={pts(burn())} /></Show>
        <Show when={cur() !== null}><line x1={x(cur()!)} x2={x(cur()!)} y1={T} y2={H - B} class="ts-cursor" /></Show>
      </svg>

      <div class="ts-stats">
        <button onClick={() => open({ name: "goals" })}><span class="lbl">Goal</span><span class="mono ts-v">{prog() ? prog()!.left.toFixed(1) : goal() ? E(goal()!.kcal) : "—"}</span><small class="mono">{prog() ? "kg to go" : goal() ? unit() : ""}</small>
          <Show when={prog()}><i class="tr-bar"><i style={{ width: `${prog()!.pct * 100}%` }} /></i></Show></button>
        <div><span class="lbl">Logged</span><span class="mono ts-v">{last7().filter((d) => d.meals.length).length}</span><small class="mono">/ 7</small>
          <span class="tr-days"><For each={last7()}>{(d) => <i data-on={d.meals.length ? "" : undefined} />}</For></span></div>
        <div><span class="lbl">Weighed</span><span class="mono ts-v">{last7().filter((d) => d.weigh).length}</span><small class="mono">/ 7</small>
          <span class="tr-days"><For each={last7()}>{(d) => <i data-on={d.weigh ? "" : undefined} />}</For></span></div>
      </div>
    </div>
  </Page>;
}
