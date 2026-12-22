import { test } from "node:test";
import assert from "node:assert/strict";
import { AIMS, BUDGET, dailyBudgets, dateForPace, easeToBurn, endOf, expectedStrength, fitStrengthPrior, pathKg, paceForDate,
  isOver, phaseOf, plannedPath, queueGoal, remindDays, review, spans, strengthLine, strengthTarget, warnings } from "../src/domain/periods.ts";
import { createDiary } from "../src/domain/diary.ts";
import { DEFAULT_SETTINGS } from "../src/domain/types.ts";

const P = { ...DEFAULT_SETTINGS, sex: "m", activity: 1.375 };
const est = { kcal: 2626, fat: 12, lean: 68, adaptation: 0, k: 1, sd: 60, mass: 80, rho: 5903, offset: 0, formula: 2626, lo: 0, hi: 0, water: 0, date: "" };

test("expected strength falls with a deficit and rises with a surplus, capped past half a percent", () => {
  assert.ok(Math.abs(expectedStrength(0).mid - 1.8) < 1e-9);
  assert.ok(Math.abs(expectedStrength(0.25).mid - 3.175) < 1e-9);
  assert.ok(expectedStrength(-0.75).hi < 0.5);
  assert.ok(expectedStrength(1).mid - expectedStrength(0.5).mid < 0.3);
  assert.ok(expectedStrength(0.25, undefined, 2).mid < expectedStrength(0.25).mid);
  assert.deepEqual(strengthTarget("hold", -0.75), { kind: "hold", bandPct: 3 });
  assert.equal(strengthTarget("push", 0.25).pctPerMonth, 4.1);
  assert.equal(fitStrengthPrior([{ pacePct: 0, strengthPctPerMonth: 1 }]), 1.8);
  assert.ok(fitStrengthPrior([{ pacePct: 0.29, strengthPctPerMonth: 3.7 }, { pacePct: 0.05, strengthPctPerMonth: 2.1 }]) > 1);
});

test("warnings flag a stretch, holding on a hard cut, a hard cut, surplus past half a percent, and the minimum", () => {
  assert.deepEqual(warnings(0.25, { kind: "grow", pctPerMonth: 6 }, [2800], P), ["stretch"]);
  assert.ok(warnings(-1.2, { kind: "hold", bandPct: 3 }, [1400], P).includes("holdHard"));
  assert.ok(warnings(-1.2, { kind: "hold", bandPct: 3 }, [1400], P).includes("hardCut"));
  assert.ok(warnings(-1.2, { kind: "hold", bandPct: 3 }, [1400], P).includes("underMinimum"));
  assert.deepEqual(warnings(0.6, { kind: "grow", pctPerMonth: 1 }, [3100], P), ["extraSurplus"]);
  assert.equal(phaseOf(AIMS.lose.pacePct), "lose"); assert.equal(phaseOf(0), "maintain");
});

test("a percent path curves and stops at the target; old goals keep a straight line", () => {
  const g = { from: "2027-01-04", targetKg: 85, targetDate: "2027-12-01", path: "percent", pacePct: 0.25 };
  assert.ok(Math.abs(pathKg(g, 80, "2027-01-18") - 80 * 1.0025 ** 2) < 1e-9);
  assert.equal(pathKg(g, 80, "2030-01-01"), 85);
  assert.equal(pathKg({ from: "2027-01-01", targetKg: 76, targetDate: "2027-01-29" }, 80, "2027-01-15"), 78);
  const date = dateForPace("2027-01-04", 80, 85, 0.25);
  assert.ok(Math.abs(paceForDate("2027-01-04", 80, 85, date) - 0.25) < 0.01);
});

test("the budget path rises on a gain and falls on a cut as burn follows weight and adaptation", () => {
  const gain = plannedPath({ from: "2027-01-04", targetKg: 90, path: "percent", pacePct: 0.25 }, est, 1.375, 84);
  assert.ok(gain[0].budget > gain[0].burn && gain.at(-1).budget > gain[0].budget && gain.at(-1).burn > gain[0].burn);
  assert.ok(Math.abs(gain[0].budget - gain[0].burn - 5903 * 80 * 0.0025 / 7) < 15);
  const cut = plannedPath({ from: "2027-01-04", targetKg: 70, path: "percent", pacePct: -0.75 }, est, 1.375, 84);
  assert.ok(cut.at(-1).burn < cut[0].burn - 100 && cut.at(-1).budget < cut[0].budget);
});

