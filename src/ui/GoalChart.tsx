import { createMemo } from "solid-js";
import { addDays } from "../domain/calc";
import { E, toU, unit } from "../ctx";
import { signed } from "./charts";
import { PlanChart, type Lane } from "./PlanChart";

// The goal drawn as Trends draws it, on the same chart: weight, what you eat against what you burn, and strength, the
// last weeks behind and the plan ahead.
export type PlanPoint = { day: number; kg: number; eat: number; burn: number; lift: number; lo: number; hi: number };
export default function GoalChart(p: { points: PlanPoint[]; past: { date: string; trend: number }[]; ate?: { date: string; v: number }[]; from: string; pace: number; tone: string; index: { week: string; index: number }[] }) {
  const last = () => p.points.at(-1)!, days = () => Math.max(7, last().day), start = () => addDays(p.from, -Math.round(days() * 0.25)), to = () => addDays(p.from, days());
  const ahead = (f: (q: PlanPoint) => number) => p.points.map(q => ({ date: addDays(p.from, q.day), v: f(q) }));
  const since = <T,>(list: T[], date: (t: T) => string) => list.filter(q => date(q) >= start() && date(q) <= p.from);
  // Strength on the index Trends uses, from where it stands today.
  const k = () => (p.index.at(-1)?.index ?? 100) / 100, big = (v: number) => `${(toU(v) / 1000).toFixed(2).replace(/0$/, "")}k`;
  const lanes = createMemo((): Lane[] => { const a = p.points[0], z = last(); return [
    { name: "Weight", tone: p.tone, h: 112, step: 1, fmt: String, value: z.kg.toFixed(1), unit: "kg", note: Math.abs(p.pace) >= 0.01 ? `${signed(p.pace, 2)} kg a week` : "holding", you: since(p.past, w => w.date).map(w => ({ date: w.date, v: w.trend })), ahead: ahead(q => q.kg), goal: { date: to(), v: z.kg, label: z.kg.toFixed(1) } },
    { name: "Eat", tone: "var(--c-energy)", h: 84, step: 250, span: 1200, fmt: big, value: E(a.eat), unit: unit(), note: `burn ${E(a.burn)}`, you: since(p.ate ?? [], w => w.date), ahead: ahead(q => q.eat), against: { name: "Burn", pts: ahead(q => q.burn) }, goal: { date: to(), v: z.eat, label: big(z.eat) } },
    { name: "Strength", tone: "var(--c-train)", h: 84, step: 2, span: 8, fmt: String, value: (z.lift * k()).toFixed(0), note: `now ${(a.lift * k()).toFixed(0)}`, you: since(p.index, w => w.week).map(w => ({ date: w.week, v: w.index })), ahead: ahead(q => q.lift * k()), range: p.points.map(q => ({ date: addDays(p.from, q.day), lo: q.lo * k(), hi: q.hi * k() })), goal: { date: to(), v: z.lift * k(), label: (z.lift * k()).toFixed(0) } },
  ]; });
  return <PlanChart from={start()} today={p.from} to={to()} share={0.2} lanes={lanes()} label={`From ${p.points[0].kg.toFixed(1)} to ${last().kg.toFixed(1)} kg, eating ${E(p.points[0].eat)} ${unit()} a day`} />;
}
