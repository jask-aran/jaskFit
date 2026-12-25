import * as core from "../core/goals";
import { screen } from "../ui/screen";
import { Paced } from "../ui/Paced";
import { numberField } from "../ui/NumberKeys";
import { Button } from "@/components/ui/controls";
import { ChevronDown, ChevronRight, Minus, Plus } from "lucide-solid";
import { For, Show, createSignal } from "solid-js";
import { parseKey, dateKey } from "../domain/calc";
import { SplitBar } from "../ui/SplitBar";
import { back, open, E, unit, toU, fromU } from "../app/nav";
import { Full, NumInput, Seg } from "../ui/kit";
import { Ruler } from "../ui/Ruler";
import { alongBar } from "../ui/charts";
import GoalChart from "../ui/GoalChart";
import { ACT, BodyShapes, Pick, activityOptions } from "../ui/about";
import "../ui/trends.css";
import "../ui/goal.css";
const short = (k: string) => parseKey(k).toLocaleDateString("en-AU", { day: "numeric", month: "short", ...(k.slice(0, 4) !== dateKey(Date.now()).slice(0, 4) ? { year: "2-digit" } : {}) });
const sign = (x: number, digits = 2) => (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x).toFixed(digits);

// The pace bar, in % of body weight a week.
const PACE = { min: -1.5, max: 1 } as const;
const TONE = { lose: "var(--lose)", hold: "var(--hold)", gain: "var(--gain)" } as const;
const AIM_TONE = { lose: TONE.lose, recomp: TONE.hold, lean: TONE.gain, fast: TONE.gain } as const;

