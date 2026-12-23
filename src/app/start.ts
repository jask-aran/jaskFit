import { haptic, reportSaveError } from "../port";
import { state, startWorkout, updateWorkout } from "../store/store";
import { workouts } from "../domain/workout";
import { defaultName, planFrom, planFromPreset } from "../domain/training";
import { open } from "./nav";
import { seedPlan } from "./plan";
import type { Preset, Workout } from "../domain/types";

// One open workout at a time, as the log allows: starting while one is open goes back to it.
export const current = () => workouts(state.events).find(w => w.status !== "completed");
export function begin(from?: Workout | Preset) {
  const open0 = current();
  if (open0) { haptic("open"); return open({ name: "workout", workoutId: open0.id }); }
  const at = Date.now();
  startWorkout(from?.name ?? defaultName(at), at).then(w => {
    if (from) seedPlan(w.id, "exercises" in from ? planFromPreset(from) : planFrom(from));
    open({ name: "workout", workoutId: w.id });
  }).catch(reportSaveError);
}
export const pauseOrResume = (w: Workout) => updateWorkout(w.id, { type: w.status === "paused" ? "resume" : "pause", at: Date.now() }).catch(reportSaveError);
