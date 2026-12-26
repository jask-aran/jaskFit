import { createSignal } from "solid-js";
import { state } from "../store/store";
import { workouts } from "../domain/workout";
import type { Workout } from "../domain/types";
import { prunePlans, seedPlan } from "./plan";
import type { Plan } from "../domain/training";

/* A template being written is laid out as a workout that isn't in the log: the same plan, rows and picker, and nothing
   to tick. It lives only as long as its page. */
const [drafts, setDrafts] = createSignal<Record<string, Workout>>({});
export const draftOf = (id?: string): Workout | undefined => id ? drafts()[id] : undefined;
export function openDraft(id: string, name: string, plan: Plan) {
  const at = Date.now();
  setDrafts(d => ({ ...d, [id]: { id, kind: "workout", name, at, status: "paused", pausedAt: at, activeMs: 0, sets: [] } })); seedPlan(id, plan);
}
export const nameDraft = (id: string, name: string) => setDrafts(d => d[id] ? { ...d, [id]: { ...d[id], name } } : d);
export function dropDraft(id: string) { setDrafts(({ [id]: _, ...rest }) => rest); prunePlans(k => k !== id); }
/** A workout in the log, or one being laid out as a template. */
export const workoutOf = (id?: string) => id ? workouts(state.events).find(w => w.id === id) ?? draftOf(id) : undefined;
