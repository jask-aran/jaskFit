import type { Event, Preset, PresetExercise, Workout, WorkoutBlock, WorkoutSet } from "./types";
import { uid } from "./id";
import { exerciseHistory } from "./workout";
import { findExercise, sameName } from "./exercises";

// What the workout screen shows on top of a saved workout. A saved workout holds only the sets you have ticked off
// (main's model). The rows you haven't ticked yet, and the order you added exercises in, are a plan kept beside it
// on the device: ticking a row saves it as a set with the row's id, unticking removes that set.
export type PlanRow = { id: string; kg?: number; reps?: number; warm?: boolean; min?: number; km?: number; type?: "drop" | "failure" };
export type Plan = { ex: string[]; rows: Record<string, PlanRow[]>; rest: Record<string, number> };
export const emptyPlan = (): Plan => ({ ex: [], rows: {}, rest: {} });

// An exercise can come more than once in a workout: each time is a block, keyed by its name and, from the second on,
// " #2", " #3"… Sets keep the plain exercise name; which block a set is in is which block's rows hold its id.
const SUFFIX = / #\d+$/;
export const blockName = (key: string) => key.replace(SUFFIX, "");
export const sameBlock = (a: string, b: string) => sameName(blockName(a), blockName(b)) && (a.match(SUFFIX)?.[0] ?? "") === (b.match(SUFFIX)?.[0] ?? "");
export function nextBlock(keys: readonly string[], name: string) {
  const n = keys.filter(k => sameName(blockName(k), name)).length;
  return n ? `${name} #${n + 1}` : name;
}

// The layout to save in the log: each block in order with the ids of its ticked sets, and its rest.
export function layoutOf(w: Workout, plan: Plan): WorkoutBlock[] {
  const logged = new Set(w.sets.map(s => s.id));
  return exerciseOrder(w, plan).map(key => {
    const rest = Object.entries(plan.rest).find(([k]) => sameBlock(k, key))?.[1];
    return { key, sets: rowsFor(w, plan, key).filter(r => logged.has(r.id)).map(r => r.id), ...(rest !== undefined ? { rest } : {}) };
  }).filter(b => b.sets.length);
}
// A workout opened where its plan isn't (another device, cleared storage) takes its layout from the log.
export function withLayout(w: Workout, plan: Plan): Plan {
  if (plan.ex.length || !w.blocks?.length) return plan;
  const byId = new Map(w.sets.map(s => [s.id, s]));
  const out = emptyPlan();
  for (const b of w.blocks) {
    out.ex.push(b.key);
    out.rows[b.key] = b.sets.flatMap(id => { const s = byId.get(id); return s ? [rowFromSet(s)] : []; });
    if (b.rest !== undefined) out.rest[b.key] = b.rest;
  }
  return out;
}
// Blocks in the order you added them, then any exercise only the saved sets know about.
export function exerciseOrder(w: Workout, plan: Plan) {
  const out: string[] = [];
  for (const k of plan.ex) if (!out.some(o => sameBlock(o, k))) out.push(k);
  for (const s of w.sets) if (!out.some(o => sameName(blockName(o), s.exercise))) out.push(s.exercise);
  return out;
}
export const rowFromSet = (s: WorkoutSet): PlanRow => s.kind === "cardio"
  ? { id: s.id, min: Math.round(s.durationSec / 6) / 10, ...(s.distanceM === undefined ? {} : { km: Math.round(s.distanceM) / 1000 }) }
  : { id: s.id, kg: s.loadKg, reps: s.reps, ...(s.warmup ? { warm: true } : {}), ...(s.type ? { type: s.type } : {}) };
