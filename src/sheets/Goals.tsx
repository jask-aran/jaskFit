import { Button } from "@/components/ui/controls";
import { Minus, Plus } from "lucide-solid";
import { For, Show, createMemo, createSignal, onMount } from "solid-js";
import { state, putEvent, saveSettings } from "../store/store";
import { maintenance, formulaTdee, currentKg, kcalForDate, paceFor, gramsFromSplit, PRESETS, goals, goalTo, daysBetween, parseKey, uid, KJ, trend, weighIns, dateKey } from "../domain/calc";
import { back, close, E, unit, today } from "../ctx";
import { Full, NumInput, Seg, toast } from "../ui/kit";
import type { GoalPeriod, WeighIn } from "../domain/types";

const fmtD = (k: string) => parseKey(k).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
const fmtS = (k: string) => parseKey(k).toLocaleDateString("en-AU", { day: "numeric", month: "short" }) + " ’" + k.slice(2, 4);
const STEP = 8; // px per 0.1 kg on the ruler

function Ruler(p: { value: number; min: number; max: number; onChange: (v: number) => void }) {
  let el!: HTMLDivElement;
  const n = Math.round((p.max - p.min) * 10);
  onMount(() => { el.scrollLeft = Math.round((p.value - p.min) * 10) * STEP; });
  const onScroll = () => { const v = Math.round((p.min + Math.round(el.scrollLeft / STEP) / 10) * 10) / 10; if (v !== p.value) p.onChange(v); };
  return <div class="ruler-wrap">
    <div class="ruler" ref={el} onScroll={onScroll} role="slider" aria-label="Target weight" aria-valuenow={p.value} tabindex="0"
      onKeyDown={(e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); el.scrollLeft += (e.key === "ArrowLeft" ? -1 : 1) * STEP; } }}>
      <For each={Array.from({ length: n + 1 }, (_, i) => i)}>{(i) => <span class="tk" data-major={i % 10 === 0 ? "" : undefined} data-half={i % 5 === 0 && i % 10 ? "" : undefined}>
        <Show when={i % 10 === 0}><b>{Math.round(p.min + i / 10)}</b></Show></span>}</For>
    </div>
    <i class="ruler-needle" />
  </div>;
}

