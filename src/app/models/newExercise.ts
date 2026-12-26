import { draftOf } from "../draftWorkout";
import { createSignal } from "solid-js";
import { catalog, state } from "../log";
import { equipLabel, sameName, type Equip, type Part } from "../../domain/exercises";
import { MUSCLES, musclesOf } from "../../domain/catalog";
import { workouts } from "../../domain/workout";
import { putExercise } from "../../store/store";
import { uid } from "../../domain/id";
import { haptic, reportSaveError, toast } from "../../port";
import { addExercises } from "../names";
import { back, sheets } from "../nav";

export const TRACKS = [["load", "Weight × reps"], ["bodyweight", "Bodyweight + kg"], ["assisted", "Assisted"], ["reps", "Reps only"], ["time", "Time"], ["distance", "Distance + time"]] as const;
// The equipment to pick from. Smith, plate-loaded and band are kinds of the broader ones the log has always used.
export const GEAR: { label: string; equip: Equip }[] = [{ label: "Barbell", equip: "barbell" }, { label: "Dumbbell", equip: "dumbbell" }, { label: "Cable", equip: "cable" }, { label: "Machine", equip: "machine" }, { label: "Plate-loaded", equip: "machine" }, { label: "Smith", equip: "machine" }, { label: "Bodyweight", equip: "body" }, { label: "Kettlebell", equip: "kettlebell" }, { label: "Band", equip: "other" }, { label: "Other", equip: "other" }];
export const GRIPS = ["Neutral", "Overhand", "Underhand", "Wide", "Close"] as const;
export type Tracks = typeof TRACKS[number][0];

export function newExerciseModel(p: { workoutId?: string; exercise?: string; of?: string }) {
  const [name, setName] = createSignal(p.exercise ?? "");
  const find = (n?: string) => n ? catalog().movements.find(m => sameName(m.name, n)) : undefined;
  const [of, setOf] = createSignal(find(p.of)?.name);
  const parent = () => find(of());
  // A variant works what its movement does.
  const variantOf = (n?: string) => { const m = find(n); setOf(m?.name); if (m) setPart(m.region); };
  const works = (p: Part) => { setPart(p); setMuscles(undefined); };
  // Listed movements that share a word with the name.
  const near = () => { const words = name().toLowerCase().split(/[\s,]+/).filter(x => x.length > 2);
    const hits = words.length ? catalog().movements.filter(m => words.some(x => m.name.toLowerCase().includes(x))).slice(0, 3) : [];
    return [...(parent() && !hits.includes(parent()!) ? [parent()!] : []), ...hits]; };
  // Until you say, the body part of the listed movement most like it.
  const [chosen, setPart] = createSignal<Part | undefined>(parent()?.region), part = () => chosen() ?? near()[0]?.region ?? "chest";
  const [gear, setGear] = createSignal("Barbell"), equip = () => GEAR.find(g => g.label === gear())!.equip, [grip, setGrip] = createSignal<string>();
  const [tracks, setTracks] = createSignal<Tracks>(), [uni, setUni] = createSignal(false), [muscles, setMuscles] = createSignal<string[]>();
  const tracking = () => tracks() ?? (part() === "cardio" ? "distance" : equip() !== "body" ? "load" : part() === "core" ? "reps" : "bodyweight"), distance = () => tracking() === "distance";
  const clean = () => name().trim().replace(/\s+/g, " ");
  const full = () => parent() ? `${parent()!.name}, ${clean()}` : clean();
  const worked = () => muscles() ?? musclesOf(parent() ?? { name: clean(), region: part() });
  const listed = () => MUSCLES[part()] ?? [];
  const taken = () => [...catalog().movements.flatMap(m => m.variants.map(v => v.name))].some(n => sameName(n, full()));
  const [busy, setBusy] = createSignal(false);
  const w = () => workouts(state.events).find(x => x.id === p.workoutId) ?? draftOf(p.workoutId);
  const save = async () => {
    if (!clean() || taken() || busy()) return;
    setBusy(true);
    try {
      const m = worked().filter(x => listed().includes(x));
      await putExercise({ id: uid(), name: full(), part: part(), equip: equip(), createdAt: Date.now(), tracks: tracking(), ...(distance() ? { cardio: true as const } : {}),
        ...(gear() !== equipLabel(equip()) ? { gear: gear() } : {}), ...(grip() && !distance() ? { grip: grip() } : {}),
        ...(uni() && !distance() ? { unilateral: true as const } : {}), ...(m.length ? { muscles: m } : {}) });
      haptic("confirm");
      if (p.workoutId) addExercises(p.workoutId, [full()]);
      toast(`${full()} added`);
      // Back past the picker too, to the workout it went into.
      const under = sheets().at(-2)?.name; back(); if (p.workoutId && under === "exercise") back();
    } catch (e) { reportSaveError(e); } finally { setBusy(false); }
  };
  return { name, setName, of, variantOf, near, works, part, gear, setGear, grip, setGrip, setTracks, uni, setUni, setMuscles, tracking, distance, clean, full, worked, listed, taken, busy, w, save };
}
