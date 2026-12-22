import { addDays, daysBetween } from "./calendar";
import { energyPerKg, FAT_KCAL, LEAN_KCAL, FORBES, type ExpenditureDay } from "./expenditure";
import type { GoalPeriod, Phase, Profile, StrengthTarget } from "./types";

// Goal periods (Goal model board): one pace, in % of body weight a week, sets the weight path, the intake and the
// strength you can expect. The strength target is picked from that range, not typed freely.

// ---- Expected strength at a pace (%/month on the strength index), from Iraki 2019 and Murphy and Koehler 2022, with
// a = gain a month at maintenance (refit from your own periods once there are two).
export const STRENGTH_PRIOR = { a: 1.8, band: 0.9, perMissingSession: 0.6 } as const;
export function expectedStrength(pacePct: number, a: number = STRENGTH_PRIOR.a, sessions = 3) {
  const p = pacePct;
  const mid = p >= 0 ? a + 5.5 * Math.min(p, 0.5) + 0.5 * Math.max(0, p - 0.5) : a + 3.5 * p - 3 * Math.max(0, -p - 0.75);
  const short = Math.max(0, 3 - sessions) * STRENGTH_PRIOR.perMissingSession;
  return { mid: mid - short, lo: mid - short - STRENGTH_PRIOR.band, hi: mid - short + STRENGTH_PRIOR.band };
}
// Refit `a` from past periods: each one's (pace, strength gain) moves it, recent ones most.
export function fitStrengthPrior(periods: readonly { pacePct: number; strengthPctPerMonth: number }[]) {
  if (periods.length < 2) return STRENGTH_PRIOR.a;
  let w = 0, t = 0;
  periods.forEach((p, i) => { const wi = 0.6 ** (periods.length - 1 - i); t += wi * (p.strengthPctPerMonth - (expectedStrength(p.pacePct, 0).mid)); w += wi; });
  return Math.max(0, Math.min(4, t / w));
}

export type StrengthChoice = "hold" | "expected" | "push";
export function strengthTarget(choice: StrengthChoice, pacePct: number, a?: number, sessions?: number): StrengthTarget {
  const e = expectedStrength(pacePct, a, sessions);
  if (choice === "hold") return { kind: "hold", bandPct: 3 };
  return { kind: "grow", pctPerMonth: Math.round((choice === "push" ? e.hi : e.mid) * 10) / 10 };
}
export const phaseOf = (pacePct: number): Phase => pacePct <= -0.1 ? "lose" : pacePct >= 0.1 ? "gain" : "maintain";
export function defaultStrength(phase: Phase): StrengthTarget {
  return phase === "gain" ? { kind: "grow", pctPerMonth: 1 } : { kind: "hold", bandPct: 3 };
}
export function strengthLine(t: StrengthTarget | undefined, phase: Phase, months: number) {
  const s = t ?? defaultStrength(phase);
  if (s.kind === "off") return undefined;
  if (s.kind === "hold") return { mid: 100, lo: 100 - s.bandPct, hi: 100 + s.bandPct };
  const mid = 100 * (1 + s.pctPerMonth / 100) ** months;
  return { mid, lo: mid - 2, hi: mid + 2 };
}

// ---- Aims: starting points the planner offers; every value stays editable.
export const AIMS = {
  lose: { label: "Lose fat", pacePct: -0.75, strength: "hold", split: "Protein" },
  recomp: { label: "Recomp", pacePct: 0, strength: "expected", split: "Protein", weeks: 12 },
  lean: { label: "Lean gain", pacePct: 0.25, strength: "push", split: "Balanced" },
  fast: { label: "Gain fast", pacePct: 0.6, strength: "expected", split: "Balanced" },
} as const;

export type Warning = "stretch" | "holdHard" | "hardCut" | "extraSurplus" | "underMinimum" | "overOnePercent";
export const WARNING_TEXT: Record<Warning, string> = {
  stretch: "A stretch: above what this pace usually allows",
  holdHard: "Holding strength is unlikely this fast",
  hardCut: "Faster than 1% a week is a hard cut",
  extraSurplus: "Extra surplus here adds fat, not strength",
  underMinimum: "Budget falls under the minimum by the end",
  overOnePercent: "Faster than 1% a week",
};
export function warnings(pacePct: number, target: StrengthTarget, budgets: readonly number[], profile: Profile, a?: number, sessions?: number): Warning[] {
  const out: Warning[] = [], e = expectedStrength(pacePct, a, sessions);
  if (target.kind === "grow" && target.pctPerMonth > e.hi + 1e-9) out.push("stretch");
  if (target.kind === "hold" && e.hi < 0) out.push("holdHard");
  if (pacePct < -1) out.push("hardCut");
  if (pacePct > 0.5) out.push("extraSurplus");
  if (budgets.some(b => b < minimumBudget(profile))) out.push("underMinimum");
  return out;
}
export const minimumBudget = (s: Profile) => s.sex === "f" ? 1200 : 1500;