// New goal, top to bottom as you'd work it out: what you burn, where you want to be and how fast, what that means
// eating and how it splits, then the plan drawn out and what it means for your lifts. One pace covers losing, holding
// and gaining; target, date and pace are tied together (machines/goal.ts), and the presets only move those controls.
export default function Goals() {
  const s = screen(core.goals(), "plan", "before"), d = () => s.data, tone = () => TONE[d().way], lifting = () => d().strength;
  // The bar keeps the target weight and moves the date, unless you hold the date. From maintenance there's no target to
  // keep, so the weight slides, for the rest of that drag.
  let sliding: string | undefined;
  const slidePace = (pct: number) => {
    if (sliding === undefined && (d().holding === "date" || !d().byDate)) sliding = d().endsOn;
    s.act("slide", { pct, until: sliding });
  };
  // The same pace as energy a day, using what a kilo of this change holds.
  const [paceUnit, setPaceUnit] = createSignal<"pct" | "kcal">("pct"), kcalPer = (way: number) => way < 0 ? d().kcalPerPct.losing : d().kcalPerPct.gaining;
  const inEnergy = (pct: number) => { const kcal = Math.round(pct * kcalPer(pct) / 25) * 25; return kcal / kcalPer(kcal); };
  const typed = (e: { currentTarget: HTMLInputElement }) => { const v = e.currentTarget.value === "" ? NaN : +e.currentTarget.value; return Number.isFinite(v) ? v : null; };
  const [shapes, setShapes] = createSignal(false);
  return <Full title="New goal" onBack={back} pane
    action={<button class="mono gl2-unit" onClick={() => s.act("unit", { is: unit() === "kJ" ? "kcal" : "kJ" })}>{unit()} ⇄</button>}
    foot={<Button variant="primary" size="lg" class="block" disabled={d().busy || !d().valid} onClick={() => s.act("start")}>{d().needsWeight ? "Enter your weight now" : "Start this goal"}</Button>}>
    <div class="goal" style={{ "--tone": tone() }}><Paced>
      <div class="goal-row">
        <div><span class="lbl">You burn a day</span><div class="goal-fig">{d().ready ? E(d().burn) : "—"} <small>{d().burnGive !== null ? `±${E(d().burnGive!)} ` : ""}{unit()}</small></div>
          <Show when={d().burnFrom.profile} fallback={<span class="goal-src" data-warn={d().burnFrom.old ? "" : undefined}>{d().burnFrom.says}</span>}><button class="goal-src" onClick={() => open({ name: "settingsPart", part: "you" })}>{d().burnFrom.says} ›</button></Show></div>
        <label class="goal-now" data-missing={d().needsWeight ? "" : undefined}><span class="lbl">Weight now</span><span><input {...numberField()} aria-label="Current weight" value={d().weightKg ?? ""} onInput={(e) => s.act("weight", { kg: typed(e) })} />kg</span>
          <span class="goal-src" data-warn={d().weightFrom.old ? "" : undefined}>{d().weightFrom.says}</span></label>
      </div>
      <div>
        <Pick label="Activity" value={ACT.find(a => a.v === d().activity)?.t ?? "—"} options={activityOptions(d().activity, (is) => s.act("activity", { is }))} />
        <Show when={!d().bodyFat.measured} fallback={<button class="ab-line" aria-label="Body fat" onClick={() => open({ name: "settingsPart", part: "body" })}><span>Body fat</span><span class="ab-value">About {d().bodyFat.about.toFixed(0)}% from your reading<ChevronRight size={16} /></span></button>}>
          <button class="ab-line" aria-label="Body fat" aria-expanded={shapes()} onClick={() => setShapes(!shapes())}><span>Body fat</span><span class="ab-value">About {d().bodyFat.about.toFixed(0)}%<ChevronDown size={16} /></span></button>
          <Show when={shapes()}>
            <BodyShapes sex={d().sex} on={d().bodyFat.pct} pick={(pct) => s.act("bodyFat", { pct })} />
            <div class="ab-line"><span>Or your waist</span><span class="ab-c"><NumInput label="Waist" value={d().bodyFat.waistCm ?? undefined} unit="cm" placeholder="Add" onInput={(v) => s.act("waist", { cm: v ?? null })} /></span></div>
          </Show>
        </Show>
      </div>
      <Show when={d().ready}>

      <section class="goal-sec">
        <label class="goal-target"><span class="lbl">Target weight · kg</span><input {...numberField()} aria-label="Target weight" value={d().targetKg ?? ""} onInput={(e) => s.act("target", { kg: typed(e) })} /></label>
        <Ruler label="Target weight scale" value={d().targetKg ?? undefined} min={d().targetRange.min} max={d().targetRange.max} step={0.1} major={1} from={d().nowKg} tone={tone()} onChange={(kg) => s.act("target", { kg })} />
        <div class="goal-links">
          <label class="goal-link"><span class="lbl">{d().byDate ? "Target date" : "Maintain until"}</span><span><b>{short(d().endsOn)}</b></span>
            <input type="date" aria-label="Target date" min={d().soonest} value={d().endsOn} onChange={(e) => { if (e.currentTarget.value) s.act("date", { on: e.currentTarget.value }); }} /></label>
          <Show when={paceUnit() === "pct"} fallback={
            <label class="goal-link"><span class="lbl">{d().gap > 0 ? "Surplus a day" : "Deficit a day"}</span><span><input {...numberField()} aria-label="Energy a day against your burn" value={Math.round(toU(Math.abs(d().gap)))} onChange={(e) => { const v = typed(e); if (v !== null) s.act("gap", { kcal: fromU(Math.abs(v)) * (d().gap > 0 ? 1 : -1) }); e.currentTarget.value = String(Math.round(toU(Math.abs(d().gap)))); }} />{unit()}</span></label>}>
            <label class="goal-link"><span class="lbl">Change a week</span><span><input {...numberField("signed")} aria-label="Change a week in %" value={d().pacePct.toFixed(2)} onChange={(e) => { const pct = typed(e); if (pct !== null) s.act("pace", { pct }); e.currentTarget.value = d().pacePct.toFixed(2); }} />%</span></label>
          </Show>
        </div>
        <div class="goal-modes">
          <Seg label="What the pace bar holds" value={d().holding} onChange={(what) => s.act("hold", { what })} options={[{ v: "weight", label: "Hold weight" }, { v: "date", label: "Hold date" }]} />
          <Seg label="Pace in" value={paceUnit()} onChange={setPaceUnit} options={[{ v: "pct", label: "%", aria: "Percent of body weight a week" }, { v: "kcal", label: unit(), aria: "Energy a day" }]} />
        </div>
        <div class="goal-pace">
          <div aria-hidden="true"><For each={d().zones}>{(z, i) => { const a = i() ? d().zones[i() - 1].to! : PACE.min, b = Math.min(PACE.max, z.to ?? PACE.max); return <i data-usual={z.usual ? "" : undefined} data-in={d().zone === z.name ? "" : undefined} style={{ flex: b - a, "--tone": TONE[z.way] }} />; }}</For></div>
          <input type="range" min={PACE.min} max={PACE.max} step="0.01" value={d().pacePct} aria-label="Pace, % of body weight per week" aria-valuetext={`${d().zone}, ${sign(d().pacePct)}% a week`}
            onPointerDown={() => { sliding = undefined; }} onChange={(e) => { sliding = undefined; e.currentTarget.value = String(d().pacePct); }}
            onInput={(e) => { const v = +e.currentTarget.value; slidePace(paceUnit() === "pct" ? Math.round(v * 20) / 20 : inEnergy(v)); }} />
        </div>
        <div class="goal-zone"><span>Lose</span><b>{d().zone}<Show when={d().pacePct}> · {sign(d().kgPerWeek)} kg/wk</Show></b><span>Gain</span></div>
        <div class="goal-aims" role="group" aria-label="Presets"><For each={d().aims}>{(a) =>
          <button aria-pressed={d().aim === a.aim} style={{ "--tone": AIM_TONE[a.aim] }} onClick={() => s.act("aim", { is: a.aim })}>{a.name}</button>}</For></div>
      </section>

      <section class="goal-sec">
        <div class="goal-row"><div><span class="lbl">Eat a day</span><div class="goal-fig" style={{ color: "var(--c-energy)" }}>{E(d().budget)} <small>{unit()}</small></div></div>
          <span class="goal-side">{Math.abs(d().gap) < 25 ? "Same as you burn" : `${E(Math.abs(d().gap))} ${d().gap < 0 ? "deficit" : "surplus"}`}</span></div>
        <Show when={d().tooLow}><span class="goal-warn">Under the {E(d().leastKcal)} {unit()} minimum</span></Show>
        <div class="gl2-h"><span class="lbl">Split · drag to adjust</span><span class="mono">{(d().grams.p / d().nowKg).toFixed(1)} g protein per kg</span></div>
        <Seg class="gl2-pre jf-fill" label="Split preset" value={d().splitName} onChange={(n) => { const to = d().splits.find(x => x.name === n)?.split; if (to) s.act("split", { to: { ...to } }); }} options={[...d().splits.map(x => x.name), "Custom"].map((n) => ({ v: n, label: n }))} />
        <SplitBar split={d().split} onChange={(to) => s.act("split", { to: { ...to } })} />
        <div class="gl2-mac"><For each={[{ k: "p", n: "Protein" }, { k: "c", n: "Carbs" }, { k: "f", n: "Fat" }] as const}>{(x) => <div class="gl2-g">
          <span class="mono gl2-v">{d().grams[x.k]} g</span>
          <span class="gl2-pct"><button aria-label={`Less ${x.n}`} onClick={() => s.act("macro", { macro: x.k, by: -5 })}><Minus size={12} /></button><button aria-label={`More ${x.n}`} onClick={() => s.act("macro", { macro: x.k, by: 5 })}><Plus size={12} /></button></span></div>}</For></div>
      </section>

      <section class="goal-sec"><span class="lbl">Your plan</span>
        <GoalChart points={s.line("plan")} before={s.line("before")} from={d().startsOn} pace={d().kgPerWeek} tone={tone()} index={lifting().index} /></section>

      <section class="goal-sec">
        <div class="goal-row"><span class="lbl">Strength goal by {short(d().endsOn)}</span><Show when={lifting().chosen && lifting().is !== "Likely"}><button class="goal-src" onClick={() => s.act("strength", { rate: null })}>Use likely</button></Show></div>
        <div class="goal-pace goal-lift-bar">
          <div aria-hidden="true"><i style={alongBar(lifting().rates, lifting().likely)} /></div>
          <input type="range" min={lifting().rates.min} max={lifting().rates.max} step="0.1" value={lifting().rate} aria-label="Strength goal, % a month" aria-valuetext={`${lifting().is}, ${sign(lifting().byEndPct, 0)}%`} onInput={(e) => s.act("strength", { rate: +e.currentTarget.value })} />
        </div>
        <div class="goal-zone goal-lift"><span>Weaker</span><b>{lifting().is} · {sign(Math.round(lifting().byEndPct), 0)}%</b><span>Stronger</span></div>
        <Show when={lifting().lifts.length}><div class="goal-lifts"><For each={lifting().lifts}>{(l) => <div><span>{l.exercise}</span><span class="mono">{Math.round(l.best)} → <b>{Math.round(l.growsTo)}</b> kg</span></div>}</For></div></Show>
        <Show when={lifting().warning}><span class="goal-warn">{lifting().warning}</span></Show>
      </section>

      </Show>
      <Show when={d().ready && d().nextFrom}><section class="goal-sec"><span class="lbl">Starts</span>
        <Seg class="jf-fill" label="Starts" value={d().queued ? "after" : "today"} onChange={(v) => s.act("queue", { on: v === "after" })} options={[{ v: "today", label: "Today" }, { v: "after", label: `After this goal, ${short(d().nextFrom!)}` }]} /></section></Show>

      <Show when={d().hasPast}><section>
        <button class="goal-more" onClick={() => open({ name: "training" })}><span>Training</span><ChevronRight size={16} /></button>
        <button class="goal-more" onClick={() => open({ name: "pastGoals" })}><span>Past goals</span><ChevronRight size={16} /></button>
        <Show when={d().running}><button class="goal-more" onClick={() => open({ name: "endGoal" })}><span>End this goal</span><ChevronRight size={16} /></button></Show></section></Show>
    </Paced></div>
  </Full>;
}