test("daily budgets move in small capped steps, hold on thin evidence, and stay above the minimum", () => {
  const g = { id: "g", kind: "goal", at: 0, from: "2027-01-04", kcal: 2000, split: { p: 30, c: 40, f: 30 }, targetKg: 72, targetDate: "2027-05-01", path: "percent", pacePct: -0.75, baseline: { kg: 80, maintenance: 2626 } };
  const live = () => ({ ...est, kcal: 2900 });
  const b = dailyBudgets(g, live, () => 80, () => P, "2027-01-31");
  for (let i = 1; i < b.length; i++) assert.ok(Math.abs(b[i].kcal - b[i - 1].kcal) <= BUDGET.perDay);
  for (let i = 7; i < b.length; i++) assert.ok(Math.abs(b[i].kcal - b[i - 7].kcal) <= BUDGET.perWeek);
  assert.ok(b.at(-1).kcal > 2000);
  const thin = dailyBudgets(g, () => ({ ...est, sd: 400 }), () => 80, () => P, "2027-01-20");
  assert.ok(thin.every(d => d.kcal === 2000) && thin.at(-1).reason === "hold");
  const floor = dailyBudgets({ ...g, kcal: 1600 }, () => ({ ...est, kcal: 1700 }), () => 80, () => P, "2027-01-20");
  assert.ok(floor.every(d => d.kcal >= 1500 || d.reason === "start"));
  const old = dailyBudgets({ ...g, pacePct: undefined }, live, () => 80, () => P, "2027-01-10");
  assert.ok(old.every(d => d.kcal === 2000));
});

test("goals end at their date, when the target holds a week, or by hand; then ease toward burn", () => {
  const g = { id: "g", kind: "goal", at: 0, from: "2027-01-01", kcal: 2000, split: { p: 30, c: 40, f: 30 }, targetKg: 78, targetDate: "2027-03-01" };
  const trend = Array.from({ length: 30 }, (_, i) => ({ date: `2027-01-${String(i + 1).padStart(2, "0")}`, trend: 80 - i * 0.12 }));
  assert.deepEqual(endOf(g, trend, 80), { date: "2027-01-24", why: "reached" });
  assert.deepEqual(endOf(g, trend.slice(0, 10), 80), { date: "2027-03-01", why: "date" });
  assert.deepEqual(endOf({ ...g, ended: "2027-01-05" }, trend, 80), { date: "2027-01-05", why: "ended" });
  assert.equal(easeToBurn(2000, 2600, 7), 2150);
  assert.equal(easeToBurn(2000, 2100, 28), 2100);
  assert.deepEqual(strengthLine({ kind: "hold", bandPct: 3 }, "lose", 2), { mid: 100, lo: 97, hi: 103 });
});

test("a review gives outcome, eating, strength and training as plain numbers", () => {
  const g = { id: "g", kind: "goal", at: 0, from: "2027-01-01", kcal: 2000, split: { p: 30, c: 40, f: 30 }, targetKg: 78, targetDate: "2027-01-28", phase: "lose", sessionsPerWeek: 3 };
  const r = review(g, "2027-01-28", { trendOn: d => d === "2027-01-01" ? 80 : 78.2, intake: d => ({ kcal: 2050, logged: d < "2027-01-25" }), budget: () => 2000,
    strengthOn: d => d === "2027-01-01" ? 100 : 98.5, sessions: () => 11 });
  assert.equal(r.eating.loggedDays, 24); assert.equal(r.eating.withinDays, 24); assert.equal(r.strength.met, true);
  assert.ok(Math.abs(r.training.perWeek - 2.75) < 1e-9); assert.ok(r.outcome.pacePct < 0);
});

import { delta, habitDays, macroAverages, perWeek, rolling, streak, vsBudget } from "../src/domain/trends.ts";
test("trend helpers: deltas, habits, streaks, averages", () => {
  const tr = Array.from({ length: 40 }, (_, i) => ({ date: `2027-01-${String(i + 1).padStart(2, "0")}`.replace(/-(3[2-9]|4\d)$/, m => m), trend: 80 - i * 0.05 })).filter(w => !/-(3[2-9]|40)$/.test(w.date));
  const d = delta(tr, "2027-01-31", 7);
  assert.ok(Math.abs(d.kg + 0.35) < 1e-9 && d.full);
  assert.equal(delta(tr, "2027-01-31", 365).full, false);
  const days = habitDays([{ kind: "weigh", at: new Date(2027, 0, 3, 7).getTime() }], dd => ({ status: dd >= "2027-01-02" ? "complete" : "missing" }), "2027-01-01", "2027-01-05");
  assert.equal(streak(days, "food"), 4); assert.equal(days[2].weight, true);
  assert.ok(Math.abs(perWeek(days, "food", 1) - 5.6) < 1e-9);
  assert.deepEqual(rolling([1, undefined, 3], 2), [1, 1, 3]);
  assert.equal(vsBudget([{ kcal: 2000, budget: 2100 }, { kcal: 2500, budget: 2100 }, { budget: 2100 }]).within, 1);
  const m = macroAverages([{ logged: true, total: { kcal: 2000, p: 150, c: 200, f: 60 }, target: { kcal: 2100, p: 160, c: 210, f: 60 } }]);
  assert.equal(m.proteinDays, 1);
});

