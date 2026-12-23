import * as core from "../core/goals";
import type { GoalReviewed } from "../core/goals";
import { screen } from "../ui/screen";
import { haptic } from "../port";
import { For, Show } from "solid-js";
import { ChevronLeft, ChevronRight } from "lucide-solid";
import { Button } from "@/components/ui/controls";
import { PHASE, STATUS, dayOf, howLong } from "../app/goals";
import { daysBetween } from "../domain/calc";
import { E, back, open, toU, unit } from "../app/nav";
import { Full } from "../ui/kit";
import GoalTimeline, { kgChange } from "../ui/GoalTimeline";
import { signed } from "../ui/charts";
import "../ui/trends.css";
import "../ui/goal.css";
import "../workout/workout.css";

const Tile = (p: { l: string; v: string; s?: string; gold?: boolean }) => <div class="pn-tile"><span class="lbl">{p.l}</span><b data-gold={p.gold ? "" : undefined}>{p.v}</b><Show when={p.s}><small>{p.s}</small></Show></div>;
const Choice = <T extends string>(p: { label: string; value: T; options: readonly (readonly [T, string])[]; pick: (v: T) => void }) =>
  <div class="wo-chips goal-choice" role="group" aria-label={p.label}><For each={p.options}>{([v, l]) => <button aria-pressed={p.value === v} onClick={() => { haptic("select"); p.pick(v); }}>{l}</button>}</For></div>;
const strengthTile = (r: GoalReviewed) => <Tile l="Strength" gold v={r.strength.index?.toFixed(1) ?? "—"} s={r.strength.target ? `target ${r.strength.target.lo.toFixed(0)} to ${r.strength.target.hi.toFixed(0)}` : undefined} />;
const weeksIn = (r: GoalReviewed) => { const n = Math.max(1, Math.round(r.weeks)); return `${n} ${n === 1 ? "week" : "weeks"}`; };
const weekly = (r: GoalReviewed, to: number | null) => r.startKg !== null && to !== null && r.weeks >= 1 ? (to - r.startKg) / r.weeks : undefined;
const perWeek = (r: GoalReviewed) => weekly(r, r.endKg), planWeek = (r: GoalReviewed) => weekly(r, r.planKg);
const vsBudget = (r: GoalReviewed) => r.eating.avgKcal !== undefined ? `${signed(toU(r.eating.avgKcal - r.eating.avgBudget!), 0)}` : "—";
const dates = (s: GoalReviewed) => `${dayOf(s.from)} to ${s.status === "active" ? "today" : dayOf(s.to)}`;

/** Every goal on one timeline, then each as a row. */
export function PastGoals() {
  const s = screen(core.pastGoals(), "overTime"), all = () => s.data.goals, over = () => s.line("overTime"), days = () => daysBetween(over().from, over().to), pick = (goal: string) => s.act("open", { goal });
  return <Full title="Past goals" sub={`${all().length} ${all().length === 1 ? "goal" : "goals"} · ${howLong(days())}`} onBack={back} pane class="wo">
    <Show when={all().length} fallback={<section class="pn-sec"><span class="lbl">No goals yet</span></section>}>
      <Show when={days() > 6}><section class="pn-sec"><GoalTimeline over={over()} bands strength onPick={pick} />
        <div class="tr-key"><span><i data-line style={{ background: "var(--c-weight)" }} />Weight trend</span><span><i data-bar style={{ background: "var(--c-energy)" }} />Weekly vs budget</span><span><i data-line style={{ background: "var(--c-train)" }} />Strength index</span><span><i data-dash style={{ color: "var(--c-plan)" }} />Plan and target</span></div></section></Show>
      <section class="pn-sec"><For each={[...all()].reverse()}>{(g) => <button class="pn-row" onClick={() => pick(g.id)}>
        <span class="pn-two"><b>{g.name}</b><span class="mono">{PHASE[g.phase]} · {dates(g)}</span></span>
        <span class="wo-mv-n mono"><b>{kgChange(g)}</b><span data-now={g.status === "active" ? "" : undefined}>{STATUS[g.status]}</span></span></button>}</For></section>
    </Show>
  </Full>;
}

