import { uid } from "../domain/id";
import type { Workout, WorkoutSet } from "../domain/types";
import { activeDuration, readWorkout } from "../domain/workout";

export type WorkoutAction =
  | { type: "pause" | "resume"; at: number }
  | { type: "finish"; at: number; reportedKcal?: number }
  | { type: "putSet"; set: WorkoutSet }
  | { type: "removeSet"; id: string }
  | { type: "notes"; text: string };

export function beginWorkout(name: string, at = Date.now()): Workout {
  return readWorkout({ kind: "workout", id: uid(), name, at, status: "running", since: at, activeMs: 0, sets: [] });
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
  }
  if (w.status === "completed") throw new Error("Workout is already completed");
  const boundary = w.status === "running" ? w.since : w.pausedAt;
  if (action.at < boundary) throw new Error("Workout clock cannot move backwards");
  const activeMs = activeDuration(w, action.at);
  switch (action.type) {
    case "pause":
      if (w.status !== "running") throw new Error("Only a running workout can pause");
      return readWorkout({ ...w, status: "paused", activeMs, pausedAt: action.at });
    case "resume":
      if (w.status !== "paused") throw new Error("Only a paused workout can resume");
      return readWorkout({ ...w, status: "running", since: action.at });
    case "finish":
      return readWorkout({ ...w, status: "completed", activeMs, endedAt: action.at, reportedKcal: action.reportedKcal });
  }
}
