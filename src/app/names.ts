import { catalog } from "../store/derived";
import { state } from "../store/store";
import { workouts } from "../domain/workout";
import { figureSlug, findExercise } from "../domain/exercises";
import { exerciseOrder, newRows, nextBlock, previousFor } from "../domain/training";
import { changePlan } from "./plan";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** An exercise's name in two parts, as every workout screen shows it: the movement, and which variant of it. */
export function twoPart(name: string) {
  const { movement, variant } = catalog().variant(name);
  return { move: movement.name, variant: variant.label === "Custom" ? "Your own" : cap(variant.label) };
}
const figures = new Map<string, string | null>();
/** The drawing of how a built-in exercise is done, by name; an exercise of your own has none. */
export function figureOf(name: string) {
  const listed = catalog().variant(name).variant.name; let f = figures.get(listed);
  if (f === undefined) { const e = findExercise(listed); figures.set(listed, f = e ? figureSlug(e.name) : null); }
  return f;
}
/** Put exercises in a workout, each with as many rows as last time. One already there comes again as its own block. */
// The Training page takes what the picker adds to one of its planned workouts while it's open underneath.
let planned: ((workout: string, names: readonly string[]) => void) | undefined;
export const takePlanned = (f?: typeof planned) => { planned = f; };
export const addToPlan = (workout: string, names: readonly string[]) => planned?.(workout, names);
export function addExercises(workoutId: string, names: readonly string[]) {
  const w = workouts(state.events).find(x => x.id === workoutId); if (!w) return;
  changePlan(w.id, plan => {
    for (const name of names) {
      const ex = exerciseOrder(w, plan), key = nextBlock(ex, name);
      plan.ex = [...ex, key];
      if (!plan.rows[key]?.length) plan.rows[key] = newRows(previousFor(state.events, name, w.at));
    }
    return plan;
  });
}
