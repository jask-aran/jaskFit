import { For, Show, createMemo, createSignal } from "solid-js";
import { Plus } from "lucide-solid";
import { state } from "../store/store";
import { rangeView, addDays, parseKey, dateKey, trend, weighIns, maintenance, expenditure, goalOn, currentKg } from "../domain/calc";
import { open, E, unit, today } from "../ctx";
import { Page, Seg } from "../ui/kit";

type R = "1W" | "1M" | "3M" | "1Y";
const DAYS: Record<R, number> = { "1W": 7, "1M": 30, "3M": 91, "1Y": 365 };

// A chart's frame: kg or kcal ticks up the left, dates along the bottom, light grid lines. Everything inside is drawn
// in the same coordinates (x: 0..1 across the range, y: the value), so each chart only says what to plot.
const W = 350, H = 150, L = 38, R_ = 6, T = 8, B = 20;
function Frame(p: { lo: number; hi: number; from: string; days: number; fmt: (v: number) => string; children: (x: (f: number) => number, y: (v: number) => number) => any }) {
  const x = (f: number) => L + f * (W - L - R_);
  const y = (v: number) => T + (p.hi - v) / (p.hi - p.lo || 1) * (H - T - B);
  const ticks = () => [p.hi, (p.hi + p.lo) / 2, p.lo];
  const dates = () => [0, 0.5, 1].map((f) => ({ f, l: parseKey(addDays(p.from, Math.round(f * (p.days - 1)))).toLocaleDateString("en-AU", { day: "numeric", month: "short" }) }));
  return <svg class="tr-chart" viewBox={`0 0 ${W} ${H}`} role="img">
    <For each={ticks()}>{(v) => <><line x1={L} x2={W - R_} y1={y(v)} y2={y(v)} class="tr-grid" /><text x={L - 6} y={y(v) + 3.5} text-anchor="end" class="tr-ax">{p.fmt(v)}</text></>}</For>
    <For each={dates()}>{(d) => <text x={x(d.f)} y={H - 5} text-anchor={d.f === 0 ? "start" : d.f === 1 ? "end" : "middle"} class="tr-ax">{d.l}</text>}</For>
    {p.children(x, y)}
  </svg>;
}

