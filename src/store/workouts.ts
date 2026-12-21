import { identifier } from "../domain/parse";
import { beginWorkout, manualWorkout, readWorkoutAction, transitionWorkout, type ManualWorkout, type WorkoutAction } from "../machines/workout";
import { putEvent } from "./events";
import { transact } from "./session";
import { readCustomExercise, readPreset } from "../domain/codec";
import { sameName } from "../domain/exercises";
import type { CustomExercise, Preset } from "../domain/types";

export function startWorkout(name: string, at = Date.now()) {
  return transact(() => {
    const result = beginWorkout(name, at);
    return { changes: { events: [result] }, result };
  });
}
export async function recordWorkout(input: ManualWorkout) {
  const result = manualWorkout(input);
  await putEvent(result, "absent");
  return result;
}
export async function updateWorkout(id: string, action: WorkoutAction) {
  const key = identifier(id), command = readWorkoutAction(action);
  return transact(current => {
    const session = current.events.find(e => e.id === key);
    if (!session || session.kind !== "workout") throw new Error("Workout not found");
    const result = transitionWorkout(session, command);
    return { changes: { events: [result] }, result };
  });
}
export function cancelWorkout(id: string) {
  return transact(current => {
    const key = identifier(id);
    const session = current.events.find(e => e.id === key);
    if (!session || session.kind !== "workout") throw new Error("Workout not found");
    if (session.status === "completed") throw new Error("Workout is already completed");
    return { changes: { deleteEvents: [session.id] }, result: undefined };
  });
}

// Saved workouts: put one (new or renamed), or delete it. A second save with the same name replaces the first.
export function putPreset(preset: Preset) {
  const next = readPreset(preset);
  return transact(current => {
    const same = current.presets.find(p => p.id !== next.id && sameName(p.name, next.name));
    return { changes: { presets: [next], ...(same ? { deletePresets: [same.id] } : {}) }, result: next };
  });
}
// Exercises you added: save one (it's queued to send for review), or mark it sent.
export function putExercise(x: CustomExercise) {
  const next = readCustomExercise(x);
  return transact(current => {
    const same = (current.exercises ?? []).find(e => e.id !== next.id && sameName(e.name, next.name));
    if (same) return { changes: {}, result: same };
    return { changes: { exercises: [next] }, result: next };
  });
}
export function deletePreset(id: string) {
  const key = identifier(id);
  return transact(() => ({ changes: { deletePresets: [key] }, result: undefined }));
}
