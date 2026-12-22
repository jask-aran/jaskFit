import { For, Show, createMemo, createSignal } from "solid-js";
import { ChevronLeft, ChevronRight } from "lucide-solid";
import { Button } from "@/components/ui/controls";
import { haptic } from "@/components/ui/haptics";
import { activeGoal, expenditure } from "../store/derived";
import { PHASE, STATUS, dayOf, goalName, howLong, goalSpans, lastGoal, liftChanges, maintainFromToday, phase, reviewOf, spanDates, stopGoal, type GoalReview } from "../store/goalPeriods";
import { addDays, daysBetween } from "../domain/calc";
import { easeToBurn, remindDays, type Span } from "../domain/periods";
import { twoPart } from "../workout/names";
import { E, back, close, open, replace, today, toU, unit } from "../ctx";
import { Full, toast } from "../ui/kit";
import GoalTimeline, { kgChange } from "../ui/GoalTimeline";
import { signed } from "../ui/charts";
import { createSheetSubmission } from "./submit";
import "../ui/trends.css";
import "../ui/goal.css";
import "../workout/workout.css";

const Tile = (p: { l: string; v: string; s?: string; gold?: boolean }) => <div class="pn-tile"><span class="lbl">{p.l}</span><b data-gold={p.gold ? "" : undefined}>{p.v}</b><Show when={p.s}><small>{p.s}</small></Show></div>;
const Choice = <T extends string>(p: { label: string; value: T; options: readonly (readonly [T, string])[]; pick: (v: T) => void }) =>
  <div class="wo-chips goal-choice" role="group" aria-label={p.label}><For each={p.options}>{([v, l]) => <button aria-pressed={p.value === v} onClick={() => { haptic("select"); p.pick(v); }}>{l}</button>}</For></div>;
const strengthTile = (r: GoalReview) => <Tile l="Strength" gold v={r.index?.toFixed(1) ?? "—"} s={r.line ? `target ${r.line.lo.toFixed(0)} to ${r.line.hi.toFixed(0)}` : undefined} />;
const weeksIn = (r: GoalReview) => { const n = Math.max(1, Math.round(r.weeks)); return `${n} ${n === 1 ? "week" : "weeks"}`; };
const perWeek = (r: GoalReview) => r.startKg !== undefined && r.outcome.endKg !== undefined && r.weeks >= 1 ? (r.outcome.endKg - r.startKg) / r.weeks : undefined;
const planWeek = (r: GoalReview) => r.startKg !== undefined && r.planKg !== undefined && r.weeks >= 1 ? (r.planKg - r.startKg) / r.weeks : undefined;
const vsBudget = (r: GoalReview) => r.eating.avgKcal !== undefined ? `${signed(toU(r.eating.avgKcal - r.eating.avgBudget!), 0)}` : "—";

/** Every goal on one timeline, then each as a row. */
export function PastGoals() {
  const from = () => goalSpans()[0]?.g.from ?? today(), pick = (s: Span) => open({ name: "goalReview", goalId: s.g.id });
  return <Full title="Past goals" sub={`${goalSpans().length} ${goalSpans().length === 1 ? "goal" : "goals"} · ${howLong(daysBetween(from(), today()))}`} onBack={back} pane class="wo">
    <Show when={goalSpans().length} fallback={<section class="pn-sec"><span class="lbl">No goals yet</span></section>}>
      <Show when={daysBetween(from(), today()) > 6}><section class="pn-sec"><GoalTimeline spans={goalSpans()} from={from()} to={today()} bands strength onPick={pick} />
        <div class="tr-key"><span><i data-line style={{ background: "var(--c-weight)" }} />Weight trend</span><span><i data-bar style={{ background: "var(--c-energy)" }} />Weekly vs budget</span><span><i data-line style={{ background: "var(--c-train)" }} />Strength index</span><span><i data-dash style={{ color: "var(--c-plan)" }} />Plan and target</span></div></section></Show>
      <section class="pn-sec"><For each={[...goalSpans()].reverse()}>{(s) => <button class="pn-row" onClick={() => pick(s)}>
        <span class="pn-two"><b>{goalName(s.g)}</b><span class="mono">{PHASE[phase(s.g)]} · {spanDates(s)}</span></span>
        <span class="wo-mv-n mono"><b>{kgChange(reviewOf(s))}</b><span data-now={s.status === "active" ? "" : undefined}>{STATUS[s.status]}</span></span></button>}</For></section>
    </Show>
  </Full>;
}

