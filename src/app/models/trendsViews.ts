import { createMemo, createSignal } from "solid-js";
import { budgetDays, current, expenditure, from, goalPath, habits, projection, rows, strength, weightTrend, yearHabits } from "../trends";
import { byWeekday, delta, goalWeeks, logVsScale, longest, macroAverages, macroDays, perWeek, rolling, streak, vsBudget, weekly } from "../../domain/trends";
import { today } from "../nav";
import { strengthLine } from "../../domain/periods";
import { addDays, dateKey, daysBetween, parseKey, weekStart } from "../../domain/calc";
import { whyItMoved } from "../../domain/expenditure";
import { KCAL_PER_KG } from "../../domain/energy";
import { workouts } from "../../domain/workout";
import { catalog, state, trendOn } from "../log";
import { byDay, prCount, prsIn, sessions as liftSessions } from "../../domain/progress";
import { workChange, workPerSet } from "../../domain/strength";
import { fmtPair } from "../../domain/training";
import { PARTS, sameName } from "../../domain/exercises";

export function weightViewModel() {
  const deltas = () => [["7 days", 7], ["14 days", 14], ["30 days", 30], ["90 days", 90], ["1 year", 364]].map(([l, n]) => ({ l, d: delta(weightTrend(), today(), n as number) }));
  const changes = createMemo(() => { const b = budgetDays(); return b.filter((d, i) => i && d.kcal !== b[i - 1].kcal).slice(-6).reverse(); });
  const month = () => delta(weightTrend(), today(), 28), weighed = () => rows().filter(d => d.kg !== undefined);
  const planWeek = () => { const p = goalPath()?.pts, t = today(), i = p?.findIndex(q => q.date > t) ?? -1; return p && i > 0 ? (p[i].kg - p[i - 1].kg) / Math.max(1, daysBetween(p[i - 1].date, p[i].date)) * 7 : undefined; };
  // The likely weight on the goal's date, while that's still ahead.
  const atEnd = () => { const g = goalPath(); return g && g.end > today() ? projection()?.end : undefined; };
  const before = (date: string) => budgetDays().filter(d => d.date < date).at(-1)?.kcal;
  // Changes over spans you've logged for; in your first week, just the one since you started.
  const spans = () => { const all = deltas(), full = all.filter(q => q.d?.full); return full.length ? full : all[0].d ? [{ l: "Since start", d: all[0].d }] : []; };
  // What was left to go at the start of the goal and at the end of each week since.
  const closer = createMemo(() => { const c = current(), target = c?.g.targetKg; if (!c || target === undefined || c.startKg === undefined || Math.abs(c.startKg - target) < 0.3) return undefined;
    const weeks = goalWeeks(trendOn(), c.g.from, c.startKg, target, today()); return weeks.length < 2 ? undefined : { weeks, done: Math.max(0, Math.min(1, 1 - weeks.at(-1)!.left / weeks[0].left)) }; });
  return { changes, month, weighed, planWeek, atEnd, before, spans, closer };
}

export function energyViewModel() {
  const ex = createMemo(() => expenditure().smooth.filter(d => d.date >= from() && d.date <= today()));
  const why = createMemo(() => ex().length > 1 ? whyItMoved(ex()[0], ex().at(-1)!) : undefined);
  const cmp = createMemo(() => vsBudget(rows().map(d => ({ kcal: d.logged ? d.eaten : undefined, budget: d.budget }))));
  const avgGap = createMemo(() => rolling(rows().map(d => d.logged && d.eaten !== undefined && d.budget !== undefined ? d.eaten - d.budget : undefined)));
  // What you ate on logged days, whether or not a goal set a budget for them.
  const mean = () => { const d = rows().filter(q => q.logged && q.eaten !== undefined); return d.length ? d.reduce((n, q) => n + q.eaten!, 0) / d.length : undefined; };
  const scale = createMemo(() => { const q = logVsScale(rows(), KCAL_PER_KG); return q.some(d => d.scale !== undefined) ? q : []; });
  // Eaten less what you burned, or less the budget: each week's average, and the range's.
  const balance = (against: "burn" | "budget") => createMemo(() => { const days = rows().map(d => d.logged && d.eaten !== undefined && d[against] !== undefined ? d.eaten - d[against]! : undefined), v = days.filter((n): n is number => n !== undefined);
    return { weeks: weekly(days).map(w => w.v), avg: v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined }; });
  return { ex, why, cmp, avgGap, mean, scale, vsBurn: balance("burn"), vsBudget: balance("budget") };
}

