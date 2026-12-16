import { Button } from "@/components/ui/controls";
import { For, Show, createMemo, createSignal } from "solid-js";
import { ChevronLeft, ChevronRight, Plus } from "lucide-solid";
import { state } from "../store/store";
import { rangeView, addDays, parseKey, dateKey, trend, weighIns, maintenance, goals, currentKg } from "../domain/calc";
import { send, open, E, unit, today } from "../ctx";
import { Seg } from "../ui/kit";

type R = "1W" | "1M" | "3M" | "1Y";
const DAYS: Record<R, number> = { "1W": 7, "1M": 30, "3M": 91, "1Y": 365 };
const W = 300, H = 120;

// One card anatomy everywhere: title and period on top, the picture, then the number.
function Tile(p: { title: string; period: string; value: any; unitText?: string; tag?: any; onClick?: () => void; wide?: boolean; children?: any; action?: any }) {
  return <div class="tile" data-wide={p.wide ? "" : undefined} role={p.onClick ? "button" : undefined} onClick={p.onClick}>
    <div class="tile-h"><div><b>{p.title}</b><span>{p.period}</span></div>{p.action}</div>
    <div class="tile-viz">{p.children}</div>
    <div class="tile-v"><span class="mono">{p.value}<Show when={p.unitText}><small> {p.unitText}</small></Show></span><Show when={p.tag}><span class="tile-tag">{p.tag}</span></Show><Show when={p.onClick}><ChevronRight size={16} class="faint" /></Show></div>
  </div>;
}

function Dots(p: { on: boolean[] }) {
  return <div class="dots">{p.on.map((x) => <i data-on={x ? "" : undefined} />)}</div>;
}

