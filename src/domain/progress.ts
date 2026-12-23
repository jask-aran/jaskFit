import type { Event, Workout, WorkoutSet } from "./types";
import { exerciseHistory, workouts } from "./workout";
import { sameName } from "./exercises";
import { e1rm } from "./training";
import { dateKey } from "./calendar";

// Progress per exercise, worked out from the log each time (nothing stored): one point per finished workout, and the
// records (PRs) those sessions hold. A PR is a session beating every earlier session on that measure.
type Lift = Extract<WorkoutSet, { kind: "strength" }>;
const lifts = (sets: readonly WorkoutSet[]) => sets.filter((s): s is Lift => s.kind === "strength" && !s.warmup && s.reps > 0);

export type Session = {
  workoutId: string; at: number; sets: WorkoutSet[];
  // Strength: the best set by estimated one-rep max, the heaviest weight, kg × reps summed.
  top?: Lift; e1rm?: number; heaviest?: number; volume: number;
  // The most reps (or seconds held) in one set.
  most?: number;
  // Cardio: the longest distance and time.
  km?: number; min?: number;
};
export function session(workoutId: string, at: number, sets: WorkoutSet[]): Session {
  const ls = lifts(sets);
  let top: Lift | undefined;
  for (const s of ls) if (s.loadKg > 0 && (!top || e1rm(s.loadKg, s.reps) > e1rm(top.loadKg, top.reps))) top = s;
  const cardio = sets.filter(s => s.kind === "cardio");
  const km = Math.max(0, ...cardio.map(s => (s.distanceM ?? 0) / 1000)), min = Math.max(0, ...cardio.map(s => s.durationSec / 60));
  return {
    workoutId, at, sets, top, volume: ls.reduce((t, s) => t + s.loadKg * s.reps, 0),
    ...(top ? { e1rm: e1rm(top.loadKg, top.reps) } : {}),
    ...(ls.some(s => s.loadKg > 0) ? { heaviest: Math.max(...ls.map(s => s.loadKg)) } : {}),
    ...(ls.length ? { most: Math.max(...ls.map(s => s.reps)) } : {}),
    ...(km ? { km } : {}), ...(min ? { min } : {}),
  };
}
// Oldest first.
export const sessions = (events: readonly Event[], exercise: string): Session[] =>
  exerciseHistory(events as Event[], exercise).map(h => session(h.workoutId, h.at, h.sets)).sort((a, b) => a.at - b.at);

export type PRKind = "e1rm" | "heaviest" | "volume" | "reps" | "km" | "min";
export type PR = { kind: PRKind; value: number; at: number; workoutId: string; set?: Lift; reps?: number };
const better = (a: number | undefined, b: number | undefined) => a !== undefined && a > 0 && (b === undefined || a > b + 1e-9);

// The all-time records: estimated 1RM, heaviest weight, best session volume, and the heaviest weight lifted for each
// rep count from 1 to 12 (rep maxes).
export function records(list: readonly Session[]) {
  const out: Partial<{ [k in Exclude<PRKind, "reps">]: PR }> = {}, reps = new Map<number, PR>();
  for (const s of list) {
    if (better(s.e1rm, out.e1rm?.value)) out.e1rm = { kind: "e1rm", value: s.e1rm!, at: s.at, workoutId: s.workoutId, set: s.top };
    if (better(s.heaviest, out.heaviest?.value)) out.heaviest = { kind: "heaviest", value: s.heaviest!, at: s.at, workoutId: s.workoutId };
    if (better(s.volume, out.volume?.value)) out.volume = { kind: "volume", value: s.volume, at: s.at, workoutId: s.workoutId };
    if (better(s.km, out.km?.value)) out.km = { kind: "km", value: s.km!, at: s.at, workoutId: s.workoutId };
    if (better(s.min, out.min?.value)) out.min = { kind: "min", value: s.min!, at: s.at, workoutId: s.workoutId };
    for (const l of lifts(s.sets)) if (l.reps <= 12 && better(l.loadKg, reps.get(l.reps)?.value)) reps.set(l.reps, { kind: "reps", value: l.loadKg, reps: l.reps, at: s.at, workoutId: s.workoutId, set: l });
  }
  return { ...out, repMaxes: [...reps.values()].sort((a, b) => a.reps! - b.reps!) };
}

