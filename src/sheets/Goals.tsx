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
  // Current weight is set here too: it starts at your trend weight, and starting the goal records it as a weigh-in
  // when you change it (or have none yet). Maintenance is worked out from it unless your log already gives one.
  const base = maintenance(state.events, state.settings, today());
  const hadKg = currentKg(state.events);
  const [kgNow, setKgNow] = createSignal<number | undefined>(hadKg !== undefined ? Math.round(hadKg * 10) / 10 : undefined);
  const m = createMemo(() => { const x = maintenance(state.events, state.settings, today()); const kg = kgNow() ?? x.kg; return x.adaptive ? { ...x, kg } : { ...x, kg, kcal: formulaTdee(state.settings, kg), formula: formulaTdee(state.settings, kg) }; });
  const cur = () => goals(state.events).filter((g) => g.from <= today()).pop();
  const [step, setStep] = createSignal<1 | 2>(1);
  const [mode, setMode] = createSignal<"byDate" | "byIntake">(cur()?.mode ?? "byDate");
  const [targetKg, setTargetKg] = createSignal<number>(Math.round((cur()?.targetKg ?? m().kg - 5) * 10) / 10);
  const [rate, setRate] = createSignal(0.5); // % of body weight per week
  const [intake, setIntake] = createSignal<number | undefined>(cur()?.kcal);
  const [split, setSplit] = createSignal(cur()?.split ?? { ...PRESETS.Protein });
  const diff = () => targetKg() - m().kg;
  const holding = () => Math.abs(diff()) < 0.2;
  const gain = () => diff() > 0;
  const kgWk = () => m().kg * rate() / 100;
  const weeks = () => holding() ? 0 : Math.abs(diff()) / Math.max(0.01, kgWk());
  const targetDate = () => dateKey(parseKey(today()).getTime() + Math.max(1, Math.round(weeks() * 7)) * 864e5);
  const zone = () => gain() ? (rate() < 0.3 ? "Lean" : rate() < 0.6 ? "Steady" : "Fast") : (rate() < 0.4 ? "Gentle" : rate() < 0.75 ? "Steady" : rate() <= 1 ? "Fast" : "Aggressive");
  const kcal = createMemo(() => mode() === "byDate" ? (holding() ? m().kcal : kcalForDate(m().kcal, m().kg, targetKg(), daysBetween(today(), targetDate()))) : (intake() ? (unit() === "kJ" ? intake()! / KJ : intake()!) : m().kcal));
  const pace = () => paceFor(m().kcal, kcal());
  const g = () => gramsFromSplit(kcal(), split());
  const minKcal = () => state.settings.sex === "f" ? 1200 : 1500;
  const tooLow = () => kcal() < minKcal();
  const tooFast = () => pace() < -m().kg * 0.01;
  const presetName = () => Object.entries(PRESETS).find(([, v]) => v.p === split().p && v.c === split().c && v.f === split().f)?.[0] ?? "Custom";
  const bump = (k: "p" | "c" | "f", d: number) => setSplit((s) => { const n = { ...s, [k]: Math.max(5, Math.min(80, s[k] + d)) }; const other = (["p", "c", "f"] as const).filter((x) => x !== k); const rest = 100 - n[k]; const sum = s[other[0]] + s[other[1]] || 1; n[other[0]] = Math.round(rest * s[other[0]] / sum); n[other[1]] = 100 - n[k] - n[other[0]]; return n; });
  const start = async () => { const k = kgNow(); if (k && (hadKg === undefined || Math.abs(k - hadKg) >= 0.05)) { const w: WeighIn = { id: uid(), kind: "weigh", at: Date.now(), kg: k, photos: [] }; await putEvent(w); } const byDate = mode() === "byDate" && !holding(); const gp: GoalPeriod = { id: uid(), kind: "goal", at: Date.now(), from: today(), mode: mode(), targetKg: byDate ? targetKg() : undefined, targetDate: byDate ? targetDate() : undefined, kcal: Math.round(kcal()), split: split() }; await putEvent(gp); close(); toast("New goal started"); };
  const history = createMemo(() => goals(state.events).slice().reverse().map((gp) => { const to = goalTo(state.events, gp); const tr = trend(weighIns(state.events)).filter((w) => dateKey(w.at) >= gp.from && (!to || dateKey(w.at) < to)); const actual = tr.length > 1 ? (tr[tr.length - 1].trend - tr[0].trend) / Math.max(1, (tr[tr.length - 1].at - tr[0].at) / 6048e5) : undefined; return { gp, to, actual, target: paceFor(m().kcal, gp.kcal) }; }));
  const days = () => { const d0 = parseKey(today()); return Array.from({ length: 7 }, (_, i) => new Date(d0.getTime() + i * 864e5).toLocaleDateString("en-AU", { weekday: "narrow" })); };
  const sign = (x: number) => (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x).toFixed(2);

  return <Full title={step() === 1 ? "Set a goal" : "Your plan"} onBack={step() === 1 ? back : () => setStep(1)}
    action={step() === 1 ? <Seg label="Energy unit" value={unit()} onChange={(u) => saveSettings({ unit: u })} options={[{ v: "kcal", label: "kcal" }, { v: "kJ", label: "kJ" }]} /> : undefined}
    foot={step() === 1 ? <button class="btn primary block" onClick={() => setStep(2)}>Next</button> : <button class="btn primary block" onClick={start}>Start this goal from today</button>}>
    <Show when={step() === 1} fallback={<>
      {/* Step 2: the plan */}
      <div class="gl-week">
        <For each={days()}>{(d) => <div class="gl-day">
          <div class="gl-kc mono">{E(kcal()).replace(/ .*/, "")}</div>
          <div class="gl-bar"><i style={{ flex: split().f, background: "var(--f)" }} /><i style={{ flex: split().c, background: "var(--c)" }} /><i style={{ flex: split().p, background: "var(--p)" }} /></div>
          <div class="gl-dn">{d}</div></div>}</For>
      </div>
      <div class="gl-macros">
        <For each={[{ k: "p", n: "Protein", col: "var(--p)" }, { k: "c", n: "Carbs", col: "var(--c)" }, { k: "f", n: "Fat", col: "var(--f)" }] as const}>{(x) => <div>
          <div class="lbl" style={{ color: x.col }}>{x.n}</div><div class="mono gl-g">{g()[x.k]} g</div>
          <div class="stepper"><button aria-label={`Less ${x.n}`} onClick={() => bump(x.k, -5)}><Minus size={15} /></button><span class="mono">{split()[x.k]}%</span><button aria-label={`More ${x.n}`} onClick={() => bump(x.k, 5)}><Plus size={15} /></button></div></div>}</For>
      </div>
      <div class="seg wide" style={{ "margin-top": "14px" }}><For each={[...Object.keys(PRESETS), "Custom"]}>{(n) => <button aria-pressed={presetName() === n} onClick={() => n !== "Custom" && setSplit({ ...PRESETS[n as keyof typeof PRESETS] })}>{n}</button>}</For></div>
      <div class="lbl" style={{ "margin-top": "26px" }}>How it adds up</div>
      <div class="gl-eq">
        <div class="gl-eqr"><span>Maintenance</span><span class="ins-tag">{m().adaptive ? "From your log" : "Estimate"}</span><b class="mono">{E(m().kcal)}</b></div>
        <div class="gl-eqr"><span>{kcal() <= m().kcal ? "Deficit" : "Surplus"}</span><span class="ins-tag">{sign(pace())} kg/wk</span><b class="mono">{kcal() <= m().kcal ? "−" : "+"}{E(Math.abs(m().kcal - kcal()))}</b></div>
        <div class="gl-eqr tot"><span>Daily budget</span><Show when={mode() === "byDate" && !holding()}><span class="ins-tag">{targetKg()} kg by {fmtS(targetDate())}</span></Show><b class="mono">{E(kcal())}</b></div>
        <div class="gl-eqr"><span>Protein</span><span class="ins-tag">{(g().p / m().kg).toFixed(1)} g/kg</span><b class="mono">{g().p} g</b></div>
      </div>
      <Show when={tooFast() || tooLow()}><div class="notice"><span class="dot warn" />{tooLow() ? `Under ${E(minKcal())} minimum` : "Over 1% body weight / wk"}</div></Show>
    </>}>
      {/* Step 1: target and pace */}
      <div class="gl-now"><span class="lbl">Current weight</span><div style={{ width: "140px" }}><NumInput label="Current weight" value={kgNow()} unit="kg" step={0.1} placeholder={base.kg.toFixed(1)} onInput={setKgNow} /></div></div>
      <div style={{ "margin-top": "12px" }}><Seg class="wide" label="Goal type" value={mode()} onChange={setMode} options={[{ v: "byDate", label: "Reach a weight" }, { v: "byIntake", label: "Set my intake" }]} /></div>
      <div class="gl-tiles">
        <div class="gl-tile"><div class="lbl">Daily budget</div><div class="mono gl-big">{E(kcal()).replace(/ .*/, "")}<small> {unit()}</small></div></div>
        <div class="gl-tile"><div class="lbl">{mode() === "byDate" ? "End date" : "In 12 weeks"}</div><div class="mono gl-big">{mode() === "byDate" ? (holding() ? "Ongoing" : fmtS(targetDate())) : `${(m().kg + pace() * 12).toFixed(1)}`}<Show when={mode() === "byIntake"}><small> kg</small></Show></div></div>
      </div>
      <Show when={mode() === "byDate"} fallback={<div style={{ "margin-top": "20px" }}><div class="lbl" style={{ "margin-bottom": "6px" }}>Daily intake</div><NumInput label="Daily intake" value={intake()} unit={unit()} placeholder={E(m().kcal).replace(/,/g, "").replace(/ .*/, "")} onInput={setIntake} />
        <div class="gl-eq" style={{ "margin-top": "12px" }}><div class="gl-eqr"><span>Maintenance</span><b class="mono">{E(m().kcal)}</b></div><div class="gl-eqr"><span>Pace</span><b class="mono">{sign(pace())} kg/wk</b></div></div></div>}>
        <div class="gl-sec"><span class="lbl">Target weight</span><span class="muted">from {m().kg.toFixed(1)} kg</span></div>
        <div class="gl-val mono">{targetKg().toFixed(1)}<small> kg</small><span class="muted gl-delta">{holding() ? "maintain" : `${diff() > 0 ? "+" : "−"}${Math.abs(diff()).toFixed(1)} kg`}</span></div>
        <Ruler value={targetKg()} min={Math.max(30, Math.floor(base.kg - 40))} max={Math.ceil(base.kg + 40)} onChange={setTargetKg} />
        <Show when={!holding()}>
          <div class="gl-sec"><span class="lbl">Pace</span><span class="gl-zone">{zone()}</span></div>
          <input class="gl-range" type="range" min="0.1" max={gain() ? "1" : "1.25"} step="0.05" value={rate()} onInput={(e) => setRate(+e.currentTarget.value)} aria-label="Pace"
            style={{ "--v": `${(rate() - 0.1) / ((gain() ? 1 : 1.25) - 0.1) * 100}%` }} />
          <div class="gl-zones muted"><For each={gain() ? ["Lean", "Steady", "Fast"] : ["Gentle", "Steady", "Fast"]}>{(z) => <span data-on={zone() === z ? "" : undefined}>{z}</span>}</For></div>
          <div class="gl-rates">
            <div><div class="mono">{kgWk().toFixed(2)} kg</div><div class="muted">per week</div></div>
            <div><div class="mono">{rate().toFixed(2)}%</div><div class="muted">body wt / wk</div></div>
            <div><div class="mono">{(kgWk() * 4.35).toFixed(1)} kg</div><div class="muted">per month</div></div>
            <div><div class="mono">{(rate() * 4.35).toFixed(1)}%</div><div class="muted">body wt / mo</div></div>
          </div>
          <Show when={tooLow()}><div class="notice"><span class="dot warn" />Under the safe minimum</div></Show>
        </Show>
      </Show>
      <Show when={history().length}>
        <div class="lbl" style={{ "margin-top": "28px", display: "flex", "justify-content": "space-between" }}><span>Goal history</span><span class="muted">actual vs target kg/wk</span></div>
        <For each={history()}>{(h, i) => <div style={{ display: "grid", "grid-template-columns": "18px 1fr 96px", gap: "10px", padding: "10px 0" }}>
          <div style={{ position: "relative" }}><span style={{ position: "absolute", left: "4px", top: "6px", width: "9px", height: "9px", "border-radius": "999px", background: i() === 0 && !h.to ? "var(--fg)" : "none", border: "1.5px solid var(--fg)" }} /><Show when={i() < history().length - 1}><span style={{ position: "absolute", left: "8px", top: "18px", bottom: "-16px", width: "1px", background: "rgba(255,255,255,.15)" }} /></Show></div>
          <div><div style={{ "font-weight": i() === 0 ? 600 : 400 }}>{h.gp.mode === "byDate" && h.gp.targetKg ? `${h.gp.targetKg} kg${h.gp.targetDate ? " by " + fmtD(h.gp.targetDate) : ""}` : `Eat ${E(h.gp.kcal)}`}</div><div class="mono muted" style={{ "font-size": "12px" }}>{fmtD(h.gp.from)} → {h.to ? fmtD(h.to) : "now"}</div></div>
          <div class="mono" style={{ "text-align": "right", "font-size": "13px" }}>{h.actual !== undefined ? `${h.actual.toFixed(1)} / ${h.target.toFixed(1)}` : "no data"}</div>
        </div>}</For>
      </Show>
    </Show>
  </Full>;
}