// ---- The weight path: a constant percent a week curves; goals saved before periods keep their straight line.
export function pathKg(g: Pick<GoalPeriod, "from" | "targetKg" | "targetDate" | "path" | "pacePct">, startKg: number, date: string) {
  const t = daysBetween(g.from, date);
  if (g.path === "percent" && g.pacePct !== undefined) {
    const kg = startKg * (1 + g.pacePct / 100) ** (t / 7);
    return g.targetKg === undefined ? kg : g.pacePct < 0 ? Math.max(g.targetKg, kg) : Math.min(g.targetKg, kg);
  }
  if (g.targetKg === undefined || !g.targetDate) return startKg;
  const total = Math.max(1, daysBetween(g.from, g.targetDate));
  return startKg + (g.targetKg - startKg) * Math.min(1, Math.max(0, t / total));
}
// When a constant pace reaches the target.
export function dateForPace(from: string, startKg: number, targetKg: number, pacePct: number) {
  if (!pacePct || (targetKg - startKg) * pacePct <= 0) return undefined;
  const weeks = Math.log(targetKg / startKg) / Math.log(1 + pacePct / 100);
  return addDays(from, Math.ceil(weeks * 7));
}
export function paceForDate(from: string, startKg: number, targetKg: number, date: string) {
  const weeks = Math.max(1, daysBetween(from, date)) / 7;
  return ((targetKg / startKg) ** (1 / weeks) - 1) * 100;
}

// ---- The planned budget path: the burn the model expects on the path, plus the energy of each day's planned change.
// Burn moves with lean mass (Katch-McArdle) and adaptation builds toward the planned deficit or surplus.
export type PlanDay = { date: string; kg: number; budget: number; burn: number; rho: number };
export function plannedPath(g: Pick<GoalPeriod, "from" | "targetKg" | "targetDate" | "path" | "pacePct">, start: Pick<ExpenditureDay, "kcal" | "fat" | "lean" | "adaptation" | "k">,
  activity: number, days: number): PlanDay[] {
  const out: PlanDay[] = [], startKg = start.fat + start.lean;
  let F = start.fat, L = start.lean, A = start.adaptation, bal = 0;
  const base = start.kcal - (370 + 21.6 * activity * start.lean) - start.adaptation;   // offset b, held
  for (let i = 0; i <= days; i++) {
    const date = addDays(g.from, i), kg = pathKg(g, startKg, date), next = pathKg(g, startKg, addDays(date, 1));
    const k = next < kg ? Math.min(start.k, 0.55) : Math.max(start.k, 1);
    const rho = energyPerKg(F, k), burn = 370 + 21.6 * activity * L + A + base;
    const budget = burn + rho * (next - kg);
    out.push({ date, kg, budget, burn, rho });
    const dE = budget - burn; bal += (dE - bal) / 7;
    const target = bal < 0 ? -Math.min(150, 0.12 * -bal) : Math.min(100, 0.10 * bal);
    A += (target - A) / 21;
    const p = Math.min(0.95, k * FORBES / (FORBES + F));
    L += p * dE / LEAN_KCAL; F += (1 - p) * dE / FAT_KCAL;
  }
  return out;
}

