import { PHASE, goalSpans, lastGoal, maintainFromToday, phase, reviewOf, stopGoal } from "../goals";
import { close, open, replace, today } from "../nav";
import { easeToBurn, remindDays, type Span } from "../../domain/periods";
import { addDays, daysBetween } from "../../domain/calc";
import { createMemo, createSignal } from "solid-js";
import { haptic, reportSaveError, toast } from "../../port";
import { createSheetSubmission } from "../submit";
import { activeGoal, expenditure } from "../log";

export function pastGoalsModel() {
  const from = () => goalSpans()[0]?.g.from ?? today(), pick = (s: Span) => open({ name: "goalReview", goalId: s.g.id });
  return { from, pick };
}

export function goalReviewPageModel(p: { goalId: string }) {
  const [id, setId] = createSignal(p.goalId), at = () => goalSpans().findIndex(s => s.g.id === id()), s = () => goalSpans()[at()];
  const step = (by: number) => { haptic("select"); setId(goalSpans()[at() + by].g.id); };
  return { at, s, step };
}

export function endGoalModel() {
  const { busy, submit } = createSheetSubmission(), g = activeGoal(today()), s = goalSpans().find(q => q.g.id === g?.id);
  const [after, setAfter] = createSignal<"maintain" | "new">("maintain");
  // A goal that started today has nothing to keep: what comes next takes its place.
  const end = () => { if (!g) return; return submit(async () => { if (g.from < today()) await stopGoal(); if (after() === "maintain") await maintainFromToday(); }, () => {
    haptic("confirm"); if (after() === "new") replace({ name: "goals" }); else { close(); toast("Goal ended, maintaining from today"); } }); };
  return { busy, g, s, after, setAfter, end };
}

// "Remind me later" is kept on this phone: which goal, when to show the card again, and how many times it's been put off.
const LATER = "jf.goalreminder.v1";
type Later = { goalId: string; until: string; times: number };
const readLater = (): Later | undefined => { try { const v = JSON.parse(localStorage.getItem(LATER) ?? "null"); return v && typeof v.goalId === "string" && typeof v.until === "string" ? { goalId: v.goalId, until: v.until, times: +v.times || 1 } : undefined; } catch { return undefined; } };

export type Next = "new" | "maintain" | "later";
/** Once a goal is over, until the next one: how it went and what to do about it. */
export function goalOverModel() {
  const [later, setLater] = createSignal(readLater()), [next, setNext] = createSignal<Next>("new"), [busy, setBusy] = createSignal(false);
  const s = () => lastGoal(), g = () => s()!.g, r = createMemo(() => s() && reviewOf(s()!));
  const off = () => { const l = later(); return !!l && l.goalId === g().id && l.until > today(); };
  const since = () => Math.max(0, daysBetween(s()!.to, today())), early = () => g().targetDate ? daysBetween(s()!.to, g().targetDate!) : 0;
  const burn = () => expenditure().liveOn(today())?.kcal, title = () => { const kg = r()!.outcome.endKg, what = PHASE[phase(g())]; return kg === undefined ? `${what} finished` : `${what} finished at ${+kg.toFixed(1)} kg`; };
  // The budget walks from the goal's last one to your burn, at most 150 a week: where it starts, next week, where it ends.
  const easing = () => { const a = r()!.budgets[1], b = burn()!, week = easeToBurn(a, b, 7); return Math.abs(b - a) < 25 ? [b] : Math.abs(b - week) < 25 ? [a, b] : [a, week, b]; };
  const go = async () => {
    if (next() === "new") return open({ name: "goals" });
    if (next() === "maintain") { setBusy(true); try { await maintainFromToday(); toast("Maintaining from today"); } catch (e) { reportSaveError(e); } finally { setBusy(false); } return; }
    const times = (later()?.goalId === g().id ? later()!.times : 0) + 1, l = { goalId: g().id, until: addDays(today(), remindDays(times)), times };
    try { localStorage.setItem(LATER, JSON.stringify(l)); } catch { /* it asks again next time */ } setLater(l);
  };
  return { s, r, next, setNext, busy, off, since, early, burn, title, easing, go };
}