test("a goal is reached after a week of days, not seven weigh-ins, and never after its date", () => {
  const g = { id: "g", kind: "goal", at: 0, from: "2027-01-01", kcal: 2000, split: { p: 30, c: 40, f: 30 }, targetKg: 78, targetDate: "2027-01-20" };
  assert.deepEqual(endOf(g, [{ date: "2027-01-05", trend: 77.9 }, { date: "2027-01-12", trend: 77.8 }], 80), { date: "2027-01-12", why: "reached" });
  assert.deepEqual(endOf(g, [{ date: "2027-01-19", trend: 77.9 }, { date: "2027-01-30", trend: 77.8 }], 80), { date: "2027-01-20", why: "date" });
  assert.equal(isOver({ date: "2027-01-20", why: "date" }, "2027-01-20"), false);
  assert.equal(isOver({ date: "2027-01-20", why: "ended" }, "2027-01-20"), true);
});
test("a queued goal keeps its length and reads its starting weight on the day", () => {
  const g = { id: "g", kind: "goal", at: 0, from: "2027-01-01", kcal: 2700, split: { p: 30, c: 40, f: 30 }, baseline: { kg: 82, maintenance: 2600 }, targetKg: 84, targetDate: "2027-03-26" };
  const q = queueGoal(g, "2027-03-02", "cut", "new");
  assert.equal(q.targetDate, "2027-05-25"); assert.equal(q.baseline, undefined); assert.equal(q.id, "new"); assert.equal(q.after, "cut");
});
test("an ended intake goal follows the easing budget instead of holding", () => {
  const g = { id: "g", kind: "goal", at: 0, from: "2027-01-01", kcal: 2000, split: { p: 30, c: 40, f: 30 }, ended: "2027-01-10" };
  assert.equal(createDiary([g], P, undefined, () => () => 2150).budget(g, "2027-01-17"), 2150);
  assert.equal(createDiary([g], P, undefined, () => undefined).budget(g, "2027-01-17"), 2000);
});

test("each goal is a stretch of days that was reached, finished, stopped, replaced or is still running", () => {
  const g = (id, from, x = {}) => ({ id, from, ...x }), end = q => q.ended ? { date: q.ended, why: "ended" } : q.end && { date: q.end, why: q.why ?? "date" };
  const run = (list, today) => spans(list, end, today).map(s => [s.g.id, s.to, s.status]);
  assert.deepEqual(run([g("a", "2027-01-01"), g("b", "2027-02-01", { end: "2027-03-01", why: "reached" }), g("c", "2027-03-10", { end: "2027-06-01" })], "2027-04-01"),
    [["a", "2027-01-31", "replaced"], ["b", "2027-03-01", "reached"], ["c", "2027-04-01", "active"]]);
  // Its last day still counts; the day after, it's over.
  assert.deepEqual(run([g("a", "2027-01-01", { end: "2027-02-01" })], "2027-02-01"), [["a", "2027-02-01", "active"]]);
  assert.deepEqual(run([g("a", "2027-01-01", { end: "2027-02-01" })], "2027-02-02"), [["a", "2027-02-01", "finished"]]);
  // Stopped today with maintenance starting today: two goals, no shared day.
  assert.deepEqual(run([g("a", "2027-01-01", { ended: "2027-02-01" }), g("b", "2027-02-01", { end: "2027-05-01" })], "2027-02-01"), [["a", "2027-01-31", "stopped"], ["b", "2027-02-01", "active"]]);
  // Replaced before its date, and one queued for later isn't here yet.
  assert.deepEqual(run([g("a", "2027-01-01", { end: "2027-06-01" }), g("b", "2027-02-01"), g("c", "2027-09-01")], "2027-02-05"), [["a", "2027-01-31", "replaced"], ["b", "2027-02-05", "active"]]);
  assert.deepEqual([1, 2, 3].map(remindDays), [7, 14, 14]);
});
