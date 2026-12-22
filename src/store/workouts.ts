import { identifier, sameJson } from "../domain/parse";
import { beginWorkout, manualWorkout, readWorkoutAction, transitionWorkout, type ManualWorkout, type WorkoutAction } from "../machines/workout";
import { putEvent } from "./events";
import { transact } from "./session";
import { readCustomExercise, readGoal, readPreset, readSettings } from "../domain/codec";
import { dateKey } from "../domain/calendar";
import { uid } from "../domain/id";
import { reviseProfile } from "../domain/profile";
import type { Training } from "../domain/program";
import { sameName } from "../domain/exercises";
import type { CustomExercise, GoalPeriod, Preset, StrengthTarget } from "../domain/types";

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
// The Training page's save, all or nothing: the week's choices, the goal's strength and sessions, and the plan's workouts
// in place of the last plan's. A workout you saved yourself keeps its name; the plan's takes a number beside it.
export function saveTraining(input: { training: Training; presets: Omit<Preset, "id">[]; goal?: { original: GoalPeriod; strength: StrengthTarget } }, at = Date.now()) {
  const captured = structuredClone(input);
  return transact(current => {
    const old = current.presets.filter(p => p.plan), own = current.presets.filter(p => !p.plan), names = own.map(p => p.name), ids = new Set<string>();
    const presets = captured.presets.map(p => {
      let name = p.name; for (let n = 2; names.some(x => sameName(x, name)); n++) name = `${p.name} ${n}`;
      names.push(name);
      const id = old.find(o => sameName(o.name, name))?.id ?? uid(); ids.add(id);
      return readPreset({ ...p, id, name, plan: true });
    });
    const settings = reviseProfile(current.settings, readSettings({ training: captured.training }, current.settings), dateKey(at), current.events.some(e => dateKey(e.at) < dateKey(at)));
    let events: GoalPeriod[] | undefined;
    if (captured.goal) {
      const { original, strength } = captured.goal, saved = current.events.find(e => e.id === original.id);
      if (!sameJson(saved, original)) throw new Error("This goal has changed. Reopen Training before saving.");
      events = [readGoal({ ...original, strength, sessionsPerWeek: captured.training.days.length })];
    }
    return { changes: { settings, presets, deletePresets: old.filter(o => !ids.has(o.id)).map(o => o.id), ...(events ? { events } : {}) }, result: presets };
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
