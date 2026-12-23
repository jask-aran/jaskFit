import type { PlanPoint } from "../app/goals";
import { createMemo } from "solid-js";
import { addDays } from "../domain/calc";
import { E, toU, unit } from "../app/nav";
import { kgMark, signed } from "./charts";
import { PlanChart, type Lane } from "./PlanChart";

// The goal drawn as Trends draws it, on the same chart: weight, what you eat against what you burn, and strength, the
// last weeks behind and the plan ahead.
type Day = { date: string; v: number };
export default function GoalChart(p: { points: PlanPoint[]; before: { weight: Day[]; eaten: Day[]; strength: Day[] }; from: string; pace: number; tone: string; index: number | null }) {
  const last = () => p.points.at(-1)!, days = () => Math.max(7, last().day), start = () => addDays(p.from, -Math.round(days() * 0.25)), to = () => addDays(p.from, days());
  const ahead = (f: (q: PlanPoint) => number) => p.points.map(q => ({ date: addDays(p.from, q.day), v: f(q) }));
  // Strength on the index Trends uses, from where it stands today.
  const k = () => (p.index ?? 100) / 100, big = (v: number) => `${(toU(v) / 1000).toFixed(2).replace(/\.?0+$/, "")}k`;
  const lanes = createMemo((): Lane[] => { const a = p.points[0], z = last(); return [
    { name: "Weight", tone: p.tone, h: 124, step: 0.5, span: 2, fmt: kgMark, value: z.kg.toFixed(1), unit: "kg", note: Math.abs(p.pace) >= 0.01 ? `${signed(p.pace, 2)} kg a week` : "holding", starts: [{ date: p.from, v: a.kg }, p.before.weight.find(q => q.date >= start())], you: p.before.weight, ahead: ahead(q => q.kg), goal: { date: to(), v: z.kg, label: z.kg.toFixed(1) } },
    { name: "Eat", tone: "var(--c-energy)", h: 84, step: 250, span: 1200, fmt: big, value: E(a.eat), unit: unit(), note: `burn ${E(a.burn)}`, you: p.before.eaten, ahead: ahead(q => q.eat), against: { name: "Burn", pts: ahead(q => q.burn) }, goal: { date: to(), v: z.eat, label: big(z.eat) } },
    { name: "Strength", tone: "var(--c-train)", h: 84, step: 2, span: 8, fmt: String, value: (z.lift * k()).toFixed(0), note: `now ${(a.lift * k()).toFixed(0)}`, you: p.before.strength, ahead: ahead(q => q.lift * k()), range: p.points.map(q => ({ date: addDays(p.from, q.day), lo: q.lo * k(), hi: q.hi * k() })), goal: { date: to(), v: z.lift * k(), label: (z.lift * k()).toFixed(0) } },
  ]; });
  return <PlanChart from={start()} today={p.from} to={to()} lanes={lanes()} label={`From ${p.points[0].kg.toFixed(1)} to ${last().kg.toFixed(1)} kg, eating ${E(p.points[0].eat)} ${unit()} a day`} />;
}