const WHY: Record<Span["status"], (s: Span) => string> = {
  active: s => s.g.targetKg !== undefined ? `At ${s.g.targetKg} kg held 7 days, or ${dayOf(s.g.targetDate!)}` : s.g.until ? `On ${dayOf(s.g.until)}` : "", reached: s => `Held at ${s.g.targetKg} kg for a week`, finished: s => `Its last day was ${dayOf(s.to)}`, stopped: s => `You ended it on ${dayOf(s.to)}`, replaced: () => "A new goal started",
};
/** One goal, reviewed: weight and eating over its days, the numbers, and what each lift did. */
export function GoalReviewPage(p: { goalId: string }) {
  const [id, setId] = createSignal(p.goalId), at = () => goalSpans().findIndex(s => s.g.id === id()), s = () => goalSpans()[at()];
  const step = (by: number) => { haptic("select"); setId(goalSpans()[at() + by].g.id); };
  return <Show when={s()} fallback={<Full title="Goal" onBack={back} pane><span class="lbl">This goal isn't in your log any more</span></Full>}>{(q) => {
    const r = createMemo(() => reviewOf(q())), lifts = createMemo(() => liftChanges(q())), days = () => daysBetween(q().g.from, q().to) + 1;
    // Ahead means further toward the target than the plan had you.
    const ahead = () => { const a = r(), g = q().g; if (a.planKg === undefined || a.outcome.endKg === undefined || a.startKg === undefined) return undefined; return (a.outcome.endKg - a.planKg) * Math.sign(g.targetKg! - a.startKg); };
    return <Full title={goalName(q().g)} sub={`${PHASE[phase(q().g)]} · ${spanDates(q())}`} onBack={back} pane class="wo"
      action={<><Show when={at() > 0}><button class="pn-ib" aria-label="Earlier goal" onClick={() => step(-1)}><ChevronLeft /></button></Show><Show when={at() < goalSpans().length - 1}><button class="pn-ib" aria-label="Later goal" onClick={() => step(1)}><ChevronRight /></button></Show></>}>
      <Show when={days() > 6}><section class="pn-sec"><GoalTimeline spans={[q()]} from={q().g.from} to={q().to} /></section></Show>
      <section class="pn-sec"><div class="pn-tiles">
        <Tile l="Weight" v={kgChange(r())} s={perWeek(r()) !== undefined ? `${signed(perWeek(r())!, 2)} kg/wk` : undefined} />
        <Show when={planWeek(r()) !== undefined} fallback={<Tile l="Lasted" v={weeksIn(r())} />}><Tile l="Plan" v={`${signed(planWeek(r())!, 2)} kg/wk`} s={ahead() === undefined ? undefined : Math.abs(ahead()!) < 0.15 ? "on plan" : `${Math.abs(ahead()!).toFixed(1)} kg ${ahead()! > 0 ? "ahead" : "behind"}`} /></Show>
        <Tile l="Logged" v={`${Math.round(r().eating.loggedDays / r().eating.days * 100)}%`} s={`${r().eating.loggedDays} of ${r().eating.days} days`} />
        <Tile l="Vs budget" v={vsBudget(r())} s={`${unit()}/day`} />
        <Tile l={`Within ${E(150)}`} v={r().eating.loggedDays ? `${Math.round(r().eating.withinDays / r().eating.loggedDays * 100)}%` : "—"} s="of logged days" />
        <Tile l="Sessions" v={r().training.perWeek.toFixed(1)} s={`per week${r().training.target ? ` · plan ${r().training.target}` : ""}`} />
        {strengthTile(r())}
        <Tile l="Budget" v={r().budgets[0] === r().budgets[1] ? E(r().budgets[0]) : `${E(r().budgets[0])} → ${E(r().budgets[1])}`} s={r().moves ? `${r().moves} ${r().moves === 1 ? "change" : "changes"}` : unit()} />
      </div></section>
      <Show when={lifts().length}><section class="pn-sec"><span class="lbl goal-gold">Lifts · best estimated max</span>
        <For each={lifts()}>{(l) => <button class="pn-row" onClick={() => open({ name: "exercisePage", exercise: l.name })}><span class="pn-one"><b>{twoPart(l.name).move}</b> <span>· {twoPart(l.name).variant}</span></span><span class="mono goal-v" data-down={l.pct <= -0.5 ? "" : undefined}>{signed(l.kg)} kg · {signed(l.pct, 0)}%</span></button>}</For></section></Show>
      <Show when={WHY[q().status](q())}><section class="pn-sec"><span class="lbl">{q().status === "active" ? "Ends" : STATUS[q().status]}</span><div class="goal-why">{WHY[q().status](q())}</div></section></Show>
    </Full>; }}</Show>;
}

