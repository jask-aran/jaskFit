import { identifier, keepUnknown, list, numberIn, positive, record, text, timestamp, uniqueIds } from "./parse";
import type { Event, Workout, WorkoutBlock, WorkoutSet } from "./types";
import { dateKey, isDateKey } from "./calendar";

export const readBlocks = (value: unknown): WorkoutBlock[] => list(value, "workout layout").map(b => { const x = record(b, "workout block");
  return { key: text(x.key, "block name"), sets: list(x.sets, "block sets").map(identifier), ...(x.rest === undefined ? {} : { rest: numberIn(x.rest, "block rest", 0, 3600) }) }; });
const bad = (field: string): never => { throw new Error("Invalid " + field); };
export function readSet(value: unknown): WorkoutSet {
  const v = record(value, "exercise set");
  return keepUnknown(knownSet(v), v, "id exercise kind durationSec distanceM reps loadKg warmup rir type side assistKg bodyKg doneAt doneMs");
}
function knownSet(v: Record<string, unknown>): WorkoutSet {
  const base = { id: identifier(v.id), exercise: text(v.exercise, "exercise"),
    ...(v.doneAt === undefined ? {} : { doneAt: timestamp(v.doneAt) }), ...(v.doneMs === undefined ? {} : { doneMs: numberIn(v.doneMs, "time into the workout") }) };
  if (v.kind === "cardio") return {
    ...base, kind: "cardio", durationSec: positive(v.durationSec, "duration"),
    ...(v.distanceM === undefined ? {} : { distanceM: positive(v.distanceM, "distance") }),
  };
  if (v.kind !== "strength") throw new Error("Unknown exercise kind");
  const reps = positive(v.reps, "reps");
  if (!Number.isSafeInteger(reps)) throw new Error("Invalid reps");
  if (v.warmup !== undefined && typeof v.warmup !== "boolean") throw new Error("Invalid warmup flag");
  return {
    ...base, kind: "strength", reps, loadKg: numberIn(v.loadKg, "load"),
    ...(v.warmup ? { warmup: true } : {}),
    ...(v.rir === undefined ? {} : { rir: numberIn(v.rir, "reps in reserve", 0, 10) }),
    ...(v.type === undefined ? {} : { type: v.type === "drop" || v.type === "failure" ? v.type : bad("set type") }),
    ...(v.side === undefined ? {} : { side: v.side === "left" || v.side === "right" ? v.side : bad("side") }),
    ...(v.assistKg === undefined ? {} : { assistKg: numberIn(v.assistKg, "assistance", 0, 500) }),
    ...(v.bodyKg === undefined ? {} : { bodyKg: positive(v.bodyKg, "body weight") }),
  };
}

export function readWorkout(value: unknown): Workout {
  const v = record(value, "workout");
  if (v.kind !== "workout") throw new Error("Expected a workout");
  const at = timestamp(v.at), activeMs = numberIn(v.activeMs, "active duration");
  if (!Number.isSafeInteger(activeMs)) throw new Error("Invalid active duration");
  const base = {
    kind: "workout" as const, id: identifier(v.id), name: text(v.name, "workout name"), at, activeMs,
    sets: uniqueIds(list(v.sets, "sets").map(readSet), "set"),
    ...(v.notes === undefined ? {} : { notes: text(v.notes, "workout notes") }),
    ...(v.blocks === undefined ? {} : { blocks: readBlocks(v.blocks) }),
  };
  const boundary = (time: unknown) => {
    const ms = timestamp(time);
    if (ms - at < activeMs) throw new Error("Workout duration exceeds elapsed time");
    return ms;
  };
  // A clock has exactly one boundary. Reject conflicting imported states
  // instead of silently choosing one of two possible timelines.
  if ((v.status !== "running" && v.since !== undefined) ||
      (v.status !== "paused" && v.pausedAt !== undefined) ||
      (v.status !== "completed" && (v.endedAt !== undefined || v.reportedKcal !== undefined))) {
    throw new Error("Conflicting workout state");
  }
  switch (v.status) {
    case "running": return { ...base, status: "running", since: boundary(v.since) };
    case "paused": return { ...base, status: "paused", pausedAt: boundary(v.pausedAt) };
    case "completed": {
      if (!activeMs) throw new Error("A completed workout needs a duration");
      const endedAt = boundary(v.endedAt);
      return {
        ...base, status: "completed", endedAt,
        ...(v.reportedKcal === undefined ? {} : { reportedKcal: numberIn(v.reportedKcal, "reported energy") }),
      };
    }
    default: throw new Error("Invalid workout status");
  }
}