export default function Goals() {
  // One screen, as the design board's New goal period (project/Goals.dc.html): the target, what that needs a day, then
  // the split of that budget into macros, and the goal history. Your current weight is set here too: starting the
  // goal records it as a weigh-in when you change it (or have none yet).
  const base = maintenance(state.events, state.settings, today());
  const hadKg = currentKg(state.events);
  const [kgNow, setKgNow] = createSignal<number | undefined>(hadKg !== undefined ? Math.round(hadKg * 10) / 10 : undefined);
  const m = createMemo(() => { const x = maintenance(state.events, state.settings, today()); const kg = kgNow() ?? x.kg; return x.adaptive ? { ...x, kg } : { ...x, kg, kcal: formulaTdee(state.settings, kg), formula: formulaTdee(state.settings, kg) }; });
  const cur = () => goals(state.events).filter((g) => g.from <= today()).pop();
  const [mode, setMode] = createSignal<"byDate" | "byIntake">(cur()?.mode ?? "byDate");
  const [targetKg, setTargetKg] = createSignal<number | undefined>(cur()?.targetKg ?? Math.round((base.kg - 5) * 10) / 10);
  const [rate, setRate] = createSignal(0.75); // % of body weight per week
  const targetDate = () => dateKey(parseKey(today()).getTime() + Math.max(1, Math.round(Math.abs((targetKg() ?? m().kg) - m().kg) / (m().kg * rate() / 100) * 7)) * 864e5);
  const setByDate = (k: string) => { const wk = daysBetween(today(), k) / 7; if (!k || wk < 1) return; setRate(Math.max(0.05, Math.abs(tk() - m().kg) / m().kg * 100 / wk)); };
  const warn = () => kcal() < minKcal() ? `Under the ${E(minKcal())} minimum` : pace() < -m().kg * 0.01 ? "Faster than 1% a week" : undefined;
  const SAFE = [0.5, 1] as const, RMAX = 1.5; // losing 0.5–1% of body weight a week is the usual safe range
  const safe = () => tk() > m().kg || (rate() >= SAFE[0] && rate() <= SAFE[1]);
  const [intake, setIntake] = createSignal<number | undefined>(cur()?.mode === "byIntake" ? cur()?.kcal : undefined);
  const [split, setSplit] = createSignal<{ p: number; c: number; f: number }>(cur()?.split ?? { ...PRESETS.Protein });
  const tk = () => targetKg() ?? m().kg;
  const holding = () => Math.abs(tk() - m().kg) < 0.2;
  const kcal = createMemo(() => mode() === "byDate" ? (holding() ? m().kcal : kcalForDate(m().kcal, m().kg, tk(), daysBetween(today(), targetDate()))) : (intake() ? (unit() === "kJ" ? intake()! / KJ : intake()!) : m().kcal));
  const pace = () => paceFor(m().kcal, kcal());
  const g = () => gramsFromSplit(kcal(), split());
  const minKcal = () => state.settings.sex === "f" ? 1200 : 1500;
  const presetName = () => Object.entries(PRESETS).find(([, v]) => v.p === split().p && v.c === split().c && v.f === split().f)?.[0] ?? "Custom";
  const bump = (k: "p" | "c" | "f", d: number) => setSplit((s) => { const n = { ...s, [k]: Math.max(5, Math.min(80, s[k] + d)) }; const other = (["p", "c", "f"] as const).filter((x) => x !== k); const rest = 100 - n[k]; const sum = s[other[0]] + s[other[1]] || 1; n[other[0]] = Math.round(rest * s[other[0]] / sum); n[other[1]] = 100 - n[k] - n[other[0]]; return n; });
  // Dragging a boundary on the split bar moves the macros either side of it.
  let bar!: HTMLDivElement;
  const drag = (which: 0 | 1) => (e: PointerEvent) => { e.preventDefault(); const move = (ev: PointerEvent) => { const r = bar.getBoundingClientRect(); const x = Math.round(Math.max(0, Math.min(100, (ev.clientX - r.left) / r.width * 100))); setSplit((s) => which === 0 ? (() => { const p = Math.max(5, Math.min(x, s.p + s.c - 5)); return { p, c: s.p + s.c - p, f: s.f }; })() : (() => { const pc = Math.max(s.p + 5, Math.min(x, 95)); return { p: s.p, c: pc - s.p, f: 100 - pc }; })()); }; const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); }; addEventListener("pointermove", move); addEventListener("pointerup", up); };
  const start = async () => { const k = kgNow(); if (k && (hadKg === undefined || Math.abs(k - hadKg) >= 0.05)) { const w: WeighIn = { id: uid(), kind: "weigh", at: Date.now(), kg: k, photos: [] }; await putEvent(w); } const byDate = mode() === "byDate" && !holding(); const gp: GoalPeriod = { id: uid(), kind: "goal", at: Date.now(), from: today(), mode: mode(), targetKg: byDate ? tk() : undefined, targetDate: byDate ? targetDate() : undefined, kcal: Math.round(kcal()), split: split() }; await putEvent(gp); close(); toast("New goal started"); };
  const history = createMemo(() => goals(state.events).slice().reverse().map((gp) => { const to = goalTo(state.events, gp); const tr = trend(weighIns(state.events)).filter((w) => dateKey(w.at) >= gp.from && (!to || dateKey(w.at) < to)); const actual = tr.length > 1 ? (tr[tr.length - 1].trend - tr[0].trend) / Math.max(1, (tr[tr.length - 1].at - tr[0].at) / 6048e5) : undefined; return { gp, to, actual, target: paceFor(m().kcal, gp.kcal) }; }));
  const sign = (x: number) => (x > 0 ? "+" : x < 0 ? "−" : "±") + Math.abs(x).toFixed(2);
  const prev = () => cur();
  // The projection: your weight now to where this budget takes you by the end (or 12 weeks for an intake goal).
  const proj = () => { const wk = mode() === "byDate" && !holding() ? Math.max(1, daysBetween(today(), targetDate()) / 7) : 12; const end = m().kg + pace() * wk; const lo = Math.min(m().kg, end) - 0.5, hi = Math.max(m().kg, end) + 0.5; const y = (v: number) => 8 + (hi - v) / (hi - lo) * 54; return { y0: y(m().kg), y1: y(end) }; };
  // The projection with axes. The time axis is held at least as long as the goal takes at 0.5%/wk, so slowing the
  // pace visibly pushes the end date right; after the goal the line carries on flat at the target.
  const Chart = () => {
    const W = 322, H = 128, L = 34, R = 8, T = 10, B = 20;
    const c = createMemo(() => {
      const kg0 = m().kg, byDate = mode() === "byDate" && !holding();
      const wkGoal = byDate ? Math.max(1, daysBetween(today(), targetDate()) / 7) : 12;
      const wkSafe = byDate ? Math.abs(tk() - kg0) / (kg0 * 0.005) : 12;
      const span = Math.ceil(Math.max(wkGoal, wkSafe, 4) * 1.08) * 7; // days on the axis
      const end = byDate ? tk() : kg0 + pace() * 12;
      const lo = Math.min(kg0, end) - 0.6, hi = Math.max(kg0, end) + 0.6;
      const t0 = parseKey(today()).getTime();
      const x = (d: number) => L + d / span * (W - L - R), y = (v: number) => T + (hi - v) / (hi - lo) * (H - T - B);
      const dGoal = wkGoal * 7;
      const months: { x: number; l: string }[] = []; const d = new Date(t0); d.setDate(1);
      for (let i = 0; i < 40; i++) { d.setMonth(d.getMonth() + 1); const dd = (d.getTime() - t0) / 864e5; if (dd > span) break; months.push({ x: x(dd), l: d.toLocaleDateString("en-AU", { month: "short" }) }); }
      const step = months.length > 6 ? Math.ceil(months.length / 6) : 1;
      return { x, y, kg0, end, dGoal, span, byDate, months: months.filter((_, i) => i % step === 0), ticks: [hi - 0.6, (hi + lo) / 2, lo + 0.6], L, W, H, T, B };
    });
    return <svg class="gl2-proj" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Projected weight over time">
      <For each={c().ticks}>{(v) => <><line x1={c().L} x2={c().W - 8} y1={c().y(v)} y2={c().y(v)} class="gl2-grid" /><text x={c().L - 6} y={c().y(v) + 3.5} class="gl2-ax" text-anchor="end">{v.toFixed(1)}</text></>}</For>
      <For each={c().months}>{(mo) => <><line x1={mo.x} x2={mo.x} y1={c().H - c().B} y2={c().H - c().B + 4} class="gl2-grid" /><text x={mo.x} y={c().H - 5} class="gl2-ax" text-anchor="middle">{mo.l}</text></>}</For>
      <line x1={c().L} x2={c().W - 8} y1={c().H - c().B} y2={c().H - c().B} class="gl2-axis" />
      <polyline class="gl2-line" points={`${c().x(0)},${c().y(c().kg0)} ${c().x(Math.min(c().dGoal, c().span))},${c().y(c().end)}`} />
      <Show when={c().byDate}>
        <line class="gl2-after" x1={c().x(c().dGoal)} x2={c().x(c().span)} y1={c().y(c().end)} y2={c().y(c().end)} />
        <line class="gl2-grid" x1={c().x(c().dGoal)} x2={c().x(c().dGoal)} y1={c().y(c().end)} y2={c().H - c().B} stroke-dasharray="2 3" />
        <circle cx={c().x(c().dGoal)} cy={c().y(c().end)} r="3.5" class="gl2-pt" />
        <text x={Math.min(c().x(c().dGoal), c().W - 40)} y={c().y(c().end) - 8} class="gl2-lab" text-anchor="middle">{parseKey(targetDate()).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}</text>
      </Show>
      <circle cx={c().x(0)} cy={c().y(c().kg0)} r="3" class="gl2-pt" />
    </svg>;
  };
  return <Full title="New goal period" onBack={back}
    action={<button class="mono gl2-unit" onClick={() => saveSettings({ unit: unit() === "kcal" ? "kJ" : "kcal" })}>{unit()} ⇄</button>}
    foot={<Button variant="primary" size="lg" class="block" onClick={start}>Start this goal</Button>}>
    <div class="lbl gl2-from">from {fmtS(today()).replace(/ ’.*/, "")}<Show when={prev()}> · previous goal closes {parseKey(dateKey(parseKey(today()).getTime() - 864e5)).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}</Show></div>
    <div class="seg gl2-seg"><button aria-pressed={mode() === "byDate"} onClick={() => setMode("byDate")}>Weight by date</button><button aria-pressed={mode() === "byIntake"} onClick={() => setMode("byIntake")}>Set my intake</button></div>
    <div class="gl2-in">
      <div><div class="lbl">Weight now</div><NumInput label="Current weight" value={kgNow()} unit="kg" step={0.1} placeholder={base.kg.toFixed(1)} onInput={setKgNow} /></div>
      <Show when={mode() === "byDate"} fallback={<div><div class="lbl">Daily intake</div><NumInput label="Daily intake" value={intake()} unit={unit()} placeholder={E(m().kcal).replace(/,/g, "").replace(/ .*/, "")} onInput={setIntake} /></div>}>
        <div><div class="lbl">Target weight</div><NumInput label="Target weight" value={targetKg()} unit="kg" step={0.1} onInput={setTargetKg} /></div>
      </Show>
    </div>
    <Show when={mode() === "byDate" && !holding()}>
      <div class="gl2-h"><span class="lbl">Pace</span><span class="mono" classList={{ "gl2-safe": safe() && !warn(), "gl2-bad": !!warn() }}>{(m().kg * rate() / 100).toFixed(2)} kg/wk · {rate().toFixed(2)}%</span></div>
      <div class="gl2-pace" style={{ "--v": `${rate() / RMAX * 100}%`, "--a": `${SAFE[0] / RMAX * 100}%`, "--b": `${SAFE[1] / RMAX * 100}%` }} data-safe={safe() && !warn() ? "" : undefined} data-warn={warn() ? "" : undefined}>
        <i class="gl2-band" /><i class="gl2-fill" />
        <input type="range" min="0.1" max={RMAX} step="0.05" value={rate()} onInput={(e) => setRate(+e.currentTarget.value)} aria-label="Pace, % of body weight per week" />
      </div>
      <div class="gl2-zones"><span>Gentle</span><span data-warn={warn() ? "" : undefined}>{warn() ?? "0.5–1% safe range"}</span><span>Fast</span></div>
      {/* The date and the pace are one setting seen two ways: pick a date and the pace follows, and the other way round. */}
      <label class="gl2-date"><span>Reach {tk().toFixed(1)} kg by</span>
        <input type="date" min={dateKey(parseKey(today()).getTime() + 7 * 864e5)} value={targetDate()} aria-label="Target date" onChange={(e) => setByDate(e.currentTarget.value)} /></label>
    </Show>
    <div class="gl2-out">
      <div class="gl2-need"><span class="lbl">Daily target<Show when={mode() === "byIntake" && warn()}><span class="gl2-wt"> · {warn()}</span></Show></span><span class="mono" classList={{ "gl2-bad": mode() === "byIntake" && !!warn() }}>{E(kcal())}</span></div>
      <div class="gl2-two">
        <div><div class="lbl">Maintenance</div><div class="mono gl2-v">{E(m().kcal)}</div><div class="gl2-s">{m().adaptive ? `from your log · formula ${E(m().formula)}` : "estimate from your profile"}</div></div>
        <div><div class="lbl">Pace</div><div class="mono gl2-v">{sign(pace())} kg/wk</div><div class="gl2-s">{E(Math.abs(m().kcal - kcal()))}/day {kcal() <= m().kcal ? "under" : "over"}</div></div>
      </div>
      <Chart />
    </div>
    <div class="gl2-h"><span class="lbl">Split the budget</span><span class="mono">P {(g().p / m().kg).toFixed(1)} g/kg</span></div>
    <Seg class="gl2-pre" label="Split preset" value={presetName()} onChange={(n) => n !== "Custom" && setSplit({ ...PRESETS[n as keyof typeof PRESETS] })} options={[...Object.keys(PRESETS), "Custom"].map((n) => ({ v: n, label: n === "Protein" ? "High protein" : n }))} />
    <div class="gl2-mac gl2-mac-h"><For each={[{ k: "p", n: "Protein", col: "var(--p)" }, { k: "c", n: "Carbs", col: "var(--c)" }, { k: "f", n: "Fat", col: "var(--f)" }] as const}>{(x) => <div class="lbl" style={{ color: x.col }}>{x.n} <span class="mono">{split()[x.k]}%</span></div>}</For></div>
    <div class="gl2-bar" ref={bar}>
      <i style={{ width: `${split().p}%`, background: "var(--p)" }} /><i style={{ width: `${split().c}%`, background: "var(--c)" }} /><i style={{ width: `${split().f}%`, background: "var(--f)" }} />
      <b style={{ left: `${split().p}%` }} onPointerDown={drag(0)} aria-label="Protein and carbs boundary" /><b style={{ left: `${split().p + split().c}%` }} onPointerDown={drag(1)} aria-label="Carbs and fat boundary" />
    </div>
    <div class="gl2-mac"><For each={[{ k: "p", n: "Protein" }, { k: "c", n: "Carbs" }, { k: "f", n: "Fat" }] as const}>{(x) => <div class="gl2-g">
      <span class="mono gl2-v">{g()[x.k]} g</span>
      <span class="gl2-pct"><button aria-label={`Less ${x.n}`} onClick={() => bump(x.k, -5)}><Minus size={12} /></button><button aria-label={`More ${x.n}`} onClick={() => bump(x.k, 5)}><Plus size={12} /></button></span></div>}</For></div>
    <div class="gl2-s" style={{ "margin-top": "8px" }}>Drag the boundaries on the bar to fine-tune.</div>
    <Show when={history().length}>
      <div class="gl2-h" style={{ "padding-top": "20px" }}><span class="lbl">Goal history</span><span class="mono" style={{ "font-size": "10px", color: "var(--faint)" }}>actual vs target kg/wk</span></div>
      <For each={history()}>{(h, i) => <div class="gl2-hi">
        <Show when={i() < history().length - 1}><span class="gl2-line" /></Show><span class="gl2-dot" data-on={i() === 0 && !h.to ? "" : undefined} />
        <div><div class="gl2-hn" data-on={i() === 0 && !h.to ? "" : undefined}>{h.gp.mode === "byDate" && h.gp.targetKg ? `${h.gp.targetKg} kg${h.gp.targetDate ? " by " + parseKey(h.gp.targetDate).toLocaleDateString("en-AU", { day: "numeric", month: "short" }) : ""}` : `Eat ${E(h.gp.kcal)}`}</div><div class="mono gl2-hd">{fmtD(h.gp.from)} → {h.to ? fmtD(h.to) : ""} · {E(h.gp.kcal).replace(/ .*/, "")}</div></div>
        <div class="mono gl2-ha">{h.actual !== undefined ? `${h.actual.toFixed(1)} / ${h.target.toFixed(1)}` : "no data yet"}</div>
      </div>}</For>
    </Show>
  </Full>;
}