/** Ending a goal early: where you are, and what comes after. */
export function EndGoal() {
  const { busy, submit } = createSheetSubmission(), g = activeGoal(today()), s = goalSpans().find(q => q.g.id === g?.id);
  const [after, setAfter] = createSignal<"maintain" | "new">("maintain");
  if (!g || !s) return <Full title="End goal" onBack={back} close pane><span class="lbl">No goal is running</span></Full>;
  const r = reviewOf(s), done = r.startKg !== undefined && r.outcome.endKg !== undefined ? r.outcome.endKg - r.startKg : undefined, whole = g.targetKg !== undefined && r.startKg !== undefined ? g.targetKg - r.startKg : undefined;
  const total = g.targetDate ?? g.until;
  // A goal that started today has nothing to keep: what comes next takes its place.
  const end = () => submit(async () => { if (g.from < today()) await stopGoal(); if (after() === "maintain") await maintainFromToday(); }, () => {
    haptic("confirm"); if (after() === "new") replace({ name: "goals" }); else { close(); toast("Goal ended, maintaining from today"); } });
  return <Full title="End goal" sub={`${goalName(g)} · week ${Math.max(1, Math.ceil(r.weeks))}${total ? ` of ${Math.max(1, Math.ceil(daysBetween(g.from, total) / 7))}` : ""}`} onBack={back} close pane class="wo">
    <section class="pn-sec"><div class="pn-tiles"><Tile l="Weight" v={r.outcome.endKg !== undefined ? `${r.outcome.endKg.toFixed(1)} kg` : "—"} s={done !== undefined && whole ? `${Math.max(0, done * Math.sign(whole)).toFixed(1)} of ${Math.abs(whole).toFixed(1)} kg` : undefined} />{strengthTile(r)}</div></section>
    <section class="pn-sec"><span class="lbl">After today</span><Choice label="After today" value={after()} pick={setAfter} options={[["maintain", "Maintain from today"], ["new", "Start a new goal"]]} /></section>
    <section class="pn-sec"><Button variant="primary" size="lg" class="block" disabled={busy()} onClick={end}>End goal today</Button></section>
  </Full>;
}

// "Remind me later" is kept on this phone: which goal, when to show the card again, and how many times it's been put off.
const LATER = "jf.goalreminder.v1";
type Later = { goalId: string; until: string; times: number };
const readLater = (): Later | undefined => { try { const v = JSON.parse(localStorage.getItem(LATER) ?? "null"); return v && typeof v.goalId === "string" && typeof v.until === "string" ? { goalId: v.goalId, until: v.until, times: +v.times || 1 } : undefined; } catch { return undefined; } };

