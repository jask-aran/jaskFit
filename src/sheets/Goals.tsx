import { Button } from "@/components/ui/controls";
import { Minus, Plus } from "lucide-solid";
import { For, Show, createMemo, onCleanup } from "solid-js";
import { createStore } from "solid-js/store";
import { state, saveGoal, saveSettings } from "../store/store";
import { energyOn, weightTrend } from "../store/derived";
import { gramsFromSplit, PRESETS, goalHistory, minimumBudget, addDays, parseKey, dateKey } from "../domain/calc";
import { profileOn } from "../domain/profile";
import { adjustMacro, moveMacroBoundary, openGoal, projectGoal } from "../machines/goal";
import { back, close, E, unit, toU, fromU } from "../ctx";
import { Full, Seg, toast } from "../ui/kit";
import { createSheetSubmission } from "./submit";
import GoalChart from "../ui/GoalChart";

const fmtD = (k: string) => parseKey(k).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

export default function Goals() {
  // One screen, as the design board's New goal period (project/Goals.dc.html): the target, what that needs a day, then
  // the split of that budget into macros, and the goal history. Your current weight is set here too: starting the
  // goal records it as a weigh-in when you change it (or have none yet).
  const { busy, submit } = createSheetSubmission();
  const at = Date.now(), from = dateKey(at);
  const base = energyOn()(from);
  const editor = openGoal(state.events, at, base);
  const [form, setForm] = createStore(editor.initial);
  const profile = () => profileOn(state.settings, from);
  const preview = createMemo(() => projectGoal(form, from, energyOn()(from), profile()));
  const warn = () => preview().kcal < minKcal() ? `Under the ${E(minKcal())} minimum` : preview().pace < -preview().kg * 0.01 ? "Faster than 1% a week" : undefined;
  const SAFE = [0.5, 1] as const, RMAX = 1.5; // existing slider bands
  const safe = () => preview().target > preview().kg || (preview().rate >= SAFE[0] && preview().rate <= SAFE[1]);
  const g = () => gramsFromSplit(preview().kcal, form.split);
  const minKcal = () => minimumBudget(profile());
  const presetName = () => Object.entries(PRESETS).find(([, v]) => v.p === form.split.p && v.c === form.split.c && v.f === form.split.f)?.[0] ?? "Custom";
  const bump = (k: "p" | "c" | "f", change: number) => setForm("split", s => adjustMacro(s, k, change));
  // Dragging a boundary on the split bar moves the macros either side of it.
  let bar!: HTMLDivElement;
  let endDrag: (() => void) | undefined;
  onCleanup(() => endDrag?.());
  const drag = (which: 0 | 1) => (e: PointerEvent) => {
    e.preventDefault();
    endDrag?.();
    const move = (ev: PointerEvent) => {
      const r = bar.getBoundingClientRect();
      if (!r.width) return;
      const x = (ev.clientX - r.left) / r.width * 100;
      setForm("split", s => moveMacroBoundary(s, which, x));
    };
    const up = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
    };
    endDrag = up;
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
  };
  const start = () => {
    if (!preview().valid) return;
    const next = editor.build(form, energyOn()(from), profile());
    return submit(() => saveGoal(next), () => { close(); toast("New goal started"); });
  };
  const history = createMemo(() => goalHistory(state.events, energyOn(), weightTrend().filter(w => w.date <= from)));
  const sign = (x: number) => (x > 0 ? "+" : x < 0 ? "−" : "±") + Math.abs(x).toFixed(2);
  // One screen: the target (big), the pace that gets there (its kg and % a week ride on the slider), then the numbers
  // that follow from it, all one size: what to eat a day, what you burn, and the date (pick it and the pace follows).
  return <Full title="New goal" onBack={back}
    action={<button class="mono gl2-unit" onClick={() => saveSettings({ unit: unit() === "kcal" ? "kJ" : "kcal" })}>{unit()} ⇄</button>}
    foot={<Button variant="primary" size="lg" class="block" disabled={busy() || !preview().valid} onClick={start}>Start this goal</Button>}>
    <div class="gl2-top">
      <Seg label="Goal" value={form.mode} onChange={mode => setForm("mode", mode)} options={[{ v: "byDate", label: "Weight by date" }, { v: "byIntake", label: "Set my intake" }]} />
      <label class="gl2-now"><span class="lbl">Now</span><input class="mono" inputmode="decimal" type="number" step="0.1" aria-label="Current weight" placeholder={base.kg.toFixed(1)} value={form.currentKg ?? ""} onInput={(e) => setForm("currentKg", e.currentTarget.value === "" ? undefined : +e.currentTarget.value)} /><span class="mono">kg</span></label>
    </div>
    <Show when={form.mode === "byDate"} fallback={
      <div class="gl2-big"><span class="lbl">Eat a day</span><div><input class="mono" inputmode="decimal" type="number" aria-label="Daily intake" placeholder={String(Math.round(toU(preview().maintenance)))} value={form.intake === undefined ? "" : Math.round(toU(form.intake!))} onInput={(e) => setForm("intake", e.currentTarget.value === "" ? undefined : fromU(+e.currentTarget.value))} classList={{ "gl2-bad": !!warn() }} /><span class="mono">{unit()}</span></div></div>}>
      <div class="gl2-big"><span class="lbl">Target weight</span>
        <div><button aria-label="Less" onClick={() => setForm("targetKg", Math.round((preview().target - 0.5) * 10) / 10)}><Minus size={18} /></button>
          <input class="mono" inputmode="decimal" type="number" step="0.1" aria-label="Target weight" style={{ width: `${Math.max(2, String(form.targetKg ?? "").length) + 0.4}ch` }} value={form.targetKg ?? ""} onInput={(e) => setForm("targetKg", e.currentTarget.value === "" ? undefined : +e.currentTarget.value)} /><span class="mono">kg</span>
          <button aria-label="More" onClick={() => setForm("targetKg", Math.round((preview().target + 0.5) * 10) / 10)}><Plus size={18} /></button></div></div>
    </Show>
    <Show when={preview().byDate}>
      <div class="gl2-pace" style={{ "--v": `${Math.min(preview().rate / RMAX, 1) * 100}%`, "--a": `${SAFE[0] / RMAX * 100}%`, "--b": `${SAFE[1] / RMAX * 100}%` }} data-safe={safe() && !warn() ? "" : undefined} data-warn={warn() ? "" : undefined}>
        <i class="gl2-band" /><i class="gl2-fill" />
        <input type="range" min="0.1" max={RMAX} step="0.05" value={preview().rate} onInput={(e) => setForm("schedule", { kind: "rate", percent: +e.currentTarget.value })} aria-label="Pace, % of body weight per week" />
      </div>
      <div class="gl2-zones"><span class="mono" classList={{ "gl2-safe": safe() && !warn(), "gl2-bad": !!warn() }}>{(preview().kg * preview().rate / 100).toFixed(2)} kg/wk</span><span data-warn={warn() ? "" : undefined}>{warn() ?? "0.5–1% safe"}</span><span class="mono" classList={{ "gl2-safe": safe() && !warn(), "gl2-bad": !!warn() }}>{preview().rate.toFixed(2)}%/wk</span></div>
    </Show>
    <div class="gl2-nums">
      <Show when={form.mode === "byDate"} fallback={<div><span class="lbl">Pace</span><b class="mono" classList={{ "gl2-bad": !!warn() }}>{sign(preview().pace)}</b><small class="mono">kg/wk</small></div>}>
        <div><span class="lbl">Daily target</span><b class="mono">{E(preview().kcal)}</b><small class="mono">{unit()}</small></div>
      </Show>
      <div><span class="lbl">Maintenance</span><b class="mono">{E(preview().maintenance)}</b><small class="mono">{unit()}</small></div>
      <Show when={preview().byDate} fallback={<div><span class="lbl">In 12 wk</span><b class="mono">{(preview().kg + preview().pace * 12).toFixed(1)}</b><small class="mono">kg</small></div>}>
        <label class="gl2-by"><span class="lbl">By</span><b class="mono">{parseKey(preview().date).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}</b><input type="date" min={addDays(from, 7)} value={form.schedule.kind === "date" ? form.schedule.date : preview().date} aria-label="Target date" onChange={(e) => setForm("schedule", { kind: "date", date: e.currentTarget.value })} /></label>
      </Show>
    </div>
    <GoalChart kg0={preview().kg} end={preview().byDate ? preview().target : preview().kg + preview().pace * 12} weeks={preview().weeks} safeWeeks={preview().byDate ? Math.abs(preview().target - preview().kg) / (preview().kg * 0.005) : 12} byDate={preview().byDate} from={from} />
    <div class="gl2-h"><span class="lbl">Split the budget</span><span class="mono">P {(g().p / preview().kg).toFixed(1)} g/kg</span></div>
    <Seg class="gl2-pre" label="Split preset" value={presetName()} onChange={(n) => n !== "Custom" && setForm("split", { ...PRESETS[n as keyof typeof PRESETS] })} options={[...Object.keys(PRESETS), "Custom"].map((n) => ({ v: n, label: n === "Protein" ? "High protein" : n }))} />
    <div class="gl2-mac gl2-mac-h"><For each={[{ k: "p", n: "Protein", col: "var(--p)" }, { k: "c", n: "Carbs", col: "var(--c)" }, { k: "f", n: "Fat", col: "var(--f)" }] as const}>{(x) => <div class="lbl" style={{ color: x.col }}>{x.n} <span class="mono">{form.split[x.k]}%</span></div>}</For></div>
    <div class="gl2-bar" ref={bar}>
      <i style={{ width: `${form.split.p}%`, background: "var(--p)" }} /><i style={{ width: `${form.split.c}%`, background: "var(--c)" }} /><i style={{ width: `${form.split.f}%`, background: "var(--f)" }} />
      <b style={{ left: `${form.split.p}%` }} onPointerDown={drag(0)} aria-label="Protein and carbs boundary" /><b style={{ left: `${form.split.p + form.split.c}%` }} onPointerDown={drag(1)} aria-label="Carbs and fat boundary" />
    </div>
    <div class="gl2-mac"><For each={[{ k: "p", n: "Protein" }, { k: "c", n: "Carbs" }, { k: "f", n: "Fat" }] as const}>{(x) => <div class="gl2-g">
      <span class="mono gl2-v">{g()[x.k]} g</span>
      <span class="gl2-pct"><button aria-label={`Less ${x.n}`} onClick={() => bump(x.k, -5)}><Minus size={12} /></button><button aria-label={`More ${x.n}`} onClick={() => bump(x.k, 5)}><Plus size={12} /></button></span></div>}</For></div>
    <Show when={history().length}>
      <div class="gl2-h" style={{ "padding-top": "var(--space-2xl)" }}><span class="lbl">Goal history</span><span class="mono" style={{ "font-size": "var(--text-label)", color: "var(--faint)" }}>actual vs target kg/wk</span></div>
      <For each={history()}>{(h, i) => <div class="gl2-hi">
        <Show when={i() < history().length - 1}><span class="gl2-line" /></Show><span class="gl2-dot" data-on={i() === 0 && !h.to ? "" : undefined} />
        <div><div class="gl2-hn" data-on={i() === 0 && !h.to ? "" : undefined}>{h.gp.targetKg ? `${h.gp.targetKg} kg${h.gp.targetDate ? " by " + parseKey(h.gp.targetDate).toLocaleDateString("en-AU", { day: "numeric", month: "short" }) : ""}` : `Eat ${E(h.gp.kcal)}`}</div><div class="mono gl2-hd">{fmtD(h.gp.from)} → {h.to ? fmtD(h.to) : ""} · {E(h.gp.kcal).replace(/ .*/, "")}</div></div>
        <div class="mono gl2-ha">{h.actual !== undefined ? `${h.actual.toFixed(1)} / ${h.target.toFixed(1)}` : "no data yet"}</div>
      </div>}</For>
    </Show>
  </Full>;
}
