import { Paced } from "../ui/Paced";
import { goalsModel, ZONES } from "../app/models/goals";
import { weightTrend, strength } from "../app/log";
import { numberField } from "../ui/NumberKeys";
import { Button } from "@/components/ui/controls";
import { ChevronRight, Minus, Plus } from "lucide-solid";
import { For, Show, createSignal } from "solid-js";
import { saveSettings } from "../app/settings";
import { AIMS } from "../domain/periods";
import { PRESETS, addDays, parseKey, dateKey } from "../domain/calc";
import { SplitBar } from "../ui/SplitBar";
import { withPace } from "../machines/goal";
import { back, open, E, unit, toU, fromU } from "../app/nav";
import { Full, Seg } from "../ui/kit";
import { LIFT } from "../app/goals";
import { Ruler } from "../ui/Ruler";
import GoalChart from "../ui/GoalChart";
import "../ui/trends.css";
import "../ui/goal.css";
const short = (k: string) => parseKey(k).toLocaleDateString("en-AU", { day: "numeric", month: "short", ...(k.slice(0, 4) !== dateKey(Date.now()).slice(0, 4) ? { year: "2-digit" } : {}) });
const sign = (x: number, digits = 2) => (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x).toFixed(digits);

// The pace bar's stretches, in % of body weight a week. The usual ranges are the ones worth aiming for.
const PACE = { min: -1.5, max: 1 } as const;

