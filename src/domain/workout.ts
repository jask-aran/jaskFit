import { identifier, list, numberIn, positive, record, text, timestamp, uniqueIds } from "./parse";
import type { Event, Workout, WorkoutSet } from "./types";
import { dateKey } from "./calendar";

export function readSet(value: unknown): WorkoutSet {
  const v = record(value, "exercise set");
  const base = { id: identifier(v.id), exercise: text(v.exercise, "exercise") };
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
  };
}

export function readWorkout(value: unknown): Workout {
  const v = record(value, "workout");
  if (v.kind !== "workout") throw new Error("Expected a workout");
  const at = timestamp(v.at), activeMs = numberIn(v.activeMs, "active duration");
  const base = {
    kind: "workout" as const, id: identifier(v.id), name: text(v.name, "workout name"), at, activeMs,
    sets: uniqueIds(list(v.sets, "sets").map(readSet), "set"),
    ...(v.notes === undefined ? {} : { notes: text(v.notes, "workout notes") }),
  };
  const boundary = (time: unknown) => {
    const ms = timestamp(time);
    if (ms - at < activeMs) throw new Error("Workout duration exceeds elapsed time");
    return ms;
  };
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
  const open = workouts(events).filter(w => w.status !== "completed");
  if (open.length > 1) throw new Error("Only one workout can be in progress");
  return open[0];
}
export const activeDuration = (w: Workout, now = Date.now()) => w.status === "running"
  ? w.activeMs + Math.max(0, now - w.since) : w.activeMs;

// Only completed sessions count towards training history. Reported energy
// stays separate from food and maintenance, which already includes activity.
export function trainingSummary(events: Event[], from: string, through: string) {
  const sessions = workouts(events).filter(w => w.status === "completed" && dateKey(w.at) >= from && dateKey(w.at) <= through);
  const totals = { sessions: sessions.length, activeMs: 0, workingSets: 0, reps: 0, volumeKg: 0,
    cardioSec: 0, distanceM: 0, reportedKcal: 0, energyReports: 0 };
  for (const w of sessions) {
    totals.activeMs += w.activeMs;
    if (w.status === "completed" && w.reportedKcal !== undefined) {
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
  const name = exercise.trim().toLowerCase();
  return workouts(events).flatMap(w => {
    if (w.status !== "completed") return [];
    const sets = w.sets.filter(s => s.exercise.toLowerCase() === name);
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
