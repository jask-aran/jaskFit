import { Button } from "@/components/ui/controls";
import { ChevronRight, Minus, Plus } from "lucide-solid";
import { For, Show, createMemo, createSignal, onCleanup } from "solid-js";
import { createStore } from "solid-js/store";
import { state, saveGoal, saveSettings, putEvent } from "../store/store";
import { energyOn, weightTrend, expenditure, strength, trendOn, diary, activeGoal } from "../store/derived";
import { AIMS, WARNING_TEXT, expectedStrength, fitStrengthPrior, phaseOf, plannedPath, queueGoal, review, strengthTarget, warnings, type StrengthChoice } from "../domain/periods";
import { daysBetween, gramsFromSplit, PRESETS, goalHistory, minimumBudget, addDays, parseKey, dateKey } from "../domain/calc";
import { workouts } from "../domain/workout";
import { sessions as liftSessions } from "../domain/progress";
import { uid } from "../domain/id";
import { profileOn } from "../domain/profile";
import { HOLD_PCT, adjustMacro, endOn, goalSource, moveMacroBoundary, openGoal, projectGoal, signedPace, withPace } from "../machines/goal";
import { back, close, E, unit, toU, fromU } from "../ctx";
import { Full, Seg, toast } from "../ui/kit";
import { createSheetSubmission } from "./submit";
import { Ruler } from "../ui/Ruler";
import GoalChart, { type PlanPoint } from "../ui/GoalChart";
import "../ui/trends.css";
import "../ui/goal.css";

const fmtD = (k: string) => parseKey(k).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
const short = (k: string) => parseKey(k).toLocaleDateString("en-AU", { day: "numeric", month: "short", ...(k.slice(0, 4) !== dateKey(Date.now()).slice(0, 4) ? { year: "2-digit" } : {}) });
const sign = (x: number, digits = 2) => (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x).toFixed(digits);

// The pace bar's stretches, in % of body weight a week. The usual ranges are the ones worth aiming for.
const PACE = { min: -1.5, max: 1 } as const;
const ZONES = [
  { to: -1, name: "Hard cut", tone: "var(--lose)" }, { to: -0.5, name: "Cut", tone: "var(--lose)", usual: true }, { to: -HOLD_PCT, name: "Slow cut", tone: "var(--lose)" },
  { to: HOLD_PCT, name: "Maintain", tone: "var(--hold)", usual: true },
  { to: 0.25, name: "Slow gain", tone: "var(--gain)" }, { to: 0.5, name: "Lean gain", tone: "var(--gain)", usual: true }, { to: Infinity, name: "Fast gain", tone: "var(--gain)" },
] as { to: number; name: string; tone: string; usual?: true }[];
// A pace on an edge belongs to the usual range beside it.
const zoneOf = (pct: number) => { const p = Math.round(pct * 100) / 100; return ZONES.findIndex((z, i) => i === 0 ? p < z.to : i === 2 ? p <= z.to : i === 3 ? p < z.to : i === 4 ? p < z.to : p <= z.to); };