// ---- Daily budget, in small capped steps. Each morning the plan is re-run from that day's estimate (filtered, so no
// later evidence) and your weight against the path; today's budget is then fixed. It moves only when the gap is worth
// 25 kcal or more, by at most 30 a day and 150 a week, and holds when evidence is thin.
export const BUDGET = { deadband: 25, perDay: 30, perWeek: 150, holdSd: 220 } as const;
export type BudgetReason = "start" | "burn" | "ahead" | "behind" | "adaptation" | "floor" | "hold" | "reached";
export type BudgetDay = { date: string; kcal: number; planned: number; reason: BudgetReason };
export function dailyBudgets(g: GoalPeriod, live: (date: string) => ExpenditureDay | undefined, trendOn: (date: string) => number | undefined,
  profile: (date: string) => Profile & { activity: number }, through: string): BudgetDay[] {
  const out: BudgetDay[] = [];
  const { from, kcal, targetKg, targetDate, pacePct } = g;
  if (through < from) return out;
  const startEst = live(from), startKg = g.baseline?.kg ?? trendOn(from) ?? startEst?.mass;
  if (targetKg === undefined || !startEst || startKg === undefined || pacePct === undefined) {
    // An intake goal, or a weight goal saved before periods: the budget it was saved with (reviews stay in goals.ts).
    for (let d = from; d <= through; d = addDays(d, 1)) out.push({ date: d, kcal, planned: kcal, reason: "start" });
    return out;
  }
  const end = targetDate ?? addDays(from, 7 * 52);
  let last = kcal;
  const recent: number[] = [];
  for (let d = from, i = 0; d <= through; d = addDays(d, 1), i++) {
    if (i === 0) { out.push({ date: d, kcal: last, planned: last, reason: "start" }); recent.push(0); continue; }
    const est = live(addDays(d, -1)), kg = trendOn(addDays(d, -1));
    const prof = profile(d), floor = minimumBudget(prof);
    let reason: BudgetReason = "burn", desired = last;
    if (!est || kg === undefined || est.sd > BUDGET.holdSd) reason = "hold";
    else {
      const reached = (targetKg - startKg) * (targetKg - kg) <= 0;
      if (reached) { desired = est.kcal; reason = "reached"; }
      else {
        // Re-plan from where you are now, on the same pace, toward the same target.
        const left = Math.max(7, daysBetween(d, end)), pace = paceForDate(d, kg, targetKg, addDays(d, left));
        const plan = plannedPath({ from: d, targetKg, targetDate: end, path: "percent", pacePct: pace }, est, prof.activity, 1);
        desired = plan[0].budget;
        const onPath = pathKg(g, startKg, d);
        const gap = (kg - onPath) * Math.sign(targetKg - startKg);
        reason = Math.abs(gap) > 0.5 ? (gap > 0 ? "ahead" : "behind") : est.adaptation < -100 ? "adaptation" : "burn";
      }
      const fast = Math.ceil(est.kcal - kg * 0.01 * est.rho / 7);
      if (desired < Math.max(floor, fast)) { desired = Math.max(floor, fast); reason = "floor"; }
    }
    let step = Math.abs(desired - last) < BUDGET.deadband ? 0 : Math.max(-BUDGET.perDay, Math.min(BUDGET.perDay, desired - last));
    const week = recent.slice(-6).reduce((t, x) => t + x, 0);
    step = Math.max(-BUDGET.perWeek - week, Math.min(BUDGET.perWeek - week, step));
    last = Math.round(last + step); recent.push(step);
    out.push({ date: d, kcal: last, planned: Math.round(desired), reason: step ? reason : reason === "hold" ? "hold" : out.at(-1)!.reason });
  }
  return out;
}

