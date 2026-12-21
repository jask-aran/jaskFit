import { Button } from "@/components/ui/controls";
import { Minus, Plus } from "lucide-solid";
import { For, Show, createMemo, onCleanup } from "solid-js";
import { createStore } from "solid-js/store";
import { state, saveGoal, saveSettings, putEvent } from "../store/store";
import { energyOn, weightTrend, expenditure, strength, trendOn, diary, activeGoal } from "../store/derived";
import { AIMS, WARNING_TEXT, expectedStrength, fitStrengthPrior, phaseOf, plannedPath, queueGoal, review, strengthTarget, warnings, type StrengthChoice } from "../domain/periods";
import { daysBetween } from "../domain/calc";
import { workouts } from "../domain/workout";
import type { LiftTarget } from "../domain/types";
import { createSignal } from "solid-js";
import { gramsFromSplit, PRESETS, goalHistory, minimumBudget, addDays, parseKey, dateKey } from "../domain/calc";
import { uid } from "../domain/id";
import { profileOn } from "../domain/profile";
import { adjustMacro, moveMacroBoundary, openGoal, projectGoal, goalSource } from "../machines/goal";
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
  // ---- A goal period: one pace sets the weight path, the intake and the strength you can expect (Goal model board).
  const current = () => activeGoal(from);
  const [aim, setAim] = createSignal<keyof typeof AIMS | undefined>();
  const [choice, setChoice] = createSignal<StrengthChoice>("expected");
  const [sessions, setSessions] = createSignal(current()?.sessionsPerWeek ?? 3);
  // Queue: start this goal the day after the current one ends, instead of today.
  const currentEnd = () => { const g = current(); if (!g) return undefined; return g.ended ?? g.targetDate ?? g.until; };
  const [queued, setQueued] = createSignal(false);
  // Lift targets: a weight for reps on a lift you do, optionally by a date.
  const [lifts, setLifts] = createSignal<LiftTarget[]>(current()?.lifts ?? []);
  const liftNames = createMemo(() => { const out: string[] = []; for (const w of workouts(state.events).slice().reverse()) for (const x of w.sets) if (x.kind === "strength" && !out.includes(x.exercise)) out.push(x.exercise); return out.slice(0, 30); });
  const pace = () => form.mode === "byIntake" ? preview().pace / preview().kg * 100 : (preview().target >= preview().kg ? 1 : -1) * preview().rate;
  const pastPeriods = createMemo(() => goalHistory(state.events, energyOn(), weightTrend().filter(w => w.date <= from))
    .filter(h => h.to && h.actual !== undefined).map(h => ({ pacePct: h.actual! / (h.gp.baseline?.kg ?? 80) * 100,
      strengthPctPerMonth: (() => { const a = strength().find(w => w.week >= h.gp.from), b = strength().filter(w => w.week <= h.to!).at(-1); return a && b ? (b.index / a.index - 1) * 100 * 30.44 / Math.max(7, daysBetween(a.week, b.week)) : 0; })() })).reverse());
  const prior = createMemo(() => fitStrengthPrior(pastPeriods()));
  const expected = () => expectedStrength(pace(), prior(), sessions());
  const target = () => strengthTarget(choice(), pace(), prior(), sessions());
  const est = () => expenditure().on(from);
  const plan = createMemo(() => {
    const e = est(); if (!e || form.mode !== "byDate" || !preview().byDate) return undefined;
    const g = { from, targetKg: preview().target, targetDate: preview().date, path: "percent" as const, pacePct: pace() };
    return plannedPath(g, { ...e, fat: e.fat * preview().kg / e.mass, lean: e.lean * preview().kg / e.mass }, profile().activity, Math.max(7, daysBetween(from, preview().date)));
  });
  const budgetNow = () => plan()?.[0]?.budget ?? preview().kcal;
  const goalWarnings = () => warnings(pace(), target(), plan()?.map(d => d.budget) ?? [preview().kcal], profile(), prior(), sessions());
  const pickAim = (k: keyof typeof AIMS) => {
    const a = AIMS[k]; setAim(k); setChoice(a.strength);
    setForm("split", { ...PRESETS[a.split] });
    if (k === "recomp") { setForm("mode", "byIntake"); setForm("intake", Math.round(preview().maintenance)); return; }
    setForm("mode", "byDate");
    const kg = preview().kg, dir = a.pacePct > 0 ? 1 : -1;
    setForm("targetKg", Math.round((kg + dir * Math.max(2, Math.abs(a.pacePct) / 100 * kg * 12)) * 2) / 2);
    setForm("schedule", { kind: "rate", percent: Math.abs(a.pacePct) });
  };
  const start = () => {
    if (!preview().valid) return;
    const next = editor.build(form, energyOn()(from), profile());
    const s0 = strength().at(-1)?.index;
    const period = {
      phase: phaseOf(pace()), strength: target(), sessionsPerWeek: sessions(),
      ...(form.mode === "byDate" && preview().byDate ? { pacePct: Math.round(pace() * 1000) / 1000, path: "percent" as const, kcal: Math.round(budgetNow()) } : {}),
      ...(aim() === "recomp" && form.mode === "byIntake" ? { until: addDays(from, 7 * (AIMS.recomp.weeks ?? 12)) } : {}),
      ...(next.goal.baseline && s0 ? { baseline: { ...next.goal.baseline, strength: s0 } } : {}),
    };
    const end = currentEnd(), q = queued() && end && end >= from ? addDays(end, 1) : undefined;
    const goal = { ...next.goal, ...period, ...(lifts().length ? { lifts: lifts() } : {}), } as typeof next.goal;
    return submit(() => saveGoal(q ? { goal: queueGoal(goal, q, current()!.id, state.events.find(e => e.kind === "goal" && e.from === q)?.id ?? uid()), original: goalSource(state.events, q) } : { ...next, goal }), () => { close(); toast(q ? `Next goal starts ${fmtD(q)}` : "New goal started"); });
  };
  // ---- The goal running now, to end by hand, and past periods with their review.
  const endNow = () => { const g = current(); if (!g) return;
    putEvent({ ...g, ended: from }, g).then(() => { close(); toast("Goal ended: easing toward maintenance"); }).catch((e) => toast("Couldn't save: " + (e as Error).message)); };
  const [opened, setOpened] = createSignal<string | undefined>();
  const reviewOf = (g: Parameters<typeof review>[0], to: string) => review(g, to, {
    trendOn: trendOn(), budget: (d) => diary().day(d).target?.kcal ?? g.kcal,
    intake: (d) => { const i = energyOn().intake(d); return { kcal: i.kcal, logged: i.status === "complete" || i.status === "inferred" }; },
    strengthOn: (d) => strength().filter(w => w.week <= d).at(-1)?.index,
    sessions: (a, b) => workouts(state.events).filter(w => w.status === "completed" && dateKey(w.at) >= a && dateKey(w.at) <= b).length,
  });
  const history = createMemo(() => goalHistory(state.events, energyOn(), weightTrend().filter(w => w.date <= from)));
  const sign = (x: number) => (x > 0 ? "+" : x < 0 ? "−" : "±") + Math.abs(x).toFixed(2);
  // One screen: the target (big), the pace that gets there (its kg and % a week ride on the slider), then the numbers
  // that follow from it, all one size: what to eat a day, what you burn, and the date (pick it and the pace follows).
  return <Full title="New goal" onBack={back}
    action={<button class="mono gl2-unit" onClick={() => saveSettings({ unit: unit() === "kcal" ? "kJ" : "kcal" })}>{unit()} ⇄</button>}
    foot={<Button variant="primary" size="lg" class="block" disabled={busy() || !preview().valid} onClick={start}>Start this goal</Button>}>
    <div class="gl3-aims" role="group" aria-label="Aim">
      <For each={Object.entries(AIMS) as [keyof typeof AIMS, (typeof AIMS)[keyof typeof AIMS]][]}>{([k, a]) => <button class="gl3-aim" data-on={aim() === k ? "" : undefined} onClick={() => pickAim(k)}>{a.label}</button>}</For>
    </div>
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
        <div><span class="lbl">Daily target</span><b class="mono">{E(budgetNow())}</b><small class="mono">{unit()}</small></div>
      </Show>
      <div><span class="lbl">Burn est.</span><b class="mono">{E(est()?.kcal ?? preview().maintenance)}</b><small class="mono">{est() ? `±${E(est()!.hi - est()!.kcal)}` : unit()}</small></div>
      <Show when={preview().byDate} fallback={<div><span class="lbl">In 12 wk</span><b class="mono">{(preview().kg + preview().pace * 12).toFixed(1)}</b><small class="mono">kg</small></div>}>
        <label class="gl2-by"><span class="lbl">By</span><b class="mono">{parseKey(preview().date).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}</b><input type="date" min={addDays(from, 7)} value={form.schedule.kind === "date" ? form.schedule.date : preview().date} aria-label="Target date" onChange={(e) => setForm("schedule", { kind: "date", date: e.currentTarget.value })} /></label>
      </Show>
    </div>
    <GoalChart kg0={preview().kg} end={preview().byDate ? preview().target : preview().kg + preview().pace * 12} weeks={preview().weeks} safeWeeks={preview().byDate ? Math.abs(preview().target - preview().kg) / (preview().kg * 0.005) : 12} byDate={preview().byDate} from={from}
      curve={plan() ? (d: number) => plan()![Math.min(plan()!.length - 1, Math.max(0, Math.round(d)))].kg : undefined} />
    <Show when={plan()}>{(pl) => <div class="gl3-lane"><span class="lbl">Budget path</span>
      <span class="mono">Budget {E(pl()[0].budget)} → {E(pl().at(-1)!.budget)} · burn {E(pl()[0].burn)} → {E(pl().at(-1)!.burn)} {unit()}</span></div>}</Show>
    <div class="gl2-h" style={{ "padding-top": "var(--space-xl)" }}><span class="lbl">Strength</span><span class="mono">expect {expected().lo.toFixed(1)} to {expected().hi.toFixed(1)}%/mo</span></div>
    <Seg class="jf-fill" label="Strength target" value={choice()} onChange={setChoice} options={[{ v: "hold", label: "Hold" }, { v: "expected", label: "Expected" }, { v: "push", label: "Push" }]} />
    <div class="gl3-row"><span class="mono">{target().kind === "hold" ? "Stay within 97 to 103" : target().kind === "grow" ? `${(target() as { pctPerMonth: number }).pctPerMonth > 0 ? "+" : ""}${String((target() as { pctPerMonth: number }).pctPerMonth).replace("-", "−")}% a month` : "Off"}</span>
      <span class="gl3-step"><span class="lbl">Sessions/wk</span><button aria-label="Fewer sessions" onClick={() => setSessions(Math.max(0, sessions() - 1))}><Minus size={14} /></button><b class="mono">{sessions()}</b><button aria-label="More sessions" onClick={() => setSessions(Math.min(14, sessions() + 1))}><Plus size={14} /></button></span></div>
    <For each={goalWarnings()}>{(w) => <div class="gl3-warn">{WARNING_TEXT[w]}</div>}</For>
    <div class="gl2-h" style={{ "padding-top": "var(--space-xl)" }}><span class="lbl">Lift targets · optional</span>
      <button class="gl3-more" style={{ "grid-column": "auto" }} disabled={!liftNames().length} onClick={() => setLifts([...lifts(), { exercise: liftNames()[0], kg: 0, reps: 5 }])}>Add a lift</button></div>
    <For each={lifts()}>{(l, i) => <div class="gl3-lift">
      <select aria-label="Lift" value={l.exercise} onChange={(e) => setLifts(lifts().map((x, j) => j === i() ? { ...x, exercise: e.currentTarget.value } : x))}><For each={liftNames()}>{(n) => <option value={n}>{n}</option>}</For></select>
      <input class="mono" type="number" inputmode="decimal" aria-label="Target kg" value={l.kg || ""} placeholder="kg" onInput={(e) => setLifts(lifts().map((x, j) => j === i() ? { ...x, kg: +e.currentTarget.value || 0 } : x))} />
      <span class="mono">×</span>
      <input class="mono" type="number" inputmode="numeric" aria-label="Target reps" value={l.reps} onInput={(e) => setLifts(lifts().map((x, j) => j === i() ? { ...x, reps: Math.max(1, Math.round(+e.currentTarget.value || 1)) } : x))} />
      <button aria-label="Remove lift target" onClick={() => setLifts(lifts().filter((_, j) => j !== i()))}><Minus size={14} /></button>
    </div>}</For>
    <Show when={currentEnd() && currentEnd()! >= from}><label class="gl3-queue"><input type="checkbox" checked={queued()} onChange={(e) => setQueued(e.currentTarget.checked)} />Start after the current goal ends ({fmtD(currentEnd()!)})</label></Show>
    <div class="gl2-h"><span class="lbl">Split the budget</span><span class="mono">P {(g().p / preview().kg).toFixed(1)} g/kg</span></div>
    <Seg class="gl2-pre jf-fill" label="Split preset" value={presetName()} onChange={(n) => n !== "Custom" && setForm("split", { ...PRESETS[n as keyof typeof PRESETS] })} options={[...Object.keys(PRESETS), "Custom"].map((n) => ({ v: n, label: n }))} />
    <div class="gl2-mac gl2-mac-h"><For each={[{ k: "p", n: "Protein", col: "var(--p)" }, { k: "c", n: "Carbs", col: "var(--c)" }, { k: "f", n: "Fat", col: "var(--f)" }] as const}>{(x) => <div class="lbl" style={{ color: x.col }}>{x.n} <span class="mono">{form.split[x.k]}%</span></div>}</For></div>
    <div class="gl2-bar" ref={bar}>
      <i style={{ width: `${form.split.p}%`, background: "var(--p)" }} /><i style={{ width: `${form.split.c}%`, background: "var(--c)" }} /><i style={{ width: `${form.split.f}%`, background: "var(--f)" }} />
      <b style={{ left: `${form.split.p}%` }} onPointerDown={drag(0)} aria-label="Protein and carbs boundary" /><b style={{ left: `${form.split.p + form.split.c}%` }} onPointerDown={drag(1)} aria-label="Carbs and fat boundary" />
    </div>
    <div class="gl2-mac"><For each={[{ k: "p", n: "Protein" }, { k: "c", n: "Carbs" }, { k: "f", n: "Fat" }] as const}>{(x) => <div class="gl2-g">
      <span class="mono gl2-v">{g()[x.k]} g</span>
      <span class="gl2-pct"><button aria-label={`Less ${x.n}`} onClick={() => bump(x.k, -5)}><Minus size={12} /></button><button aria-label={`More ${x.n}`} onClick={() => bump(x.k, 5)}><Plus size={12} /></button></span></div>}</For></div>
    <Show when={current()}><Button variant="secondary" class="block" style={{ "margin-top": "var(--space-2xl)" }} onClick={endNow}>End the current goal</Button></Show>
    <Show when={history().length}>
      <div class="gl2-h" style={{ "padding-top": "var(--space-2xl)" }}><span class="lbl">Goal history</span><span class="mono" style={{ "font-size": "var(--text-label)", color: "var(--faint)" }}>actual vs target kg/wk</span></div>
      <For each={history()}>{(h, i) => <div class="gl2-hi">
        <Show when={i() < history().length - 1}><span class="gl2-line" /></Show><span class="gl2-dot" data-on={i() === 0 && !h.to ? "" : undefined} />
        <div><div class="gl2-hn" data-on={i() === 0 && !h.to ? "" : undefined}>{h.gp.targetKg ? `${h.gp.targetKg} kg${h.gp.targetDate ? " by " + parseKey(h.gp.targetDate).toLocaleDateString("en-AU", { day: "numeric", month: "short" }) : ""}` : `Eat ${E(h.gp.kcal)}`}</div><div class="mono gl2-hd">{fmtD(h.gp.from)} → {h.to ? fmtD(h.to) : ""} · {E(h.gp.kcal).replace(/ .*/, "")}</div></div>
        <div class="mono gl2-ha">{h.actual !== undefined ? `${h.actual.toFixed(1)} / ${h.target.toFixed(1)}` : "no data yet"}</div>
        <button class="gl3-more" onClick={() => setOpened(opened() === h.gp.id ? undefined : h.gp.id)}>{opened() === h.gp.id ? "Hide review" : "Review"}</button>
        <Show when={opened() === h.gp.id}>{(_) => { const r = reviewOf(h.gp, h.to ?? from); return <div class="gl3-review">
          <span><b>Outcome</b> {r.outcome.startKg?.toFixed(1) ?? "—"} → {r.outcome.endKg?.toFixed(1) ?? "—"} kg{r.outcome.pacePct !== undefined ? ` · ${r.outcome.pacePct.toFixed(2)}%/wk` : ""}{r.outcome.plannedPct !== undefined ? ` (planned ${r.outcome.plannedPct.toFixed(2)})` : ""}</span>
          <span><b>Eating</b> {r.eating.loggedDays}/{r.eating.days} days logged · {r.eating.withinDays} within ±150{r.eating.avgKcal ? ` · avg ${E(r.eating.avgKcal)} of ${E(r.eating.avgBudget!)}` : ""}</span>
          <span><b>Strength</b> {r.strength.change !== undefined ? `${r.strength.change > 0 ? "+" : ""}${r.strength.change.toFixed(1)}%` : "—"}{r.strength.met !== undefined ? (r.strength.met ? " · on target" : " · below target") : ""}</span>
          <span><b>Training</b> {r.training.perWeek.toFixed(1)}/wk{r.training.target ? ` of ${r.training.target}` : ""}</span></div>; }}</Show>
      </div>}</For>
    </Show>
  </Full>;
}
