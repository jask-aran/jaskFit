import { uid } from "../domain/id";
import { identifier, list, numberIn, positive, record, timestamp } from "../domain/parse";
import type { ExerciseSet, Workout, WorkoutBlock, WorkoutSet } from "../domain/types";
import { activeDuration, readBlocks, readSet, readWorkout } from "../domain/workout";

export type WorkoutAction =
  | { type: "pause" | "resume"; at: number }
  | { type: "finish"; at: number; reportedKcal?: number }
  | { type: "putSet"; set: WorkoutSet }
  | { type: "removeSet"; id: string }
  | { type: "notes"; text: string }
  | { type: "layout"; blocks: WorkoutBlock[] };

export type ManualWorkout = {
  name: string; durationSec: number; at?: number; reportedKcal?: number;
  sets?: ExerciseSet[]; notes?: string;
};

export function beginWorkout(name: string, at = Date.now()): Workout {
  return readWorkout({ kind: "workout", id: uid(), name, at, status: "running", since: at, activeMs: 0, sets: [] });
}

// A previously finished session has no pause history. Its stated duration is
// active time. When the start is omitted, count back from the time of logging.
export function manualWorkout(input: ManualWorkout, now = Date.now()): Workout {
  const v = record(input, "workout");
  const activeMs = Math.round(positive(v.durationSec, "duration") * 1000);
  const at = v.at === undefined ? now - activeMs : timestamp(v.at);
  const sets = v.sets === undefined ? [] : list(v.sets, "sets").map(s => ({ ...record(s, "exercise set"), id: uid() }));
  return readWorkout({
    id: uid(), kind: "workout", name: v.name, at, sets, notes: v.notes,
    status: "completed", endedAt: at + activeMs, activeMs, reportedKcal: v.reportedKcal,
  });
}

// Parse commands before queueing so later changes to the caller's draft
// cannot change the set, time or action being saved.
export function readWorkoutAction(value: unknown): WorkoutAction {
  const v = record(value, "workout action");
  switch (v.type) {
    case "putSet": return { type: v.type, set: readSet(v.set) };
    case "removeSet": return { type: v.type, id: identifier(v.id) };
    case "layout": return { type: v.type, blocks: readBlocks(v.blocks) };
    case "notes":
      if (typeof v.text !== "string") throw new Error("Invalid workout notes");
      return { type: v.type, text: v.text.trim() };
    case "pause":
    case "resume": return { type: v.type, at: timestamp(v.at) };
    case "finish": return {
      type: v.type, at: timestamp(v.at),
      reportedKcal: v.reportedKcal === undefined ? undefined : numberIn(v.reportedKcal, "reported energy"),
    };
    default: throw new Error("Unknown workout action");
  }
}

// Every transition produces a complete, persistable snapshot. Correcting sets
// after completion is allowed. Restarting the clock on a finished session isn't.
export function transitionWorkout(w: Workout, action: WorkoutAction): Workout {
  switch (action.type) {
    case "putSet": {
      const index = w.sets.findIndex(s => s.id === action.set.id);
      const sets = w.sets.slice();
      if (index < 0) sets.push(action.set); else sets[index] = action.set;
      return readWorkout({ ...w, sets });
    }
    case "removeSet": return readWorkout({ ...w, sets: w.sets.filter(s => s.id !== action.id) });
    case "notes": return readWorkout({ ...w, notes: action.text.trim() || undefined });
    case "layout": return readWorkout({ ...w, blocks: action.blocks });
  }
  if (w.status === "completed") throw new Error("Workout is already completed");
  const boundary = w.status === "running" ? w.since : w.pausedAt;
  if (action.at < boundary) throw new Error("Workout clock cannot move backwards");
  const { id, kind, name, at, sets, notes, blocks } = w;
  const base = { id, kind, name, at, sets, notes, blocks, activeMs: activeDuration(w, action.at) };
  switch (action.type) {
    case "pause":
      if (w.status !== "running") throw new Error("Only a running workout can pause");
      return readWorkout({ ...base, status: "paused", pausedAt: action.at });
    case "resume":
      if (w.status !== "paused") throw new Error("Only a paused workout can resume");
      return readWorkout({ ...base, status: "running", since: action.at });
    case "finish":
      return readWorkout({ ...base, status: "completed", endedAt: action.at, reportedKcal: action.reportedKcal });
    default: throw new Error("Unknown workout action");
  }
}