const WHY: Record<GoalReviewed["status"], (g: GoalReviewed) => string> = {
  active: g => g.targetKg !== null ? `At ${g.targetKg} kg held 7 days, or ${dayOf(g.targetDate!)}` : g.until ? `On ${dayOf(g.until)}` : "", reached: g => `Held at ${g.targetKg} kg for a week`, finished: g => `Its last day was ${dayOf(g.to)}`, stopped: g => `You ended it on ${dayOf(g.to)}`, replaced: () => "A new goal started",
};
/** One goal, reviewed: weight and eating over its days, the numbers, and what each lift did. */
export function GoalReviewPage(p: { goalId: string }) {
  const s = screen(core.goalReview({ name: "goalReview", ...p }), "overTime"), step = (by: number) => s.act("step", { by });
  return <Show when={s.data} fallback={<Full title="Goal" onBack={back} pane><span class="lbl">This goal isn't in your log any more</span></Full>}>{(r) => {
    const ate = () => r().eating, moved = () => r().budgetMoves, days = () => daysBetween(r().from, r().to) + 1;
    // Ahead means further toward the target than the plan had you.
    const ahead = () => { const { planKg, endKg, startKg, targetKg } = r(); return planKg === null || endKg === null || startKg === null ? undefined : (endKg - planKg) * Math.sign(targetKg! - startKg); };
    return <Full title={r().name} sub={`${PHASE[r().phase]} · ${dates(r())}`} onBack={back} pane class="wo"
      action={<><Show when={r().at > 0}><button class="pn-ib" aria-label="Earlier goal" onClick={() => step(-1)}><ChevronLeft /></button></Show><Show when={r().at < r().of - 1}><button class="pn-ib" aria-label="Later goal" onClick={() => step(1)}><ChevronRight /></button></Show></>}>
      <Show when={days() > 6}><section class="pn-sec"><GoalTimeline over={s.line("overTime")} /></section></Show>
      <section class="pn-sec"><div class="pn-tiles">
        <Tile l="Weight" v={kgChange(r())} s={perWeek(r()) !== undefined ? `${signed(perWeek(r())!, 2)} kg/wk` : undefined} />
        <Show when={planWeek(r()) !== undefined} fallback={<Tile l="Lasted" v={weeksIn(r())} />}><Tile l="Plan" v={`${signed(planWeek(r())!, 2)} kg/wk`} s={ahead() === undefined ? undefined : Math.abs(ahead()!) < 0.15 ? "on plan" : `${Math.abs(ahead()!).toFixed(1)} kg ${ahead()! > 0 ? "ahead" : "behind"}`} /></Show>
        <Tile l="Logged" v={`${Math.round(ate().loggedDays / ate().days * 100)}%`} s={`${ate().loggedDays} of ${ate().days} days`} />
        <Tile l="Vs budget" v={vsBudget(r())} s={`${unit()}/day`} />
        <Tile l={`Within ${E(150)}`} v={ate().loggedDays ? `${Math.round(ate().withinDays / ate().loggedDays * 100)}%` : "—"} s="of logged days" />
        <Tile l="Sessions" v={r().sessions.perWeek.toFixed(1)} s={`per week${r().sessions.target ? ` · plan ${r().sessions.target}` : ""}`} />
        {strengthTile(r())}
        <Tile l="Budget" v={r().budgets[0] === r().budgets[1] ? E(r().budgets[0]) : `${E(r().budgets[0])} → ${E(r().budgets[1])}`} s={moved() ? `${moved()} ${moved() === 1 ? "change" : "changes"}` : unit()} />
      </div></section>
      <Show when={r().lifts.length}><section class="pn-sec"><span class="lbl goal-gold">Lifts · best estimated max</span>
        <For each={r().lifts}>{(l) => <button class="pn-row" onClick={() => open({ name: "exercisePage", exercise: l.exercise })}><span class="pn-one"><b>{l.move}</b> <span>· {l.variant}</span></span><span class="mono goal-v" data-down={l.pct <= -0.5 ? "" : undefined}>{signed(l.kg)} kg · {signed(l.pct, 0)}%</span></button>}</For></section></Show>
      <Show when={WHY[r().status](r())}><section class="pn-sec"><span class="lbl">{r().status === "active" ? "Ends" : STATUS[r().status]}</span><div class="goal-why">{WHY[r().status](r())}</div></section></Show>
    </Full>; }}</Show>;
}