export default function Trends() {
  const [r, setR] = createSignal<R>("1M");
  const n = () => DAYS[r()];
  const from = () => addDays(today(), -(n() - 1));
  const days = createMemo(() => rangeView(state.events, from(), n()));
  const m = createMemo(() => maintenance(state.events, state.settings, today()));
  const goal = () => goalOn(state.events, today());
  const target = (d: ReturnType<typeof days>[number]) => d.target?.kcal ?? m().kcal;

  // Calories: the average of logged days against the target; bars per day (per week past two months), split by macro.
  const logged = () => days().filter((d) => d.meals.length);
  const avg = () => logged().length ? logged().reduce((s, d) => s + d.total.kcal, 0) / logged().length : undefined;
  const tgt = () => target(days()[days().length - 1]);
  const size = () => n() > 60 ? 7 : 1;
  const bars = createMemo(() => { const out: { f: number; w: number; p: number; c: number; f_: number }[] = []; const k = size();
    for (let i = 0; i < days().length; i += k) { const g = days().slice(i, i + k).filter((d) => d.meals.length); const c = g.length || 1;
      out.push({ f: i / (n() - 1 || 1), w: k / n(), p: g.reduce((s, d) => s + d.total.p * 4, 0) / c, c: g.reduce((s, d) => s + d.total.c * 4, 0) / c, f_: g.reduce((s, d) => s + d.total.f * 9, 0) / c }); }
    return out; });
  const kHi = () => Math.ceil(Math.max(tgt(), ...bars().map((b) => b.p + b.c + b.f_)) * 1.1 / 500) * 500;

  // Weight: each weigh-in and the trend line through them; the change over the range, green when toward the goal.
  const all = createMemo(() => trend(weighIns(state.events)));
  const tr = createMemo(() => all().filter((x) => dateKey(x.at) >= from()));
  const change = () => tr().length > 1 ? tr()[tr().length - 1].trend - tr()[0].trend : undefined;
  const good = () => { const c = change(), g = goal()?.targetKg, k = currentKg(state.events); return c !== undefined && g !== undefined && k !== undefined && Math.abs(c) >= 0.05 && (g < k ? c < 0 : c > 0); };
  const wLo = () => { const v = tr().flatMap((x) => [x.kg, x.trend]); return Math.floor((Math.min(...v, goal()?.targetKg ?? Infinity) - 0.5) * 2) / 2; };
  const wHi = () => { const v = tr().flatMap((x) => [x.kg, x.trend]); return Math.ceil((Math.max(...v) + 0.5) * 2) / 2; };
  const t0 = () => parseKey(from()).getTime(), span = () => n() * 864e5;
  const fx = (at: number) => Math.max(0, Math.min(1, (at - t0()) / span()));

  // Expenditure: the estimate as it stood on each day of the range (sampled), so you can watch it learn.
  const burn = createMemo(() => { const step = Math.max(1, Math.round(n() / 40)); const out: { f: number; v: number }[] = [];
    for (let i = 0; i < n(); i += step) out.push({ f: i / (n() - 1 || 1), v: expenditure(state.events, state.settings, addDays(from(), i)).kcal });
    out.push({ f: 1, v: m().kcal }); return out; });
  const bLo = () => Math.floor((Math.min(...burn().map((b) => b.v)) - 150) / 100) * 100;
  const bHi = () => Math.ceil((Math.max(...burn().map((b) => b.v)) + 150) / 100) * 100;

  // The week at a glance: days you logged food and days you weighed in, out of the last seven.
  const last7 = createMemo(() => rangeView(state.events, addDays(today(), -6), 7));
  const prog = () => { const g = goal(), k = currentKg(state.events); if (!g?.targetKg || k === undefined) return undefined;
    const st = all().filter((x) => dateKey(x.at) <= g.from).pop()?.trend ?? all()[0]?.trend ?? k; const tot = st - g.targetKg; return { pct: tot ? Math.max(0, Math.min(1, (st - k) / tot)) : 1, left: Math.abs(k - g.targetKg) }; };
  const sign = (x: number) => (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x).toFixed(1);
  const num = (v?: number) => v === undefined ? "—" : E(v);

  return <Page title="Trends" right={<Seg label="Range" value={r()} onChange={setR} options={(["1W", "1M", "3M", "1Y"] as R[]).map((v) => ({ v, label: v }))} />}>
    <div class="tr-body">
      <section>
        <div class="lbl">Calories</div>
        <div class="bd-kc"><span class="mono bd-big">{num(avg())}</span><span class="mono bd-den"> / {E(tgt())} {unit()}</span></div>
        <Frame lo={0} hi={kHi()} from={from()} days={n()} fmt={(v) => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v))}>{(x, y) => <>
          <For each={bars()}>{(b) => { const bw = Math.max(1.5, (x(b.w) - x(0)) * 0.7); const bx = x(b.f) - (size() === 1 ? bw / 2 : 0); let top = y(0);
            return <For each={[["p", b.p], ["c", b.c], ["f", b.f_]] as const}>{([k, v]) => { const h = y(0) - y(v); top -= h; return <rect x={bx} y={top} width={bw} height={Math.max(0, h)} class={`tr-${k}`} />; }}</For>; }}</For>
          <line x1={x(0)} x2={x(1)} y1={y(tgt())} y2={y(tgt())} class="tr-target" />
        </>}</Frame>
      </section>

      <section>
        <div class="tr-h"><span class="lbl">Weight</span><button class="tr-add" aria-label="Weigh in" onClick={() => open({ name: "weigh" })}><Plus size={16} /></button></div>
        <div class="bd-kc"><span class="mono bd-big">{currentKg(state.events)?.toFixed(1) ?? "—"}</span><span class="mono bd-den"> kg</span>
          <Show when={change() !== undefined}><span class="mono tr-chg" data-good={good() ? "" : undefined}>{sign(change()!)}</span></Show></div>
        <Show when={tr().length}>
          <Frame lo={wLo()} hi={wHi()} from={from()} days={n()} fmt={(v) => v.toFixed(1)}>{(x, y) => <>
            <Show when={goal()?.targetKg !== undefined && goal()!.targetKg! >= wLo()}><line x1={x(0)} x2={x(1)} y1={y(goal()!.targetKg!)} y2={y(goal()!.targetKg!)} class="tr-target" /></Show>
            <For each={tr()}>{(w) => <circle cx={x(fx(w.at))} cy={y(w.kg)} r="2.2" class="tr-dot" />}</For>
            <Show when={tr().length > 1}><polyline class="tr-line" points={tr().map((w) => `${x(fx(w.at)).toFixed(1)},${y(w.trend).toFixed(1)}`).join(" ")} /></Show>
          </>}</Frame>
        </Show>
      </section>

      <section>
        <div class="lbl">Expenditure</div>
        <div class="bd-kc"><span class="mono bd-big">{E(m().kcal)}</span><span class="mono bd-den"> {unit()}</span></div>
        <Frame lo={bLo()} hi={bHi()} from={from()} days={n()} fmt={(v) => `${(v / 1000).toFixed(2)}k`}>{(x, y) =>
          <polyline class="tr-line tr-burn" points={burn().map((b) => `${x(b.f).toFixed(1)},${y(b.v).toFixed(1)}`).join(" ")} />}</Frame>
      </section>

      <section class="tr-stats">
        <button onClick={() => open({ name: "goals" })}><span class="lbl">Goal</span><span class="mono">{prog() ? `${prog()!.left.toFixed(1)}` : goal() ? E(goal()!.kcal) : "—"}</span><small class="mono">{prog() ? "kg to go" : goal() ? unit() : ""}</small>
          <Show when={prog()}><i class="tr-bar"><i style={{ width: `${prog()!.pct * 100}%` }} /></i></Show></button>
        <div><span class="lbl">Logged</span><span class="mono">{last7().filter((d) => d.meals.length).length}</span><small class="mono">/ 7 days</small>
          <span class="tr-days"><For each={last7()}>{(d) => <i data-on={d.meals.length ? "" : undefined} />}</For></span></div>
        <div><span class="lbl">Weighed</span><span class="mono">{last7().filter((d) => d.weigh).length}</span><small class="mono">/ 7 days</small>
          <span class="tr-days"><For each={last7()}>{(d) => <i data-on={d.weigh ? "" : undefined} />}</For></span></div>
      </section>
    </div>
  </Page>;
}