export function macrosViewModel() {
  const avg = createMemo(() => macroAverages(rows().map(d => ({ total: d.total, target: d.target, logged: d.logged }))));
  const onTarget = createMemo(() => macroDays(rows()));
  const weeks = createMemo(() => { const g = (k: "p" | "c" | "f") => weekly(rows().map(d => d.logged ? d.total[k] : undefined)), [p, c, f] = [g("p"), g("c"), g("f")]; return p.map((q, i) => ({ p: q.v ?? 0, c: c[i].v ?? 0, f: f[i].v ?? 0 })); });
  return { avg, onTarget, weeks };
}

export function trainingViewModel() {
  const weeks = createMemo(() => strength().filter(w => w.week >= weekStart(from())));
  const prWeeks = createMemo(() => { const set = new Set<string>(); for (const w of workouts(state.events)) if (w.status === "completed" && w.at >= parseKey(from()).getTime() && prCount(state.events, w)) set.add(weekStart(dateKey(w.at))); return set; });
  const work = createMemo(() => workPerSet(state.events, addDays(today(), -27), today(), trendOn(), catalog()));
  const change = createMemo(() => workChange(state.events, today(), 28, trendOn(), catalog()));
  const inRange = createMemo(() => workouts(state.events).filter(w => w.status === "completed" && dateKey(w.at) >= from()));
  // Each lift you've done lately: its last best set, and its best estimated max each day over the range.
  const lifts = createMemo(() => [...work().lifts.entries()].sort((a, b) => b[1].sets - a[1].sets).slice(0, 8).map(([k]) => {
    const name = catalog().variant(k).variant.name, days = byDay(liftSessions(state.events, name)).filter(s => dateKey(s.at) >= from()), top = days.at(-1)?.top;
    return { name, top: top ? fmtPair(top) : "", pts: days.map(s => s.e1rm).filter((v): v is number => v !== undefined), prs: inRange().filter(w => prsIn(state.events, w).some(x => sameName(x.exercise, name))).length };
  }));
  // Work per hard set for each movement pattern, a point for every two weeks of the range.
  const groups = createMemo(() => { const n = Math.min(8, Math.max(2, Math.floor(rows().length / 14))), spans = Array.from({ length: n }, (_, i) => workPerSet(state.events, addDays(today(), -14 * (n - i) + 1), addDays(today(), -14 * (n - i - 1)), trendOn(), catalog()).by);
    return (["push", "pull", "legs", "hinge"] as const).map(g => ({ l: g[0].toUpperCase() + g.slice(1), now: work().by[g], pts: spans.map(b => b[g]).filter((v): v is number => v !== undefined) })); });
  // Hard sets a week for each body part, most first.
  const regions = createMemo(() => { const since = addDays(today(), -27), n = new Map<string, number>();
    for (const w of workouts(state.events)) if (w.status === "completed" && dateKey(w.at) >= since) for (const x of w.sets) if (x.kind === "strength" && !x.warmup) { const r = catalog().variant(x.exercise).movement.region; n.set(r, (n.get(r) ?? 0) + 0.25); }
    return PARTS.filter(p => n.has(p.v)).map(p => ({ l: p.label, n: n.get(p.v)! })).sort((a, b) => b.n - a.n); });
  const sessions = () => perWeek(habits(), "training", 4);
  // Where the goal says strength should be, each week of it.
  const target = createMemo(() => { const c = current(); return !c ? [] : weeks().filter(w => w.week >= c.g.from).flatMap(w => { const l = strengthLine(c.g.strength, c.phase, daysBetween(c.g.from, w.week) / 30.44); return l ? [{ week: w.week, lo: l.lo, hi: l.hi }] : []; }); });
  return { weeks, prWeeks, work, change, lifts, groups, regions, sessions, target };
}

export function habitsViewModel() {
  const [h, setH] = createSignal<"food" | "weight" | "training">("food");
  const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
  const facts = () => [["Current streak", h() === "training" ? undefined : days(streak(yearHabits(), h() as "food" | "weight"))], ["Longest streak", h() === "training" ? undefined : days(longest(yearHabits(), h()))], ["Last 12 months", days(yearHabits().filter(d => d[h()]).length)], ["A week", days(+perWeek(habits(), h(), 12).toFixed(1))]].filter(f => f[1]) as [string, string][];
  return { h, setH, facts, byDay: () => byWeekday(yearHabits(), h()) };
}