const planned = (plan: Plan, key: string) => Object.entries(plan.rows).find(([k]) => sameBlock(k, key))?.[1] ?? [];
// A block's rows, then (in the exercise's first block) any saved set no block holds (another device, cleared storage).
export function rowsFor(w: Workout, plan: Plan, key: string): PlanRow[] {
  // A finished workout's plan holds each logged set's id and nothing else, so the saved set supplies the figures. What
  // the plan does say comes first: it's what's being typed.
  const logged = new Map(w.sets.map(s => [s.id, s])), name = blockName(key);
  const rows = planned(plan, key).map(r => { const s = logged.get(r.id); return s ? { ...rowFromSet(s), ...r } : r; });
  const first = exerciseOrder(w, plan).find(k => sameName(blockName(k), name));
  if (!first || !sameBlock(first, key)) return rows;
  const held = new Set(Object.entries(plan.rows).filter(([k]) => sameName(blockName(k), name)).flatMap(([, r]) => r.map(x => x.id)));
  return [...rows, ...w.sets.filter(s => sameName(s.exercise, name) && !held.has(s.id)).map(rowFromSet)];
}
// Rest is off unless you set it, as in Strong. The workout's own choice for a block (from its template, or changed
// during it) comes first, then your default for the exercise, then none.
export const REST_CHOICES = [0, 60, 90, 120, 150, 180] as const;
export function restFor(plan: Plan, key: string, defaults: Readonly<Record<string, number>> = {}) {
  const own = Object.entries(plan.rest).find(([k]) => sameBlock(k, key))?.[1];
  if (own !== undefined) return own;
  return Object.entries(defaults).find(([k]) => sameName(k, blockName(key)))?.[1] ?? 0;
}
// Move one item to a new place, the others keeping their order. Out-of-range places are clamped.
export function moveTo<T>(items: readonly T[], from: number, to: number): T[] {
  if (from < 0 || from >= items.length) return [...items];
  const out = [...items], [it] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, it);
  return out;
}
// Put a removed row back where it was, so an undo restores the same set in the same place.
export function insertAt<T>(items: readonly T[], at: number, item: T): T[] {
  const out = [...items];
  out.splice(Math.max(0, Math.min(out.length, at)), 0, item);
  return out;
}
export const loggedIds = (w: Workout) => new Set(w.sets.map(s => s.id));
export const isCardio = (name: string, sets: readonly WorkoutSet[] = []) =>
  findExercise(name)?.cardio === true || sets.some(s => s.kind === "cardio" && sameName(s.exercise, name));

// A row as a set to save, or the reason it can't be saved yet.
export function setFromRow(row: PlanRow, exercise: string, cardio: boolean, tracks?: string): WorkoutSet | string {
  if (cardio) {
    if (!(row.min! > 0)) return "Add the minutes first";
    if (row.km !== undefined && !(row.km > 0)) return "Distance has to be more than 0";
    return { id: row.id, exercise, kind: "cardio", durationSec: Math.round(row.min! * 60), ...(row.km ? { distanceM: Math.round(row.km * 1000) } : {}) };
  }
  if (!(row.reps! > 0) || !Number.isInteger(row.reps)) return tracks === "time" ? "Add the seconds first" : "Add the reps first";
  // Timed holds and reps-only lifts have no weight; a hold's seconds sit where reps do, as the library's Plank always has.
  if (tracks === "time" || tracks === "reps") return { id: row.id, exercise, kind: "strength", reps: row.reps!, loadKg: 0, ...(row.warm ? { warmup: true } : {}), ...(row.type && !row.warm ? { type: row.type } : {}) };
  if (row.kg !== undefined && !(row.kg >= 0)) return "Weight can't be negative";
  return { id: row.id, exercise, kind: "strength", reps: row.reps!, loadKg: row.kg ?? 0, ...(row.warm ? { warmup: true } : {}), ...(row.type && !row.warm ? { type: row.type } : {}) };
}
// What a ticked set records beyond the row: when it was ticked, by the time of day and the workout's clock, and for bodyweight or assisted lifts your trend weight
// then (so history doesn't shift when the trend is recalculated) and the assistance.
export function stamp(set: WorkoutSet, tracks: string, done: { doneAt: number; doneMs?: number }, bodyKg?: number): WorkoutSet {
  if (set.kind !== "strength") return { ...set, ...done };
  return { ...set, ...done, ...((tracks === "bodyweight" || tracks === "assisted") && bodyKg ? { bodyKg: Math.round(bodyKg * 10) / 10 } : {}),
    ...(tracks === "assisted" ? { assistKg: set.loadKg } : {}) };
}

// Last time: the sets of the most recent finished session with this exercise that started before this one.
export function previousFor(events: readonly Event[], exercise: string, before: number): WorkoutSet[] | undefined {
  return exerciseHistory(events as Event[], exercise).filter(h => h.at < before).at(-1)?.sets;
}
// Ticking an empty row takes last time's numbers for that set, like the grey hints in the row.
export function fill(row: PlanRow, prev?: WorkoutSet): PlanRow {
  if (!prev) return row;
  const p = rowFromSet(prev), out: PlanRow = { ...row };
  for (const k of ["kg", "reps", "min", "km"] as const) if (out[k] === undefined && p[k] !== undefined) out[k] = p[k];
  return out;
}
// A new exercise starts with as many rows as last time (3 if never done), each blank so the hints show.
export const newRows = (prev?: readonly WorkoutSet[]): PlanRow[] => Array.from({ length: prev?.length || 3 }, (_, i) =>
  ({ id: uid(), ...(prev?.[i]?.kind === "strength" && prev[i].warmup ? { warm: true } : {}) }));