/** Ending a goal early: where you are, and what comes after. */
export function EndGoal() {
  const s = screen(core.endGoal());
  return <Show when={s.data} fallback={<Full title="End goal" onBack={back} close pane><span class="lbl">No goal is running</span></Full>}>{(r) => {
    const done = () => r().startKg !== null && r().endKg !== null ? r().endKg! - r().startKg! : undefined, whole = () => r().targetKg !== null && r().startKg !== null ? r().targetKg! - r().startKg! : undefined, last = () => r().targetDate ?? r().until;
    return <Full title="End goal" sub={`${r().name} · week ${Math.max(1, Math.ceil(r().weeks))}${last() ? ` of ${Math.max(1, Math.ceil(daysBetween(r().from, last()!) / 7))}` : ""}`} onBack={back} close pane class="wo">
      <section class="pn-sec"><div class="pn-tiles"><Tile l="Weight" v={r().endKg !== null ? `${r().endKg!.toFixed(1)} kg` : "—"} s={done() !== undefined && whole() ? `${Math.max(0, done()! * Math.sign(whole()!)).toFixed(1)} of ${Math.abs(whole()!).toFixed(1)} kg` : undefined} />{strengthTile(r())}</div></section>
      <section class="pn-sec"><span class="lbl">After today</span><Choice label="After today" value={r().after} pick={(what) => s.act("after", { what })} options={[["maintain", "Maintain from today"], ["new", "Start a new goal"]]} /></section>
      <section class="pn-sec"><Button variant="primary" size="lg" class="block" disabled={r().busy} onClick={() => s.act("end")}>End goal today</Button></section>
    </Full>; }}</Show>;
}

type Over = GoalReviewed & { title: string; putOff: boolean; daysSince: number; daysEarly: number; easing: number[] | null; next: "new" | "maintain" | "later"; busy: boolean };
/** On Trends once a goal is over, until the next one: how it went and what to do next. Put off, it's one quiet line. */
export function GoalOver(p: { over: Over | null; onNext: (is: Over["next"]) => void; onGo: () => void }) {
  return <Show when={p.over}>{(r) => {
    const early = () => r().daysEarly, plain = (sign: string) => kgChange(r()).replace(sign, "");
    return <Show when={!r().putOff} fallback={<section class="tr-card goal-none" aria-label="No goal"><span class="pn-two"><b>No goal</b><span class="tr-mono">easing to maintenance · day {r().daysSince}</span></span><Button variant="secondary" onClick={() => open({ name: "goals" })}>Set goal</Button></section>}>
      <section class="tr-card goal-over" aria-label="Goal finished">
        <span class="lbl" data-good={r().status === "reached" ? "" : undefined}>{r().status === "reached" ? "Goal reached" : r().status === "stopped" ? "Goal ended" : "Goal finished"}</span>
        <h2>{r().title}</h2><span class="tr-mono">{dayOf(r().to)}{early() > 0 ? ` · ${early()} ${early() === 1 ? "day" : "days"} early` : ""}</span>
        <div class="pn-tiles"><Tile l={r().phase === "gain" ? "Gained" : r().phase === "lose" ? "Lost" : "Change"} v={r().phase === "maintain" ? kgChange(r()) : plain(r().phase === "gain" ? "+" : "−")} s={`in ${weeksIn(r())}`} />
          <Tile l="Pace" v={perWeek(r()) !== undefined ? signed(perWeek(r())!, 2) : "—"} s={`kg/wk${planWeek(r()) !== undefined ? ` · plan ${signed(planWeek(r())!, 2)}` : ""}`} />{strengthTile(r())}
          <Tile l="Logged" v={`${Math.round(r().eating.loggedDays / r().eating.days * 100)}%`} s={r().eating.loggedDays ? `${vsBudget(r())} ${unit()}/day vs budget` : undefined} /></div>
        <button class="goal-link-row" onClick={() => open({ name: "goalReview", goalId: r().id })}>Review <ChevronRight /></button>
        <div class="goal-part"><span class="lbl">Between goals</span><Show when={r().easing}>{(to) => <div class="tr-row"><span>Budget</span><span class="mono">{to().map(E).join(" → ")}</span></div>}</Show><div class="tr-row"><span class="pn-quiet">Strength</span><span class="tr-mono">hold</span></div></div>
        <span class="lbl goal-part">What next</span>
        <Choice label="What next" value={r().next} pick={p.onNext} options={[["new", "Set a new goal"], ["maintain", "Maintain for now"], ["later", "Remind me later"]]} />
        <Button variant="primary" size="lg" class="block" disabled={r().busy} onClick={() => p.onGo()}>Continue</Button>
      </section></Show>; }}</Show>;
}
