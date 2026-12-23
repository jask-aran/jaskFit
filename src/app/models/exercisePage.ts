import { musclesOf } from "../../domain/catalog";
import { catalog, state } from "../log";
import { createMemo, createSignal } from "solid-js";
import { byDay, prsIn, records, sessions, type Session } from "../../domain/progress";
import { fmtNum } from "../../domain/training";
import { workouts } from "../../domain/workout";
import { sameName } from "../../domain/exercises";
import { dateKey } from "../../domain/calendar";

export type Measure = "e1rm" | "heaviest" | "volume" | "most" | "km" | "min";
export const MEASURE: Record<Measure, { label: string; unit: string; dp: number }> = { e1rm: { label: "Est. 1RM", unit: "kg", dp: 1 }, heaviest: { label: "Heaviest", unit: "kg", dp: 1 }, volume: { label: "Volume", unit: "kg", dp: 0 }, most: { label: "Most reps", unit: "reps", dp: 0 }, km: { label: "Distance", unit: "km", dp: 1 }, min: { label: "Time", unit: "min", dp: 0 } };
export const RANGES = [{ v: "30", label: "1M" }, { v: "91", label: "3M" }, { v: "182", label: "6M" }, { v: "365", label: "1Y" }] as const;

export function exercisePageModel(p: { exercise: string }) {
  const muscles = () => musclesOf(catalog().variant(p.exercise).movement);
  const list = createMemo(() => sessions(state.events, p.exercise));
  const days = createMemo(() => byDay(list())), rec = createMemo(() => records(days()));
  const cardio = () => catalog().variant(p.exercise).variant.tracks === "distance" || (list().length > 0 && list().every(s => s.e1rm === undefined && (s.km || s.min)));
  const [picked, setPicked] = createSignal<Measure>(), [range, setRange] = createSignal<typeof RANGES[number]["v"]>("91");
  const tracks = () => catalog().variant(p.exercise).variant.tracks, held = () => tracks() === "time";
  // With no weight to compare, a lift is its most reps, or its longest hold.
  const options = (): Measure[] => cardio() ? ["km", "min"] : held() || !list().some(s => s.e1rm) ? ["most"] : ["e1rm", "heaviest", "volume"];
  const measure = () => { const m = picked(); return m && options().includes(m) ? m : options()[0]; };
  const value = (s: Session) => s[measure()] || undefined, show = (n: number) => fmtNum(+n.toFixed(MEASURE[measure()].dp));
  const inRange = createMemo(() => { const from = Date.now() - +range() * 864e5; return days().filter(s => s.at >= from && value(s)); });
  const prDays = createMemo(() => new Set(workouts(state.events).filter(w => w.status === "completed" && prsIn(state.events, w).some(x => sameName(x.exercise, p.exercise))).map(w => dateKey(w.at))));
  const isPR = (s: Session) => prDays().has(dateKey(s.at));
  const now = () => inRange().at(-1), change = () => { const a = inRange()[0], b = now(); return a && b && a !== b ? value(b)! - value(a)! : undefined; };
  const label = () => held() ? "Longest hold" : MEASURE[measure()].label, units = () => held() ? "s" : MEASURE[measure()].unit;
  const top = () => { const m = measure(); if (m !== "most") return rec()[m]; const b = days().reduce<Session | undefined>((a, s) => (s.most ?? 0) > (a?.most ?? 0) ? s : a, undefined); return b && { value: b.most!, at: b.at }; };
  return { muscles, list, days, rec, setPicked, range, setRange, tracks, held, options, measure, value, show, inRange, isPR, now, change, label, units, top };
}
