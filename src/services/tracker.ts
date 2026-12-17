import { dateKey, isDateKey } from "../domain/calendar";
import { uid } from "../domain/id";
import { timestamp } from "../domain/parse";
import type { ExerciseSet } from "../domain/types";
import { activeDuration, activeWorkout, exerciseHistory, personalRecords, trainingSummary, workoutsBetween } from "../domain/workout";
import { energyOn } from "../store/derived";
import { setIntakeStatus } from "../store/profile";
import { savedLog } from "../store/session";
import { cancelWorkout, recordWorkout, startWorkout, updateWorkout } from "../store/workouts";

// In-page commands for features without a screen. No remote messages,
// native bridge or general-purpose database access. Read methods expose
// only immutable saved records or newly computed values.
const today = () => dateKey(Date.now());
const workouts = Object.freeze({
  start: startWorkout,
  record: recordWorkout,
  update: updateWorkout,
  cancel: cancelWorkout,
  addSet(id: string, set: ExerciseSet) {
    return updateWorkout(id, { type: "putSet", set: { ...set, id: uid() } });
  },
  active(now = Date.now()) {
    const w = activeWorkout(savedLog().events);
    return w && { ...w, durationMs: activeDuration(w, timestamp(now)) };
  },
  list(from = today(), through = from) {
    return workoutsBetween(savedLog().events, from, through);
  },
  summary(from = today(), through = from) {
    return trainingSummary(savedLog().events, from, through);
  },
  history(exercise: string) {
    return exerciseHistory(savedLog().events, exercise);
  },
  records(exercise: string) {
    return personalRecords(savedLog().events, exercise);
  },
});

function history(day: string) {
  if (!isDateKey(day)) throw new Error("Invalid diary date");
  savedLog();
  return energyOn();
}
export const tracker = Object.freeze({
  workouts,
  setIntakeStatus,
  intake(day = today()) { return history(day).intake(day); },
  maintenance(day = today()) { return history(day)(day); },
});

declare global { interface Window { jaskFit: typeof tracker } }