/** On Trends once a goal is over, until the next one: how it went and what to do next. Put off, it's one quiet line. */
export function GoalOver() {
  const [later, setLater] = createSignal(readLater()), [next, setNext] = createSignal<"new" | "maintain" | "later">("new"), [busy, setBusy] = createSignal(false);
  return <Show when={lastGoal()}>{(s) => {
    const r = createMemo(() => reviewOf(s())), g = () => s().g, off = () => { const l = later(); return l?.goalId === g().id && l.until > today(); };
    const since = () => Math.max(0, daysBetween(s().to, today())), early = () => g().targetDate ? daysBetween(s().to, g().targetDate!) : 0;
    const burn = () => expenditure().liveOn(today())?.kcal, title = () => { const kg = r().outcome.endKg, what = PHASE[phase(g())]; return kg === undefined ? `${what} finished` : `${what} finished at ${+kg.toFixed(1)} kg`; };
    // The budget walks from the goal's last one to your burn, at most 150 a week: where it starts, next week, where it ends.
    const easing = () => { const a = r().budgets[1], b = burn()!, week = easeToBurn(a, b, 7); return Math.abs(b - a) < 25 ? [b] : Math.abs(b - week) < 25 ? [a, b] : [a, week, b]; };
    const go = async () => {
      if (next() === "new") return open({ name: "goals" });
      if (next() === "maintain") { setBusy(true); try { await maintainFromToday(); toast("Maintaining from today"); } catch (e) { toast("Couldn't save: " + (e as Error).message); } finally { setBusy(false); } return; }
      const times = (later()?.goalId === g().id ? later()!.times : 0) + 1, l = { goalId: g().id, until: addDays(today(), remindDays(times)), times };
      try { localStorage.setItem(LATER, JSON.stringify(l)); } catch { /* it asks again next time */ } setLater(l);
    };
    return <Show when={!off()} fallback={<section class="tr-card goal-none" aria-label="No goal"><span class="pn-two"><b>No goal</b><span class="tr-mono">easing to maintenance · day {since()}</span></span><Button variant="secondary" onClick={() => open({ name: "goals" })}>Set goal</Button></section>}>
      <section class="tr-card goal-over" aria-label="Goal finished">
        <span class="lbl" data-good={s().status === "reached" ? "" : undefined}>{s().status === "reached" ? "Goal reached" : s().status === "stopped" ? "Goal ended" : "Goal finished"}</span>
        <h2>{title()}</h2><span class="tr-mono">{dayOf(s().to)}{early() > 0 ? ` · ${early()} ${early() === 1 ? "day" : "days"} early` : ""}</span>
        <div class="pn-tiles"><Tile l={phase(g()) === "gain" ? "Gained" : phase(g()) === "lose" ? "Lost" : "Change"} v={phase(g()) === "maintain" ? kgChange(r()) : kgChange(r()).replace(phase(g()) === "gain" ? "+" : "−", "")} s={`in ${weeksIn(r())}`} />
          <Tile l="Pace" v={perWeek(r()) !== undefined ? signed(perWeek(r())!, 2) : "—"} s={`kg/wk${planWeek(r()) !== undefined ? ` · plan ${signed(planWeek(r())!, 2)}` : ""}`} />{strengthTile(r())}
          <Tile l="Logged" v={`${Math.round(r().eating.loggedDays / r().eating.days * 100)}%`} s={r().eating.loggedDays ? `${vsBudget(r())} ${unit()}/day vs budget` : undefined} /></div>
        <button class="goal-link-row" onClick={() => open({ name: "goalReview", goalId: g().id })}>Review <ChevronRight /></button>
        <div class="goal-part"><span class="lbl">Between goals</span><Show when={burn()}><div class="tr-row"><span>Budget</span><span class="mono">{easing().map(E).join(" → ")}</span></div></Show><div class="tr-row"><span class="pn-quiet">Strength</span><span class="tr-mono">hold</span></div></div>
        <span class="lbl goal-part">What next</span>
        <Choice label="What next" value={next()} pick={setNext} options={[["new", "Set a new goal"], ["maintain", "Maintain for now"], ["later", "Remind me later"]]} />
        <Button variant="primary" size="lg" class="block" disabled={busy()} onClick={go}>Continue</Button>
      </section></Show>; }}</Show>;
}
