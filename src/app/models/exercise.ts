import { createMemo, createSignal } from "solid-js";
import { LIBRARY, sameName, type Equip } from "../../domain/exercises";
import { workouts } from "../../domain/workout";
import { catalog, state } from "../log";
import { type Variant } from "../../domain/catalog";
import { byDay, records, sessions } from "../../domain/progress";
import { best, fmtNum, fmtPair, previousFor } from "../../domain/training";
import { back, open } from "../nav";
import { draftOf } from "../draftWorkout";
import { haptic } from "../../port";
import { addExercises, addToPlan } from "../names";

export function exerciseModel(p: { workoutId?: string; planned?: string }) {
  const browse = () => !p.workoutId && !p.planned, to = () => p.planned ?? (w()?.name || (draftOf(p.workoutId) ? "template" : "workout"));
  const [q, setQ] = createSignal(""), [equip, setEquip] = createSignal<Equip | "all">("all");
  const w = () => workouts(state.events).find(x => x.id === p.workoutId) ?? draftOf(p.workoutId);
  const has = (n: string) => q().trim().split(/\s+/).every(t => n.toLowerCase().includes(t.toLowerCase()));
  const fits = (v: Variant) => has(v.name) && (equip() === "all" || v.equipment === equip());
  const recent = createMemo(() => {
    const out: string[] = [];
    for (const x of workouts(state.events).sort((a, b) => b.at - a.at)) for (const s of x.sets) if (!out.some(o => sameName(o, s.exercise))) out.push(s.exercise);
    return out;
  });
  const recentShown = () => recent().filter(n => fits(catalog().variant(n).variant)).slice(0, q() ? 50 : browse() ? 8 : 4);
  const typed = () => q().trim().replace(/\s+/g, " ");
  const known = () => [...recent(), ...LIBRARY.map(e => e.name), ...state.exercises.map(e => e.name)].some(n => sameName(n, typed()));
  // Last time's best set, or in Exercises your best estimated one-rep max.
  const last = (n: string) => {
    if (browse()) { const r = records(byDay(sessions(state.events, n))); return r.e1rm ? `${fmtNum(Math.round(r.e1rm.value))} kg` : r.km ? `${fmtNum(r.km.value)} km` : ((m, held) => m ? `${m} ${held ? "s" : "reps"}` : "—")(Math.max(0, ...sessions(state.events, n).map(s => s.most ?? 0)), catalog().variant(n).variant.tracks === "time"); }
    const sets = previousFor(state.events, n, Date.now()), s = sets && (best(sets) ?? sets.at(-1)); return s ? fmtPair(s, catalog().variant(n).variant.tracks) : "—";
  };
  const [picked, setPicked] = createSignal<string[]>([]);
  const isPicked = (n: string) => picked().some(x => sameName(x, n));
  const pick = (n: string) => {
    if (browse()) return open({ name: "movement", exercise: n });
    haptic("select"); setPicked(isPicked(n) ? picked().filter(x => !sameName(x, n)) : [...picked(), n]);
  };
  const add = () => { if (!picked().length) return; haptic("confirm"); if (p.planned) addToPlan(p.planned, picked()); else if (p.workoutId) addExercises(p.workoutId, picked()); back(); };
  const make = (of?: string) => open({ name: "newExercise", workoutId: p.workoutId, exercise: known() ? undefined : typed() || undefined, of });
  return { browse, to, q, setQ, equip, setEquip, fits, recent, recentShown, typed, known, last, picked, isPicked, pick, add, make };
}