export const workouts = (events: Event[]) => events.filter((e): e is Workout => e.kind === "workout")
  .sort((a, b) => a.at - b.at);
export function activeWorkout(events: Event[]) {
  let open: Exclude<Workout, { status: "completed" }> | undefined;
  for (const e of events) {
    if (e.kind !== "workout" || e.status === "completed") continue;
    if (open) throw new Error("Only one workout can be in progress");
    open = e;
  }
  return open;
}
export const activeDuration = (w: Workout, now = Date.now()) => w.status === "running"
  ? w.activeMs + Math.max(0, now - w.since) : w.activeMs;

/** The workout's clock as each set was ticked (at), and how long since the tick before it (ms), which is what that set took,
    its rest before it included. Going by the ticks, exercises done in turns each get their own time, and all of it adds up.
    Nothing when a set's time isn't known; a set added once the workout was over has none and is left out. */
export function setTimes(w: Workout): Map<string, { ms: number; at: number }> {
  const end = w.status === "running" ? w.since : w.status === "paused" ? w.pausedAt : w.endedAt, paused = end - w.at - w.activeMs >= 1000, ticks: { id: string; at: number }[] = [];
  for (const s of w.sets) {
    if (s.doneMs !== undefined) ticks.push({ id: s.id, at: s.doneMs });
    else if (w.status === "completed" && s.doneAt !== undefined && s.doneAt > w.endedAt) continue;
    // Before the clock was kept with each set: the time of day does, if the workout was never paused.
    else if (s.doneAt !== undefined && !paused) ticks.push({ id: s.id, at: Math.max(0, s.doneAt - w.at) });
    else return new Map();
  }
  ticks.sort((a, b) => a.at - b.at);
  return new Map(ticks.map((t, i) => [t.id, { ms: t.at - (ticks[i - 1]?.at ?? 0), at: t.at }]));
}

export function workoutsBetween(events: Event[], from: string, through: string) {
  if (!isDateKey(from) || !isDateKey(through) || through < from) throw new Error("Invalid workout date range");
  return workouts(events).filter(w => {
    const date = dateKey(w.at);
    return date >= from && date <= through;
  });
}

// Only completed sessions count towards training history. Reported energy
// stays separate from food and maintenance, which already includes activity.
export function trainingSummary(events: Event[], from: string, through: string) {
  const sessions = workoutsBetween(events, from, through).filter(w => w.status === "completed");
  const totals = { sessions: sessions.length, activeMs: 0, workingSets: 0, reps: 0, volumeKg: 0,
    cardioSec: 0, distanceM: 0, reportedKcal: 0, energyReports: 0 };
  for (const w of sessions) {
    totals.activeMs += w.activeMs;
    if (w.reportedKcal !== undefined) {
      totals.reportedKcal += w.reportedKcal;
      totals.energyReports++;
    }
    for (const s of w.sets) {
      if (s.kind === "cardio") {
        totals.cardioSec += s.durationSec;
        totals.distanceM += s.distanceM ?? 0;
      } else if (!s.warmup) {
        totals.workingSets++;
        totals.reps += s.reps;
        totals.volumeKg += s.loadKg * s.reps;
      }
    }
  }
  return totals;
}

export function exerciseHistory(events: Event[], exercise: string) {
  const normalise = (s: string) => text(s, "exercise").replace(/\s+/g, " ").toLowerCase();
  const name = normalise(exercise);
  return workouts(events).flatMap(w => {
    if (w.status !== "completed") return [];
    const sets = w.sets.filter(s => normalise(s.exercise) === name);
    if (!sets.length) return [];
    return [{ workoutId: w.id, at: w.at, sets }];
  });
}
export function personalRecords(events: Event[], exercise: string) {
  let heaviestKg: number | undefined, mostReps: number | undefined, furthestM: number | undefined;
  for (const { sets } of exerciseHistory(events, exercise)) for (const s of sets) {
    if (s.kind === "strength" && !s.warmup) {
      heaviestKg = Math.max(heaviestKg ?? 0, s.loadKg);
      mostReps = Math.max(mostReps ?? 0, s.reps);
    }
    if (s.kind === "cardio" && s.distanceM !== undefined) furthestM = Math.max(furthestM ?? 0, s.distanceM);
  }
  return { heaviestKg, mostReps, furthestM };
}