// ---- Ends. A weight goal ends at its date, or once your trend has held at the target for a week; an intake goal at
// `until`; any goal on the day you ended it. After it, the budget eases toward your burn by at most 150 a week.
export function endOf(g: GoalPeriod, trend: readonly { date: string; trend: number }[], startKg?: number) {
  if (g.ended) return { date: g.ended, why: "ended" as const };
  if (g.targetKg !== undefined && startKg !== undefined) {
    // Held for a week of days, however often you weigh, and only up to its date: whichever comes first ends it.
    let since: string | undefined;
    for (const w of trend) {
      if (w.date < g.from) continue;
      if (g.targetDate && w.date > g.targetDate) break;
      if ((g.targetKg - startKg) * (g.targetKg - w.trend) > 0) { since = undefined; continue; }
      since ??= w.date;
      if (daysBetween(since, w.date) >= 6) return { date: w.date, why: "reached" as const };
    }
  }
  if (g.targetDate) return { date: g.targetDate, why: "date" as const };
  if (g.until) return { date: g.until, why: "date" as const };
  return undefined;
}
// Over once its last day has passed; a goal ended by hand is over from that moment.
export const isOver = (end: { date: string; why: string } | undefined, today: string) => !!end && (end.why === "ended" ? end.date <= today : end.date < today);
// A queued goal keeps its planned length: its dates move with its start, and its starting weight is read on the day.
export function queueGoal(g: GoalPeriod, from: string, after: string, id: string): GoalPeriod {
  const shift = daysBetween(g.from, from), { baseline: _, ...rest } = g;
  return { ...rest, id, from, after, ...(g.targetDate ? { targetDate: addDays(g.targetDate, shift) } : {}), ...(g.until ? { until: addDays(g.until, shift) } : {}) } as GoalPeriod;
}
// Every goal so far as a stretch of days: its last day, and how it finished. A later goal starting first replaces it.
export type Span = { g: GoalPeriod; to: string; status: "active" | "reached" | "finished" | "stopped" | "replaced" };
export function spans(all: readonly GoalPeriod[], end: (g: GoalPeriod) => { date: string; why: string } | undefined, today: string): Span[] {
  return all.filter(g => g.from <= today).flatMap((g, i, list): Span[] => {
    const next = list[i + 1]?.from, e = end(g), over = isOver(e, today);
    const span: Span = over && (!next || e!.date < next || (e!.why === "ended" && e!.date === next))
      ? { g, to: next && e!.date >= next ? addDays(next, -1) : e!.date, status: e!.why === "ended" ? "stopped" : e!.why === "reached" ? "reached" : "finished" }
      : next ? { g, to: addDays(next, -1), status: "replaced" } : { g, to: today, status: "active" };
    return span.to < g.from ? [] : [span];
  });
}
// The card shown once a goal is over comes back a week after "Remind me later", then every two weeks.
export const remindDays = (times: number) => times <= 1 ? 7 : 14;
export function easeToBurn(lastBudget: number, burn: number, daysSinceEnd: number) {
  const step = (BUDGET.perWeek / 7) * daysSinceEnd;
  return burn > lastBudget ? Math.min(burn, lastBudget + step) : Math.max(burn, lastBudget - step);
}

// ---- Review: the same four parts for every period, plain numbers, no score.
export type Review = {
  outcome: { startKg?: number; endKg?: number; plannedKg?: number; pacePct?: number; plannedPct?: number };
  eating: { avgKcal?: number; avgBudget?: number; withinDays: number; loggedDays: number; days: number };
  strength: { change?: number; target?: StrengthTarget; met?: boolean };
  training: { perWeek: number; target?: number };
};
export function review(g: GoalPeriod, to: string, d: {
  trendOn: (date: string) => number | undefined; intake: (date: string) => { kcal: number; logged: boolean }; budget: (date: string) => number;
  strengthOn: (date: string) => number | undefined; sessions: (from: string, to: string) => number;
}): Review {
  const days = Math.max(1, daysBetween(g.from, to) + 1), weeks = days / 7;
  const startKg = g.baseline?.kg ?? d.trendOn(g.from), endKg = d.trendOn(to);
  let logged = 0, within = 0, kcal = 0, budget = 0;
  for (let x = g.from; x <= to; x = addDays(x, 1)) {
    const i = d.intake(x); if (!i.logged) continue;
    const b = d.budget(x); logged++; kcal += i.kcal; budget += b; if (Math.abs(i.kcal - b) <= 150) within++;
  }
  const s0 = d.strengthOn(g.from), s1 = d.strengthOn(to), change = s0 && s1 ? (s1 / s0 - 1) * 100 : undefined;
  const target = g.strength ?? (g.phase ? defaultStrength(g.phase) : undefined), months = days / 30.44;
  const met = change === undefined || !target || target.kind === "off" ? undefined
    : target.kind === "hold" ? change >= -target.bandPct : change >= ((1 + target.pctPerMonth / 100) ** months - 1) * 100 - 2;
  return {
    outcome: { startKg, endKg, plannedKg: g.targetKg, pacePct: startKg && endKg ? ((endKg / startKg) ** (1 / weeks) - 1) * 100 : undefined, plannedPct: g.pacePct },
    eating: { avgKcal: logged ? kcal / logged : undefined, avgBudget: logged ? budget / logged : undefined, withinDays: within, loggedDays: logged, days },
    strength: { change, target, met },
    training: { perWeek: d.sessions(g.from, to) / weeks, target: g.sessionsPerWeek },
  };
}
