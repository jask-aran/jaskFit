import { Button } from "@/components/ui/controls";
import { Minus, Plus } from "lucide-solid";
import { For, Show, createMemo, createSignal } from "solid-js";
import { state, putEvents, saveSettings } from "../store/store";
import { diary, energyOn, weightTrend } from "../store/derived";
import { formulaTdee, currentKg, kcalForDate, paceFor, gramsFromSplit, PRESETS, goalOn, goalHistory, minimumBudget, daysBetween, addDays, parseKey, uid } from "../domain/calc";
import { back, close, E, unit, today, toU, fromU, currentSheet } from "../ctx";
import { Full, Seg, toast } from "../ui/kit";
import { createSubmission } from "../machines/submission";
import GoalChart from "../ui/GoalChart";
import type { GoalPeriod, WeighIn } from "../domain/types";

const fmtD = (k: string) => parseKey(k).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

export default function Goals() {
  // One screen, as the design board's New goal period (project/Goals.dc.html): the target, what that needs a day, then
  // the split of that budget into macros, and the goal history. Your current weight is set here too: starting the
  // goal records it as a weigh-in when you change it (or have none yet).
  const { busy, submit } = createSubmission(currentSheet());
  const base = energyOn()(today());
  const hadKg = currentKg(state.events, today());
  const [kgNow, setKgNow] = createSignal<number | undefined>(hadKg !== undefined ? Math.round(hadKg * 10) / 10 : undefined);
  const m = createMemo(() => { const x = energyOn()(today()); const kg = kgNow() ?? x.kg; return x.confidence > 0 ? { ...x, kg } : { ...x, kg, kcal: formulaTdee(state.settings, kg), formula: formulaTdee(state.settings, kg) }; });
  const cur = () => goalOn(state.events, today());
  const [mode, setMode] = createSignal<"byDate" | "byIntake">(cur() && !cur()!.targetKg ? "byIntake" : "byDate");
  const [targetKg, setTargetKg] = createSignal<number | undefined>(cur()?.targetKg ?? Math.round((base.kg - 5) * 10) / 10);
  const [rate, setRate] = createSignal(0.75); // % of body weight per week
  const targetDate = () => addDays(today(), Math.max(1, Math.round(Math.abs((targetKg() ?? m().kg) - m().kg) / (m().kg * rate() / 100) * 7)));
  const setByDate = (k: string) => { const wk = daysBetween(today(), k) / 7; if (!k || wk < 1) return; setRate(Math.max(0.05, Math.abs(tk() - m().kg) / m().kg * 100 / wk)); };
  const warn = () => kcal() < minKcal() ? `Under the ${E(minKcal())} minimum` : pace() < -m().kg * 0.01 ? "Faster than 1% a week" : undefined;
  const SAFE = [0.5, 1] as const, RMAX = 1.5; // losing 0.5–1% of body weight a week is the usual safe range
  const safe = () => tk() > m().kg || (rate() >= SAFE[0] && rate() <= SAFE[1]);
  const [intake, setIntake] = createSignal<number | undefined>(cur() && !cur()!.targetKg ? cur()!.kcal : undefined);
  const [split, setSplit] = createSignal<{ p: number; c: number; f: number }>(cur()?.split ?? { ...PRESETS.Protein });
  const tk = () => targetKg() ?? m().kg;
  const holding = () => Math.abs(tk() - m().kg) < 0.2;
  const kcal = createMemo(() => mode() === "byDate" ? (holding() ? m().kcal : kcalForDate(m().kcal, m().kg, tk(), daysBetween(today(), targetDate()))) : (intake() ?? m().kcal));
  const pace = () => paceFor(m().kcal, kcal());
  const g = () => gramsFromSplit(kcal(), split());
  const minKcal = () => minimumBudget(state.settings);
  const presetName = () => Object.entries(PRESETS).find(([, v]) => v.p === split().p && v.c === split().c && v.f === split().f)?.[0] ?? "Custom";
  const bump = (k: "p" | "c" | "f", d: number) => setSplit((s) => { const n = { ...s, [k]: Math.max(5, Math.min(80, s[k] + d)) }; const other = (["p", "c", "f"] as const).filter((x) => x !== k); const rest = 100 - n[k]; const sum = s[other[0]] + s[other[1]] || 1; n[other[0]] = Math.round(rest * s[other[0]] / sum); n[other[1]] = 100 - n[k] - n[other[0]]; return n; });
  // Dragging a boundary on the split bar moves the macros either side of it.
  let bar!: HTMLDivElement;
  const drag = (which: 0 | 1) => (e: PointerEvent) => { e.preventDefault(); const move = (ev: PointerEvent) => { const r = bar.getBoundingClientRect(); const x = Math.round(Math.max(0, Math.min(100, (ev.clientX - r.left) / r.width * 100))); setSplit((s) => which === 0 ? (() => { const p = Math.max(5, Math.min(x, s.p + s.c - 5)); return { p, c: s.p + s.c - p, f: s.f }; })() : (() => { const pc = Math.max(s.p + 5, Math.min(x, 95)); return { p: s.p, c: pc - s.p, f: 100 - pc }; })()); }; const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); }; addEventListener("pointermove", move); addEventListener("pointerup", up); };
  const valid = () => Number.isFinite(kcal()) && Math.round(kcal()) > 0 && m().kg > 0 &&
    (mode() !== "byDate" || (tk() > 0 && Number.isFinite(tk())));
  const start = () => {
    if (!valid()) return;
    const at = Date.now(), from = today(), k = kgNow();
    const initial = {
      id: uid(), kind: "goal", at, from, kcal: Math.round(kcal()), split: { ...split() },
      baseline: { kg: m().kg, maintenance: m().kcal },
    } satisfies GoalPeriod;
    const gp: GoalPeriod = byDate() ? { ...initial, targetKg: tk(), targetDate: targetDate() } : initial;
    const entries: (WeighIn | GoalPeriod)[] = [];
    if (k && (hadKg === undefined || k !== Math.round(hadKg * 10) / 10)) {
      const existing = diary().day(from).weigh;
      const w: WeighIn = { id: existing?.id ?? uid(), kind: "weigh", at: existing?.at ?? at, kg: k, photos: existing?.photos ?? [] };
      entries.push(w);
    }
    return submit(() => putEvents([...entries, gp]), () => { close(); toast("New goal started"); });
  };
  const history = createMemo(() => goalHistory(state.events, energyOn(), weightTrend().filter(w => w.date <= today())));
  const sign = (x: number) => (x > 0 ? "+" : x < 0 ? "−" : "±") + Math.abs(x).toFixed(2);
  // What the chart draws: weight now to the target by the date (or 12 weeks at an intake goal's pace).
  const byDate = () => mode() === "byDate" && !holding();
  const weeks = () => byDate() ? Math.max(1, daysBetween(today(), targetDate()) / 7) : 12;
  // One screen: the target (big), the pace that gets there (its kg and % a week ride on the slider), then the numbers
  // that follow from it, all one size: what to eat a day, what you burn, and the date (pick it and the pace follows).
  return <Full title="New goal" onBack={back}
    action={<button class="mono gl2-unit" onClick={() => saveSettings({ unit: unit() === "kcal" ? "kJ" : "kcal" })}>{unit()} ⇄</button>}
    foot={<Button variant="primary" size="lg" class="block" disabled={busy() || !valid()} onClick={start}>Start this goal</Button>}>
    <div class="gl2-top">
      <Seg label="Goal" value={mode()} onChange={setMode} options={[{ v: "byDate", label: "Weight by date" }, { v: "byIntake", label: "Set my intake" }]} />
      <label class="gl2-now"><span class="lbl">Now</span><input class="mono" inputmode="decimal" type="number" step="0.1" aria-label="Current weight" placeholder={base.kg.toFixed(1)} value={kgNow() ?? ""} onInput={(e) => setKgNow(e.currentTarget.value === "" ? undefined : +e.currentTarget.value)} /><span class="mono">kg</span></label>
    </div>
    <Show when={mode() === "byDate"} fallback={
      <div class="gl2-big"><span class="lbl">Eat a day</span><div><input class="mono" inputmode="decimal" type="number" aria-label="Daily intake" placeholder={String(Math.round(toU(m().kcal)))} value={intake() === undefined ? "" : Math.round(toU(intake()!))} onInput={(e) => setIntake(e.currentTarget.value === "" ? undefined : fromU(+e.currentTarget.value))} classList={{ "gl2-bad": !!warn() }} /><span class="mono">{unit()}</span></div></div>}>
      <div class="gl2-big"><span class="lbl">Target weight</span>
        <div><button aria-label="Less" onClick={() => setTargetKg(Math.round((tk() - 0.5) * 10) / 10)}><Minus size={18} /></button>
          <input class="mono" inputmode="decimal" type="number" step="0.1" aria-label="Target weight" style={{ width: `${Math.max(2, String(targetKg() ?? "").length) + 0.4}ch` }} value={targetKg() ?? ""} onInput={(e) => setTargetKg(e.currentTarget.value === "" ? undefined : +e.currentTarget.value)} /><span class="mono">kg</span>
          <button aria-label="More" onClick={() => setTargetKg(Math.round((tk() + 0.5) * 10) / 10)}><Plus size={18} /></button></div></div>
    </Show>
    <Show when={byDate()}>
      <div class="gl2-pace" style={{ "--v": `${rate() / RMAX * 100}%`, "--a": `${SAFE[0] / RMAX * 100}%`, "--b": `${SAFE[1] / RMAX * 100}%` }} data-safe={safe() && !warn() ? "" : undefined} data-warn={warn() ? "" : undefined}>
        <i class="gl2-band" /><i class="gl2-fill" />
        <input type="range" min="0.1" max={RMAX} step="0.05" value={rate()} onInput={(e) => setRate(+e.currentTarget.value)} aria-label="Pace, % of body weight per week" />
      </div>
      <div class="gl2-zones"><span class="mono" classList={{ "gl2-safe": safe() && !warn(), "gl2-bad": !!warn() }}>{(m().kg * rate() / 100).toFixed(2)} kg/wk</span><span data-warn={warn() ? "" : undefined}>{warn() ?? "0.5–1% safe"}</span><span class="mono" classList={{ "gl2-safe": safe() && !warn(), "gl2-bad": !!warn() }}>{rate().toFixed(2)}%/wk</span></div>
    </Show>
    <div class="gl2-nums">
      <Show when={mode() === "byDate"} fallback={<div><span class="lbl">Pace</span><b class="mono" classList={{ "gl2-bad": !!warn() }}>{sign(pace())}</b><small class="mono">kg/wk</small></div>}>
        <div><span class="lbl">Daily target</span><b class="mono">{E(kcal())}</b><small class="mono">{unit()}</small></div>
      </Show>
      <div><span class="lbl">Maintenance</span><b class="mono">{E(m().kcal)}</b><small class="mono">{unit()}</small></div>
      <Show when={byDate()} fallback={<div><span class="lbl">In 12 wk</span><b class="mono">{(m().kg + pace() * 12).toFixed(1)}</b><small class="mono">kg</small></div>}>
        <label class="gl2-by"><span class="lbl">By</span><b class="mono">{parseKey(targetDate()).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}</b><input type="date" min={addDays(today(), 7)} value={targetDate()} aria-label="Target date" onChange={(e) => setByDate(e.currentTarget.value)} /></label>
      </Show>
    </div>
    <GoalChart kg0={m().kg} end={byDate() ? tk() : m().kg + pace() * 12} weeks={weeks()} safeWeeks={byDate() ? Math.abs(tk() - m().kg) / (m().kg * 0.005) : 12} byDate={byDate()} from={today()} />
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
    <Show when={history().length}>
      <div class="gl2-h" style={{ "padding-top": "20px" }}><span class="lbl">Goal history</span><span class="mono" style={{ "font-size": "10px", color: "var(--faint)" }}>actual vs target kg/wk</span></div>
      <For each={history()}>{(h, i) => <div class="gl2-hi">
        <Show when={i() < history().length - 1}><span class="gl2-line" /></Show><span class="gl2-dot" data-on={i() === 0 && !h.to ? "" : undefined} />
        <div><div class="gl2-hn" data-on={i() === 0 && !h.to ? "" : undefined}>{h.gp.targetKg ? `${h.gp.targetKg} kg${h.gp.targetDate ? " by " + parseKey(h.gp.targetDate).toLocaleDateString("en-AU", { day: "numeric", month: "short" }) : ""}` : `Eat ${E(h.gp.kcal)}`}</div><div class="mono gl2-hd">{fmtD(h.gp.from)} → {h.to ? fmtD(h.to) : ""} · {E(h.gp.kcal).replace(/ .*/, "")}</div></div>
        <div class="mono gl2-ha">{h.actual !== undefined ? `${h.actual.toFixed(1)} / ${h.target.toFixed(1)}` : "no data yet"}</div>
      </div>}</For>
    </Show>
  </Full>;
}