export default function Trends() {
  const [r, setR] = createSignal<R>("1M");
  const n = () => DAYS[r()];
  const from = () => addDays(today(), -(n() - 1));
  const days = createMemo(() => rangeView(state.events, from(), n()));
  const m = createMemo(() => maintenance(state.events, state.settings, today()));
  const logged = () => days().filter((d) => d.meals.length);
  const avg = () => logged().length ? logged().reduce((s, d) => s + d.total.kcal, 0) / logged().length : 0;
  // Long ranges get weekly buckets so bars stay readable.
  const buckets = createMemo(() => { const size = n() > 45 ? 7 : 1; const out: { p: number; c: number; f: number; t?: number }[] = [];
    for (let i = 0; i < days().length; i += size) { const g = days().slice(i, i + size).filter((d) => d.meals.length); const k = g.length || 1;
      out.push({ p: g.reduce((s, d) => s + d.total.p * 4, 0) / k, c: g.reduce((s, d) => s + d.total.c * 4, 0) / k, f: g.reduce((s, d) => s + d.total.f * 9, 0) / k, t: days()[i].target?.kcal }); } return out; });
  const maxK = () => Math.max(1, ...buckets().map((b) => Math.max(b.p + b.c + b.f, b.t ?? 0))) * 1.08;
  const target = () => days()[days().length - 1].target?.kcal;

  const all = createMemo(() => trend(weighIns(state.events)));
  const tr = createMemo(() => all().filter((x) => dateKey(x.at) >= from()));
  const change = () => tr().length > 1 ? tr()[tr().length - 1].trend - tr()[0].trend : undefined;
  const wPath = createMemo(() => { const t = tr(); if (t.length < 2) return undefined; // The line spans the weigh-ins you have in range, not the whole range, so a new log still fills the chart.
    const t0 = t[0].at, span = Math.max(864e5, t[t.length - 1].at - t0);
    const vs = t.flatMap((x) => [x.kg, x.trend]); const lo = Math.min(...vs) - 0.3, hi = Math.max(...vs) + 0.3;
    const X = (at: number) => 4 + ((at - t0) / span) * (W - 8), Y = (v: number) => H - 6 - ((v - lo) / (hi - lo)) * (H - 12);
    return { line: t.map((x) => `${X(x.at).toFixed(1)},${Y(x.trend).toFixed(1)}`).join(" "), dots: t.map((x) => [X(x.at), Y(x.kg)]), lo, hi }; });

  const bal = createMemo(() => days().slice(-7).map((d) => d.meals.length ? d.total.kcal - m().kcal : 0));
  const balMax = () => Math.max(1, ...bal().map(Math.abs));
  const g = () => goals(state.events).filter((x) => x.from <= today()).pop();
  const prog = () => { const gg = g(); const cur = currentKg(state.events); if (!gg?.targetKg || cur === undefined) return undefined;
    const st = all().filter((x) => dateKey(x.at) <= gg.from).pop()?.trend ?? all()[0]?.trend ?? cur; const span = st - gg.targetKg; return { pct: span ? Math.max(0, Math.min(1, (st - cur) / span)) : 1, left: Math.abs(cur - gg.targetKg), to: gg.targetKg }; };
  const last28 = createMemo(() => rangeView(state.events, addDays(today(), -27), 28));
  const wDays = createMemo(() => new Set(weighIns(state.events).map((w) => dateKey(w.at))));
  const thisWeek = (f: (d: string) => boolean) => Array.from({ length: 7 }, (_, i) => addDays(today(), -i)).filter(f).length;
  const sign = (x: number, d = 1) => (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x).toFixed(d);
  const pLabel = () => ({ "1W": "Last 7 days", "1M": "Last 30 days", "3M": "Last 3 months", "1Y": "Last year" })[r()];

  return <div class="screen trends">
    <div class="hdr pg-hdr"><b class="pg-t">Trends</b></div>
    <div class="section" style={{ "padding-top": "4px" }}><Seg class="wide" label="Range" value={r()} onChange={setR} options={(["1W", "1M", "3M", "1Y"] as R[]).map((v) => ({ v, label: v }))} /></div>
    <div class="tiles">
      <Tile wide title="Calories" period={pLabel()} value={logged().length ? E(avg()).replace(/ .*/, "") : "None"} unitText={logged().length ? `${unit()} avg` : undefined} tag={target() ? `target ${E(target()!)}` : undefined}>
        <svg class="kbars" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
          <For each={buckets()}>{(b, i) => { const bw = W / buckets().length; const x = i() * bw + bw * 0.18, w = bw * 0.64; let y = H;
            return <g><rect x={x} y={H - 3} width={w} height="3" rx="1.5" class="b-0" />{[["p", b.p], ["c", b.c], ["f", b.f]].map(([k, v]) => { const h = (v as number) / maxK() * H; y -= h; return <rect x={x} y={y} width={w} height={Math.max(0, h - (h > 2 ? 1 : 0))} rx={Math.min(2, w / 3)} class={`b-${k}`} />; })}</g>; }}</For>
          <Show when={target()}><line x1="0" x2={W} y1={H - target()! / maxK() * H} y2={H - target()! / maxK() * H} class="tline" /></Show>
        </svg>
      </Tile>
      <Tile wide title="Weight" period={pLabel()} value={currentKg(state.events)?.toFixed(1) ?? "None"} unitText={currentKg(state.events) ? "kg" : undefined}
        tag={change() !== undefined ? <span data-good={g()?.targetKg !== undefined && currentKg(state.events) !== undefined && Math.abs(change()!) >= 0.05 && (g()!.targetKg! < currentKg(state.events)! ? change()! < 0 : change()! > 0) ? "" : undefined}>{sign(change()!)} kg</span> : undefined}
        action={<Button variant="secondary" size="sm" onClick={(e) => { e.stopPropagation(); open({ name: "weigh" }); }}><Plus size={15} /> Weigh in</Button>}>
        <Show when={wPath()} fallback={<div class="tile-empty">Two weigh-ins draw the trend</div>}>
          <svg class="wline" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
            <For each={wPath()!.dots}>{([x, y]) => <circle cx={x} cy={y} r="2.2" />}</For>
            <polyline points={wPath()!.line} />
          </svg>
          <div class="wl-ax mono"><span>{wPath()!.hi.toFixed(1)}</span><span>{wPath()!.lo.toFixed(1)}</span></div>
        </Show>
      </Tile>
      <Tile title="Expenditure" period={m().adaptive ? "From your log" : "Estimate"} value={E(m().kcal).replace(/ .*/, "")} unitText={unit()} onClick={() => open({ name: "goals" })}>
        <div class="bal">{bal().map((v) => <span><i style={{ height: `${Math.abs(v) / balMax() * 50}%`, [v < 0 ? "top" : "bottom"]: "50%" }} data-neg={v < 0 ? "" : undefined} data-zero={v === 0 ? "" : undefined} /></span>)}</div>
      </Tile>
      <Tile title="Goal" period={g()?.targetKg ? `${g()!.targetKg} kg` : g() ? "Intake goal" : "Not set"} value={prog() ? `${Math.round(prog()!.pct * 100)}` : g() ? E(g()!.kcal).replace(/ .*/, "") : "Set"} unitText={prog() ? "%" : g() ? unit() : undefined} onClick={() => open({ name: "goals" })}>
        <Show when={prog()} fallback={<div class="gbar"><i style={{ width: "0%" }} /></div>}><div class="gbar"><i style={{ width: `${prog()!.pct * 100}%` }} /></div><div class="tile-sub">{prog()!.left.toFixed(1)} kg to go</div></Show>
      </Tile>
      <Tile title="Food logging" period="This week · last 4" value={`${thisWeek((d) => last28().some((x) => x.date === d && x.meals.length))}/7`} unitText="days">
        <Dots on={last28().map((d) => d.meals.length > 0)} />
      </Tile>
      <Tile title="Weigh-ins" period="This week · last 4" value={`${thisWeek((d) => wDays().has(d))}/7`} unitText="days" onClick={() => open({ name: "weigh" })}>
        <Dots on={last28().map((d) => wDays().has(d.date))} />
      </Tile>
    </div>
  </div>;
}