// The PRs a workout set: for each exercise in it, every measure it beat all earlier sessions on. A first-ever session
// sets none (there was nothing to beat).
export function prsIn(events: readonly Event[], w: Workout): { exercise: string; kinds: PRKind[] }[] {
  const names: string[] = [];
  for (const s of w.sets) if (!names.some(n => sameName(n, s.exercise))) names.push(s.exercise);
  return names.map(exercise => {
    const before = sessions(events, exercise).filter(s => s.workoutId !== w.id && s.at < w.at);
    if (!before.length) return { exercise, kinds: [] };
    const mine = session(w.id, w.at, w.sets.filter(s => sameName(s.exercise, exercise))), r = records(before);
    const kinds = (["e1rm", "heaviest", "volume", "km", "min"] as const).filter(k => better(mine[k === "e1rm" ? "e1rm" : k], r[k]?.value));
    const repPr = lifts(mine.sets).some(l => { const m = r.repMaxes.find(x => x.reps === l.reps); return l.reps <= 12 && (m ? better(l.loadKg, m.value) : false); });
    return { exercise, kinds: repPr ? [...kinds, "reps" as const] : kinds };
  }).filter(x => x.kinds.length);
}
export const prCount = (events: readonly Event[], w: Workout) => prsIn(events, w).reduce((n, x) => n + x.kinds.length, 0);
// Exercises you've done, most recent first.
export function doneExercises(events: readonly Event[]) {
  const out: { name: string; at: number }[] = [];
  for (const w of workouts(events as Event[]).filter(x => x.status === "completed").sort((a, b) => b.at - a.at))
    for (const s of w.sets) if (!out.some(o => sameName(o.name, s.exercise))) out.push({ name: s.exercise, at: w.at });
  return out;
}
// One entry per day: every session that day merged, sets in the order you did them. History and the chart read this.
export function byDay(list: readonly Session[]): Session[] {
  const days = new Map<string, Session[]>();
  for (const s of list) { const k = dateKey(s.at); days.set(k, [...(days.get(k) ?? []), s]); }
  return [...days.values()].map(d => session(d[0].workoutId, d[0].at, d.flatMap(s => s.sets)));
}

// How an exercise is going, in one figure and its change. The figure is the best of the week up to your latest session
// (so a light day after a heavy one isn't a loss), against the best of the week ending four weeks before it. With less
// history than that it's against your first session, over the days there have been.
export type Lately = { unit: "kg" | "km" | "reps" | "min"; now: number; pts: { at: number; v: number }[]; change?: { by: number; days: number } };
const DAY = 864e5;
export function lately(list: readonly Session[]): Lately | undefined {
  const unit = list.some(s => s.e1rm) ? "kg" as const : list.some(s => s.km) ? "km" as const : list.some(s => s.most) ? "reps" as const : "min" as const;
  const of = (s: Session) => unit === "kg" ? s.e1rm : unit === "km" ? s.km : unit === "reps" ? s.most : s.min;
  const pts = list.flatMap(s => { const v = of(s); return v ? [{ at: s.at, v }] : []; }), last = pts.at(-1);
  if (!last) return undefined;
  const best = (to: number) => { const w = pts.filter(p => p.at <= to && p.at > to - 7 * DAY); return w.length ? Math.max(...w.map(p => p.v)) : undefined; };
  const now = best(last.at)!, back = pts.filter(p => p.at <= last.at - 28 * DAY).at(-1);
  if (back) return { unit, now, pts, change: { by: now - best(back.at)!, days: Math.round((last.at - back.at) / DAY) } };
  const first = pts[0], days = Math.round((last.at - first.at) / DAY);
  return { unit, now, pts, ...(days >= 7 ? { change: { by: now - first.v, days } } : {}) };
}