// New goal, top to bottom as you'd work it out: what you burn, where you want to be and how fast, what that means
// eating and how it splits, then the plan drawn out and what it means for your lifts. One pace covers losing, holding
// and gaining; target, date and pace are tied together (machines/goal.ts), and the presets only move those controls.
export default function Goals() {
  const { busy, from, est, form, setForm, preview, pace, kgWeek, end, zone, tone, hold, holdOn, setPace, kcalPerPct, pctFor, minKcal, g, presetName, bump, pickAim, aimOn, current, currentEnd, queued, setQueued, startsOn, later, likely, lift, setLift, onBar, liftRate, liftWord, liftWarning, budget, burn, gap, points, ate, low, growth, lifts, start, history, kgRange, noWeight, weightFrom, burnFrom, started, kj } = goalsModel();
  let sliding: string | undefined;
  const slidePace = (pct: number) => {
    if (sliding === undefined && (hold() === "date" || !preview().byDate)) sliding = end();
    setForm(withPace(form, preview(), pct, from, sliding ? "date" : "weight", sliding));
  };
  // The same pace as energy a day, using what a kilo of this change holds.
  const [paceUnit, setPaceUnit] = createSignal<"pct" | "kcal">("pct");
  const AIM_TONE = { lose: "var(--lose)", recomp: "var(--hold)", lean: "var(--gain)", fast: "var(--gain)" } as const;
  const typed = (e: { currentTarget: HTMLInputElement }) => e.currentTarget.value === "" ? undefined : +e.currentTarget.value;
  return <Full title="New goal" onBack={back} pane
    action={<button class="mono gl2-unit" onClick={() => saveSettings({ unit: kj() ? "kcal" : "kJ" })}>{unit()} ⇄</button>}
    foot={<Button variant="primary" size="lg" class="block" disabled={busy() || !preview().valid} onClick={start}>{noWeight() ? "Enter your weight now" : "Start this goal"}</Button>}>
    <div class="goal" style={{ "--tone": tone() }}><Paced>
      <div class="goal-row">
        <div><span class="lbl">You burn a day</span><div class="goal-fig">{started() ? E(burn()) : "—"} <small>{est() ? `±${E(est()!.hi - est()!.kcal)} ` : ""}{unit()}</small></div>
          <Show when={burnFrom().part} fallback={<span class="goal-src" data-warn={burnFrom().warn ? "" : undefined}>{burnFrom().t}</span>}><button class="goal-src" onClick={() => open({ name: "settingsPart", part: "you" })}>{burnFrom().t} ›</button></Show></div>
        <label class="goal-now" data-missing={noWeight() ? "" : undefined}><span class="lbl">Weight now</span><span><input {...numberField()} aria-label="Current weight" value={form.currentKg ?? ""} onInput={(e) => setForm("currentKg", typed(e))} />kg</span>
          <span class="goal-src" data-warn={weightFrom().warn ? "" : undefined}>{weightFrom().t}</span></label>
      </div>
      <Show when={started()}>

      <section class="goal-sec">
        <label class="goal-target"><span class="lbl">Target weight · kg</span><input {...numberField()} aria-label="Target weight" value={form.targetKg ?? ""} onInput={(e) => setForm("targetKg", typed(e))} /></label>
        <Ruler label="Target weight scale" value={form.targetKg} {...kgRange} step={0.1} major={1} from={preview().kg} tone={tone()} onChange={(v) => setForm("targetKg", v)} />
        <div class="goal-links">
          <label class="goal-link"><span class="lbl">{preview().byDate ? "Target date" : "Maintain until"}</span><span><b>{short(addDays(end(), later()))}</b></span>
            <input type="date" aria-label="Target date" min={addDays(from, 7 + later())} value={addDays(end(), later())} onChange={(e) => { if (e.currentTarget.value) setForm("schedule", { kind: "date", date: addDays(e.currentTarget.value, -later()) }); }} /></label>
          <Show when={paceUnit() === "pct"} fallback={
            <label class="goal-link"><span class="lbl">{gap() > 0 ? "Surplus a day" : "Deficit a day"}</span><span><input {...numberField()} aria-label="Energy a day against your burn" value={Math.round(toU(Math.abs(gap())))} onChange={(e) => { const v = typed(e); if (v !== undefined && Number.isFinite(v)) setPace(Math.max(-3, Math.min(3, pctFor(fromU(Math.abs(v)) * (gap() > 0 ? 1 : -1))))); e.currentTarget.value = String(Math.round(toU(Math.abs(gap())))); }} />{unit()}</span></label>}>
            <label class="goal-link"><span class="lbl">Change a week</span><span><input {...numberField("signed")} aria-label="Change a week in %" value={pace().toFixed(2)} onChange={(e) => { const v = typed(e); if (v !== undefined && Number.isFinite(v)) setPace(Math.max(-3, Math.min(3, v))); e.currentTarget.value = pace().toFixed(2); }} />%</span></label>
          </Show>
        </div>
        <div class="goal-modes">
          <Seg label="What the pace bar holds" value={hold()} onChange={holdOn} options={[{ v: "weight", label: "Hold weight" }, { v: "date", label: "Hold date" }]} />
          <Seg label="Pace in" value={paceUnit()} onChange={setPaceUnit} options={[{ v: "pct", label: "%", aria: "Percent of body weight a week" }, { v: "kcal", label: unit(), aria: "Energy a day" }]} />
        </div>
        <div class="goal-pace">
          <div aria-hidden="true"><For each={ZONES}>{(z, i) => { const a = i() ? ZONES[i() - 1].to : PACE.min, b = Math.min(PACE.max, z.to); return <i data-usual={z.usual ? "" : undefined} data-in={zone() === z ? "" : undefined} style={{ flex: b - a, "--tone": z.tone }} />; }}</For></div>
          <input type="range" min={PACE.min} max={PACE.max} step="0.01" value={pace()} aria-label="Pace, % of body weight per week" aria-valuetext={`${zone().name}, ${sign(pace())}% a week`}
            onPointerDown={() => { sliding = undefined; }} onChange={(e) => { sliding = undefined; e.currentTarget.value = String(pace()); }}
            onInput={(e) => { const v = +e.currentTarget.value; slidePace(paceUnit() === "pct" ? Math.round(v * 20) / 20 : pctFor(Math.round(v * kcalPerPct(v) / 25) * 25)); }} />
        </div>
        <div class="goal-zone"><span>Lose</span><b>{zone().name}<Show when={pace()}> · {sign(kgWeek())} kg/wk</Show></b><span>Gain</span></div>
        <div class="goal-aims" role="group" aria-label="Presets"><For each={Object.entries(AIMS) as [keyof typeof AIMS, (typeof AIMS)[keyof typeof AIMS]][]}>{([k, a]) =>
          <button aria-pressed={aimOn() === k} style={{ "--tone": AIM_TONE[k] }} onClick={() => pickAim(k)}>{a.label}</button>}</For></div>
      </section>

      <section class="goal-sec">
        <div class="goal-row"><div><span class="lbl">Eat a day</span><div class="goal-fig" style={{ color: "var(--c-energy)" }}>{E(budget())} <small>{unit()}</small></div></div>
          <span class="goal-side">{Math.abs(gap()) < 25 ? "Same as you burn" : `${E(Math.abs(gap()))} ${gap() < 0 ? "deficit" : "surplus"}`}</span></div>
        <Show when={low()}><span class="goal-warn">Under the {E(minKcal())} {unit()} minimum</span></Show>
        <div class="gl2-h"><span class="lbl">Split · drag to adjust</span><span class="mono">{(g().p / preview().kg).toFixed(1)} g protein per kg</span></div>
        <Seg class="gl2-pre jf-fill" label="Split preset" value={presetName()} onChange={(n) => n !== "Custom" && setForm("split", { ...PRESETS[n as keyof typeof PRESETS] })} options={[...Object.keys(PRESETS), "Custom"].map((n) => ({ v: n, label: n }))} />
        <SplitBar split={form.split} onChange={(s) => setForm("split", s)} />
        <div class="gl2-mac"><For each={[{ k: "p", n: "Protein" }, { k: "c", n: "Carbs" }, { k: "f", n: "Fat" }] as const}>{(x) => <div class="gl2-g">
          <span class="mono gl2-v">{g()[x.k]} g</span>
          <span class="gl2-pct"><button aria-label={`Less ${x.n}`} onClick={() => bump(x.k, -5)}><Minus size={12} /></button><button aria-label={`More ${x.n}`} onClick={() => bump(x.k, 5)}><Plus size={12} /></button></span></div>}</For></div>
      </section>

      <section class="goal-sec"><span class="lbl">Your plan</span>
        <GoalChart points={points()} ate={ate()} past={weightTrend()} from={startsOn()} pace={kgWeek()} tone={tone()} index={strength()} /></section>

      <section class="goal-sec">
        <div class="goal-row"><span class="lbl">Strength goal by {short(addDays(end(), later()))}</span><Show when={lift() !== undefined && liftWord() !== "Likely"}><button class="goal-src" onClick={() => setLift(undefined)}>Use likely</button></Show></div>
        <div class="goal-pace goal-lift-bar">
          <div aria-hidden="true"><i style={{ left: `${onBar(likely().lo)}%`, width: `${onBar(likely().hi) - onBar(likely().lo)}%` }} /></div>
          <input type="range" min={LIFT.min} max={LIFT.max} step="0.1" value={liftRate()} aria-label="Strength goal, % a month" aria-valuetext={`${liftWord()}, ${sign((growth() - 1) * 100, 0)}%`} onInput={(e) => setLift(+e.currentTarget.value)} />
        </div>
        <div class="goal-zone goal-lift"><span>Weaker</span><b>{liftWord()} · {sign(Math.round((growth() - 1) * 100), 0)}%</b><span>Stronger</span></div>
        <Show when={lifts().length}><div class="goal-lifts"><For each={lifts()}>{(l) => <div><span>{l.name}</span><span class="mono">{Math.round(l.best)} → <b>{Math.round(l.best * growth())}</b> kg</span></div>}</For></div></Show>
        <Show when={liftWarning()}><span class="goal-warn">{liftWarning()}</span></Show>
      </section>

      </Show>
      <Show when={started() && currentEnd()}><section class="goal-sec"><span class="lbl">Starts</span>
        <Seg class="jf-fill" label="Starts" value={queued() ? "after" : "today"} onChange={(v) => setQueued(v === "after")} options={[{ v: "today", label: "Today" }, { v: "after", label: `After this goal, ${short(addDays(currentEnd()!, 1))}` }]} /></section></Show>

      <Show when={history().length}><section>
        <button class="goal-more" onClick={() => open({ name: "training" })}><span>Training</span><ChevronRight size={16} /></button>
        <button class="goal-more" onClick={() => open({ name: "pastGoals" })}><span>Past goals</span><ChevronRight size={16} /></button>
        <Show when={current()}><button class="goal-more" onClick={() => open({ name: "endGoal" })}><span>End this goal</span><ChevronRight size={16} /></button></Show></section></Show>
    </Paced></div>
  </Full>;
}