// Save a workout as a preset: each block in order with the sets you did (the numbers, not the ticks), and its rest.
// Exercises with nothing done are left out.
export function presetFrom(w: Workout, plan: Plan, id: string, name = w.name): Preset {
  const done = new Map(w.sets.map(s => [s.id, s]));
  const exercises = exerciseOrder(w, plan).map((key): PresetExercise => {
    const sets = rowsFor(w, plan, key).flatMap(r => { const s = done.get(r.id); if (!s) return []; const { id: _, ...v } = rowFromSet(s); return [v]; });
    const rest = plan.rest[key];
    return { name: blockName(key), sets, ...(rest !== undefined ? { rest } : {}) };
  }).filter(e => e.sets.length);
  return { id, name, exercises };
}
// A template as it's laid out: every block with its rows, whatever's been filled in of them. An exercise with no sets isn't in it.
export const presetOfPlan = (w: Workout, plan: Plan): PresetExercise[] => exerciseOrder(w, plan).map((key): PresetExercise => {
  const rest = Object.entries(plan.rest).find(([k]) => sameBlock(k, key))?.[1];
  return { name: blockName(key), sets: rowsFor(w, plan, key).map(({ id: _, type: __, ...v }) => Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined && x !== false))), ...(rest !== undefined ? { rest } : {}) };
}).filter(e => e.sets.length);
// Start from a preset: a fresh plan with its blocks, rows filled from it, nothing ticked.
export function planFromPreset(p: Preset): Plan {
  const plan = emptyPlan();
  for (const e of p.exercises) {
    const key = nextBlock(plan.ex, e.name);
    plan.ex.push(key);
    plan.rows[key] = e.sets.map(s => ({ ...s, id: uid() }));
    if (e.rest !== undefined) plan.rest[key] = e.rest;
  }
  return plan;
}
// Repeat a past workout: same exercises and numbers, nothing ticked.
export function planFrom(w: Workout): Plan {
  const plan = emptyPlan();
  for (const s of w.sets) {
    const name = plan.ex.find(n => sameName(n, s.exercise)) ?? (plan.ex.push(s.exercise), s.exercise);
    (plan.rows[name] ??= []).push({ ...rowFromSet(s), id: uid() });
  }
  return plan;
}

export const working = (w: Workout) => w.sets.filter(s => s.kind === "cardio" || !s.warmup);
export const volume = (w: Workout) => w.sets.reduce((t, s) => s.kind === "strength" && !s.warmup ? t + s.loadKg * s.reps : t, 0);
export const e1rm = (kg: number, reps: number) => reps <= 1 ? kg : kg * (1 + reps / 30);
export function best(sets: readonly WorkoutSet[]) {
  let top: Extract<WorkoutSet, { kind: "strength" }> | undefined;
  for (const s of sets) if (s.kind === "strength" && !s.warmup && s.loadKg > 0 && (!top || e1rm(s.loadKg, s.reps) > e1rm(top.loadKg, top.reps))) top = s;
  return top;
}
// Best yet: this session's best set beats every earlier session's best for the exercise.
export function bestYet(events: readonly Event[], w: Workout, exercise: string) {
  const mine = best(w.sets.filter(s => sameName(s.exercise, exercise)));
  if (!mine) return false;
  const before = exerciseHistory(events as Event[], exercise).filter(h => h.at < w.at && h.workoutId !== w.id);
  return before.length > 0 && before.every(h => { const b = best(h.sets); return !b || e1rm(b.loadKg, b.reps) < e1rm(mine.loadKg, mine.reps); });
}

export const fmtNum = (n: number) => n.toLocaleString("en-AU", { maximumFractionDigits: 1 });
export function fmtClock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}
export function fmtDur(ms: number) {
  const m = Math.max(1, Math.round(ms / 60000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
}
export const fmtSet = (s: WorkoutSet) => s.kind === "cardio"
  ? `${fmtNum(Math.round(s.durationSec / 6) / 10)} min${s.distanceM ? ` · ${fmtNum(s.distanceM / 1000)} km` : ""}`
  : s.loadKg ? `${fmtNum(s.loadKg)} kg × ${s.reps}` : `${s.reps} reps`;
// In a table that already says kg: just the numbers.
export const fmtPair = (s: WorkoutSet, tracks?: string) => tracks === "time" && s.kind === "strength" ? `${s.reps} s` : fmtSet(s).replace(" kg × ", " × ");
export function defaultName(at: number) {
  const h = new Date(at).getHours();
  return h < 5 ? "Night workout" : h < 12 ? "Morning workout" : h < 17 ? "Afternoon workout" : h < 21 ? "Evening workout" : "Night workout";
}