// New goal, top to bottom as you'd work it out: what you burn, where you want to be and how fast, what that means
// eating and how it splits, then the plan drawn out and what it means for your lifts. One pace covers losing, holding
// and gaining; target, date and pace are tied together (machines/goal.ts), and the presets only move those controls.
export default function Goals() {
  const { busy, submit } = createSheetSubmission();
  const at = Date.now(), from = dateKey(at);
  // One burn figure for the whole screen: the expenditure model's, or the profile formula before there's a weigh-in.
  const est = () => expenditure().on(from);
  const now = () => { const b = energyOn()(from), e = est(); return e ? { ...b, kcal: e.kcal, confidence: Math.max(b.confidence, 0.01) } : b; };
  const base = now();
  const editor = openGoal(state.events, at, base);
  const [form, setForm] = createStore(editor.initial);
  const profile = () => profileOn(state.settings, from);
  const preview = createMemo(() => projectGoal(form, from, now(), profile()));
  const pace = () => signedPace(form, preview()), kgWeek = () => pace() / 100 * preview().kg;
  const end = () => endOn(form, preview(), from), days = () => Math.max(7, daysBetween(from, end()));
  const zone = () => ZONES[zoneOf(pace())] ?? ZONES[3], tone = () => zone().tone;
  // Crossing between losing and gaining keeps the date for the rest of that drag, so the target slides with the thumb.
  let keep: string | undefined;
  const setPace = (pct: number, dragging = false) => {
    const crossed = form.mode === "byDate" && (Math.abs(pct) < HOLD_PCT || !preview().byDate || Math.sign(pct) !== Math.sign(pace()));
    if (dragging && crossed) keep ??= end();
    setForm(withPace(form, preview(), pct, from, dragging ? keep : undefined));
  };
  const minKcal = () => minimumBudget(profile());
  const g = () => gramsFromSplit(budget(), form.split);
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
  const pickAim = (k: keyof typeof AIMS) => { const a = AIMS[k]; setChoice(a.strength); setForm("split", { ...PRESETS[a.split] }); setPace(a.pacePct); };
  const AIM_TONE = { lose: "var(--lose)", recomp: "var(--hold)", lean: "var(--gain)", fast: "var(--gain)" } as const;

  // ---- The goal period this makes (Goal model board): the budget path, and the strength to expect at this pace.
  const current = () => activeGoal(from);
  const [choice, setChoice] = createSignal<StrengthChoice>(current()?.strength?.kind === "hold" ? "hold" : "expected");
  const [perWeek, setPerWeek] = createSignal(current()?.sessionsPerWeek ?? 3);
  // Queue: start this goal the day after the current one ends, instead of today.
  const currentEnd = () => { const c = current(), e = c && (c.targetDate ?? c.until); return e && e >= from ? e : undefined; };
  const [queued, setQueued] = createSignal(false);
  const startsOn = () => queued() && currentEnd() ? addDays(currentEnd()!, 1) : from, later = () => daysBetween(from, startsOn());
  const pastPeriods = createMemo(() => goalHistory(state.events, energyOn(), weightTrend().filter(w => w.date <= from))
    .filter(h => h.to && h.actual !== undefined).map(h => ({ pacePct: h.actual! / (h.gp.baseline?.kg ?? 80) * 100,
      strengthPctPerMonth: (() => { const a = strength().find(w => w.week >= h.gp.from), b = strength().filter(w => w.week <= h.to!).at(-1); return a && b ? (b.index / a.index - 1) * 100 * 30.44 / Math.max(7, daysBetween(a.week, b.week)) : 0; })() })).reverse());
  const prior = createMemo(() => fitStrengthPrior(pastPeriods()));
  const target = () => strengthTarget(choice(), pace(), prior(), perWeek());
  const plan = createMemo(() => {
    const e = est(); if (!e || form.mode !== "byDate" || !preview().byDate) return undefined;
    const g = { from, targetKg: preview().target, targetDate: preview().date, path: "percent" as const, pacePct: pace() };
    return plannedPath(g, { ...e, fat: e.fat * preview().kg / e.mass, lean: e.lean * preview().kg / e.mass }, profile().activity, days());
  });
  const budget = () => plan()?.[0]?.budget ?? preview().kcal, burn = () => preview().maintenance, gap = () => budget() - burn();
  // The path's last day has nothing left to change, so its budget is the one from the last full day of change.
  const points = createMemo((): PlanPoint[] => {
    const pl = plan(), n = 24;
    if (!pl) return Array.from({ length: n + 1 }, (_, i) => { const d = days() * i / n; return { day: d, kg: preview().kg + kgWeek() * d / 7, eat: budget(), burn: burn() }; });
    let moving = pl.length - 1; while (moving > 0 && Math.abs(pl[moving].kg - pl[moving - 1].kg) <= 1e-6) moving--;
    moving = Math.max(0, moving - 2);
    return Array.from({ length: n + 1 }, (_, i) => { const d = Math.round((pl.length - 1) * i / n), q = pl[Math.min(d, moving)]; return { day: d, kg: pl[d].kg, eat: q.budget, burn: q.burn }; });
  });
  const low = () => Math.min(...points().map(q => q.eat)) < minKcal();
  const strengthWarning = () => warnings(pace(), target(), [], profile(), prior(), perWeek()).find(w => w === "stretch" || w === "holdHard");
  // Your main lifts now and where that strength target puts them by the end, as estimated one-rep maxes.
  const growth = () => { const t = target(); return t.kind === "grow" ? (1 + t.pctPerMonth / 100) ** (days() / 30.44) : 1; };
  const mainLifts = createMemo(() => {
    const since = parseKey(addDays(from, -56)).getTime(), sets = new Map<string, number>();
    for (const w of workouts(state.events)) if (w.status === "completed" && w.at >= since) for (const s of w.sets) if (s.kind === "strength" && !s.warmup && s.loadKg > 0) sets.set(s.exercise, (sets.get(s.exercise) ?? 0) + 1);
    return [...sets].sort((a, b) => b[1] - a[1]).slice(0, 3).flatMap(([name]) => {
      const best = Math.max(0, ...liftSessions(state.events, name).filter(s => s.at >= since).map(s => s.e1rm ?? 0)); return best ? [{ name, best }] : []; });
  });
  const start = () => {
    if (!preview().valid) return;
    const next = editor.build(form, now(), profile()), s0 = strength().at(-1)?.index;
    const goal = { ...next.goal, phase: phaseOf(pace()), strength: target(), sessionsPerWeek: perWeek(),
      ...(form.mode === "byDate" ? preview().byDate ? { pacePct: Math.round(pace() * 1000) / 1000, path: "percent" as const, kcal: Math.round(budget()) } : { until: end() } : {}),
      ...(next.goal.baseline && s0 ? { baseline: { ...next.goal.baseline, strength: s0 } } : {}) } as typeof next.goal;
    const q = queued() && currentEnd() ? startsOn() : undefined;
    return submit(() => saveGoal(q ? { goal: queueGoal(goal, q, current()!.id, state.events.find(e => e.kind === "goal" && e.from === q)?.id ?? uid()), original: goalSource(state.events, q) } : { ...next, goal }),
      () => { close(); toast(q ? `Next goal starts ${fmtD(q)}` : "New goal started"); });
  };
  // ---- The goal running now, to end by hand, and past periods with their review.
  const endNow = () => { const g = current(); if (!g) return;
    putEvent({ ...g, ended: from }, g).then(() => { close(); toast("Goal ended"); }).catch((e) => toast("Couldn't save: " + (e as Error).message)); };
  const [opened, setOpened] = createSignal<string | undefined>();
  const reviewOf = (g: Parameters<typeof review>[0], to: string) => review(g, to, {
    trendOn: trendOn(), budget: (d) => diary().day(d).target?.kcal ?? g.kcal,
    intake: (d) => { const i = energyOn().intake(d); return { kcal: i.kcal, logged: i.status === "complete" || i.status === "inferred" }; },
    strengthOn: (d) => strength().filter(w => w.week <= d).at(-1)?.index,
    sessions: (a, b) => workouts(state.events).filter(w => w.status === "completed" && dateKey(w.at) >= a && dateKey(w.at) <= b).length,
  });
  const history = createMemo(() => goalHistory(state.events, energyOn(), weightTrend().filter(w => w.date <= from)));
  const [showPast, setShowPast] = createSignal(false);

  const kgRange = { min: Math.max(30, Math.floor(base.kg) - 35), max: Math.ceil(base.kg) + 35 };
  const noWeight = () => form.mode === "byDate" && !(form.currentKg! > 0);
  const kj = () => unit() === "kJ";
  const typed = (e: { currentTarget: HTMLInputElement }) => e.currentTarget.value === "" ? undefined : +e.currentTarget.value;
  return <Full title="New goal" onBack={back} pane
    action={<button class="mono gl2-unit" onClick={() => saveSettings({ unit: kj() ? "kcal" : "kJ" })}>{unit()} ⇄</button>}
    foot={<Button variant="primary" size="lg" class="block" disabled={busy() || !preview().valid} onClick={start}>{noWeight() ? "Enter your weight now" : "Start this goal"}</Button>}>
    <div class="goal" style={{ "--tone": tone() }}>
      <div class="goal-row">
        <div><span class="lbl">You burn a day</span><div class="goal-fig">{E(burn())} <small>{est() ? `±${E(est()!.hi - est()!.kcal)} ` : ""}{unit()}</small></div></div>
        <label class="goal-now" data-missing={noWeight() ? "" : undefined}><span class="lbl">Now</span><span><input inputmode="decimal" type="number" step="0.1" aria-label="Current weight" placeholder={base.kg.toFixed(1)} value={form.currentKg ?? ""} onInput={(e) => setForm("currentKg", typed(e))} />kg</span></label>
      </div>

      <section class="goal-sec">
        <Seg class="jf-fill" label="Goal" value={form.mode} onChange={mode => setForm({ mode, ...(mode === "byIntake" && form.intake === undefined ? { intake: Math.round(budget()) } : {}) })} options={[{ v: "byDate", label: "Weight by date" }, { v: "byIntake", label: "Set my intake" }]} />
        <Show when={form.mode === "byDate"} fallback={<>
          <label class="goal-target"><span class="lbl">Eat a day · {unit()}</span><input inputmode="decimal" type="number" aria-label="Daily intake" value={form.intake === undefined ? "" : Math.round(toU(form.intake))} onInput={(e) => { const v = typed(e); setForm("intake", v === undefined ? undefined : fromU(v)); }} /></label>
          <Show when={unit()} keyed>{(_) => <Ruler label="Daily intake scale" value={form.intake === undefined ? undefined : toU(form.intake)} min={kj() ? 4000 : 1000} max={kj() ? 24000 : 6000} step={kj() ? 50 : 10} major={kj() ? 500 : 100} from={toU(burn())} tone={tone()} onChange={(v) => setForm("intake", fromU(v))} />}</Show>
        </>}>
          <label class="goal-target"><span class="lbl">Target weight · kg</span><input inputmode="decimal" type="number" step="0.1" aria-label="Target weight" value={form.targetKg ?? ""} onInput={(e) => setForm("targetKg", typed(e))} /></label>
          <Ruler label="Target weight scale" value={form.targetKg} {...kgRange} step={0.1} major={1} from={preview().kg} tone={tone()} onChange={(v) => setForm("targetKg", v)} />
        </Show>
        <div class="goal-links">
          <Show when={form.mode === "byDate"} fallback={<div class="goal-link"><span class="lbl">In 12 weeks</span><span><b>{(preview().kg + kgWeek() * 12).toFixed(1)}</b>kg</span></div>}>
            <label class="goal-link"><span class="lbl">{preview().byDate ? "Target date" : "Hold until"}</span><span><b>{short(addDays(end(), later()))}</b></span>
              <input type="date" aria-label="Target date" min={addDays(from, 7 + later())} value={addDays(end(), later())} onChange={(e) => { if (e.currentTarget.value) setForm("schedule", { kind: "date", date: addDays(e.currentTarget.value, -later()) }); }} /></label>
          </Show>
          <label class="goal-link"><span class="lbl">Change a week</span><span><input type="number" inputmode="text" step="0.05" aria-label="Change a week in kg" value={kgWeek().toFixed(2)} onChange={(e) => { const v = typed(e); if (v !== undefined && Number.isFinite(v)) setPace(Math.max(-3, Math.min(3, v / preview().kg * 100))); e.currentTarget.value = kgWeek().toFixed(2); }} />kg</span></label>
        </div>
        <div class="goal-pace">
          <div aria-hidden="true"><For each={ZONES}>{(z, i) => { const a = i() ? ZONES[i() - 1].to : PACE.min, b = Math.min(PACE.max, z.to); return <i data-usual={z.usual ? "" : undefined} data-in={zone() === z ? "" : undefined} style={{ flex: b - a, "--tone": z.tone }} />; }}</For></div>
          <input type="range" min={PACE.min} max={PACE.max} step="0.05" value={pace()} aria-label="Pace, % of body weight per week" aria-valuetext={`${zone().name}, ${sign(pace())}% a week`}
            onPointerDown={() => { keep = undefined; }} onInput={(e) => setPace(+e.currentTarget.value, true)} onChange={() => { keep = undefined; }} />
        </div>
        <div class="goal-zone"><span>Lose</span><b>{zone().name}<Show when={pace()}> · {sign(pace())}%/wk</Show></b><span>Gain</span></div>
        <div class="goal-aims" role="group" aria-label="Presets"><For each={Object.entries(AIMS) as [keyof typeof AIMS, (typeof AIMS)[keyof typeof AIMS]][]}>{([k, a]) =>
          <button aria-pressed={Math.abs(pace() - a.pacePct) < 0.03} style={{ "--tone": AIM_TONE[k] }} onClick={() => pickAim(k)}>{a.label}</button>}</For></div>
      </section>

      <section class="goal-sec">
        <div class="goal-row"><Show when={form.mode === "byDate"} fallback={<span class="lbl">Against your burn</span>}><div><span class="lbl">Eat a day</span><div class="goal-fig" style={{ color: "var(--c-energy)" }}>{E(budget())} <small>{unit()}</small></div></div></Show>
          <span class="goal-side">{Math.abs(gap()) < 25 ? "Same as you burn" : `${E(Math.abs(gap()))} ${gap() < 0 ? "deficit" : "surplus"}`}</span></div>
        <Show when={low()}><span class="goal-warn">Under the {E(minKcal())} {unit()} minimum</span></Show>
        <div class="gl2-h"><span class="lbl">Split</span><span class="mono">{(g().p / preview().kg).toFixed(1)} g protein per kg</span></div>
        <Seg class="gl2-pre jf-fill" label="Split preset" value={presetName()} onChange={(n) => n !== "Custom" && setForm("split", { ...PRESETS[n as keyof typeof PRESETS] })} options={[...Object.keys(PRESETS), "Custom"].map((n) => ({ v: n, label: n }))} />
        <div class="gl2-mac gl2-mac-h"><For each={[{ k: "p", n: "Protein", col: "var(--p)" }, { k: "c", n: "Carbs", col: "var(--c)" }, { k: "f", n: "Fat", col: "var(--f)" }] as const}>{(x) => <div class="lbl" style={{ color: x.col }}>{x.n} <span class="mono">{form.split[x.k]}%</span></div>}</For></div>
        <div class="gl2-bar" ref={bar}>
          <i style={{ width: `${form.split.p}%`, background: "var(--p)" }} /><i style={{ width: `${form.split.c}%`, background: "var(--c)" }} /><i style={{ width: `${form.split.f}%`, background: "var(--f)" }} />
          <b style={{ left: `${form.split.p}%` }} onPointerDown={drag(0)} aria-label="Protein and carbs boundary" /><b style={{ left: `${form.split.p + form.split.c}%` }} onPointerDown={drag(1)} aria-label="Carbs and fat boundary" />
        </div>
        <div class="gl2-mac"><For each={[{ k: "p", n: "Protein" }, { k: "c", n: "Carbs" }, { k: "f", n: "Fat" }] as const}>{(x) => <div class="gl2-g">
          <span class="mono gl2-v">{g()[x.k]} g</span>
          <span class="gl2-pct"><button aria-label={`Less ${x.n}`} onClick={() => bump(x.k, -5)}><Minus size={12} /></button><button aria-label={`More ${x.n}`} onClick={() => bump(x.k, 5)}><Plus size={12} /></button></span></div>}</For></div>
      </section>

      <section class="goal-sec"><span class="lbl">Your plan</span>
        <GoalChart points={points()} past={weightTrend()} from={startsOn()} pace={kgWeek()} tone={tone()} /></section>

      <section class="goal-sec">
        <div class="goal-row"><span class="lbl">Your lifts by {short(addDays(end(), later()))}</span><span class="goal-side" style={{ "--tone": "var(--c-train)" }}>{target().kind === "hold" ? "Same strength" : `${sign((growth() - 1) * 100, 0)}%`}</span></div>
        <Seg class="jf-fill" label="Strength target" value={choice()} onChange={setChoice} options={[{ v: "hold", label: "Hold" }, { v: "expected", label: "Expected" }, { v: "push", label: "Push" }]} />
        <Show when={mainLifts().length}><div class="goal-lifts"><For each={mainLifts()}>{(l) => <div><span>{l.name}</span><span class="mono">{Math.round(l.best)} → <b>{Math.round(l.best * growth())}</b> kg</span></div>}</For></div></Show>
        <Show when={strengthWarning()}>{(w) => <span class="goal-warn">{WARNING_TEXT[w()]}</span>}</Show>
        <div class="goal-row" style={{ "align-items": "center" }}><span>Sessions a week</span><span class="goal-step"><button aria-label="Fewer sessions" onClick={() => setPerWeek(Math.max(0, perWeek() - 1))}><Minus size={16} /></button><b class="mono">{perWeek()}</b><button aria-label="More sessions" onClick={() => setPerWeek(Math.min(14, perWeek() + 1))}><Plus size={16} /></button></span></div>
      </section>

      <Show when={currentEnd()}><section class="goal-sec"><span class="lbl">Starts</span>
        <Seg class="jf-fill" label="Starts" value={queued() ? "after" : "today"} onChange={(v) => setQueued(v === "after")} options={[{ v: "today", label: "Today" }, { v: "after", label: `After this goal, ${short(addDays(currentEnd()!, 1))}` }]} /></section></Show>

      <Show when={history().length}><section>
        <button class="goal-more" aria-expanded={showPast()} onClick={() => setShowPast(!showPast())}><span>Goal history</span><ChevronRight size={16} /></button>
        <Show when={showPast()}>
      <For each={history()}>{(h, i) => <div class="gl2-hi">
        <Show when={i() < history().length - 1}><span class="gl2-line" /></Show><span class="gl2-dot" data-on={i() === 0 && !h.to ? "" : undefined} />
        <div><div class="gl2-hn" data-on={i() === 0 && !h.to ? "" : undefined}>{h.gp.targetKg ? `${h.gp.targetKg} kg${h.gp.targetDate ? " by " + parseKey(h.gp.targetDate).toLocaleDateString("en-AU", { day: "numeric", month: "short" }) : ""}` : `Eat ${E(h.gp.kcal)}`}</div><div class="mono gl2-hd">{fmtD(h.gp.from)} → {h.to ? fmtD(h.to) : ""} · {E(h.gp.kcal).replace(/ .*/, "")}</div></div>
        <div class="mono gl2-ha">{h.actual !== undefined ? `${h.actual.toFixed(1)} / ${h.target.toFixed(1)}` : "no data yet"}</div>
        <button class="goal-review-link" onClick={() => setOpened(opened() === h.gp.id ? undefined : h.gp.id)}>{opened() === h.gp.id ? "Hide review" : "Review"}</button>
        <Show when={opened() === h.gp.id}>{(_) => { const r = reviewOf(h.gp, h.to ?? from); return <div class="goal-review">
          <span><b>Outcome</b> {r.outcome.startKg?.toFixed(1) ?? "—"} → {r.outcome.endKg?.toFixed(1) ?? "—"} kg{r.outcome.pacePct !== undefined ? ` · ${r.outcome.pacePct.toFixed(2)}%/wk` : ""}{r.outcome.plannedPct !== undefined ? ` (planned ${r.outcome.plannedPct.toFixed(2)})` : ""}</span>
          <span><b>Eating</b> {r.eating.loggedDays}/{r.eating.days} days logged · {r.eating.withinDays} within ±150{r.eating.avgKcal ? ` · avg ${E(r.eating.avgKcal)} of ${E(r.eating.avgBudget!)}` : ""}</span>
          <span><b>Strength</b> {r.strength.change !== undefined ? `${r.strength.change > 0 ? "+" : ""}${r.strength.change.toFixed(1)}%` : "—"}{r.strength.met !== undefined ? (r.strength.met ? " · on target" : " · below target") : ""}</span>
          <span><b>Training</b> {r.training.perWeek.toFixed(1)}/wk{r.training.target ? ` of ${r.training.target}` : ""}</span></div>; }}</Show>
      </div>}</For>
          <Show when={current()}><Button variant="secondary" class="block" onClick={endNow}>End the current goal</Button></Show>
        </Show></section></Show>
    </div>
  </Full>;
}
