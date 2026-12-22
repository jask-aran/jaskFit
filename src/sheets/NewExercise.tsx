import { For, Show, createSignal } from "solid-js";
import { Button } from "@/components/ui/controls";
import { haptic } from "@/components/ui/haptics";
import { putExercise, state } from "../store/store";
import { catalog } from "../store/derived";
import { workouts } from "../domain/workout";
import { uid } from "../domain/id";
import { PARTS, equipLabel, sameName, type Equip, type Part } from "../domain/exercises";
import { MUSCLES, musclesOf, patternOf } from "../domain/catalog";
import { back, sheets } from "../ctx";
import { Full, Switch, reportSaveError, toast } from "../ui/kit";
import { addExercises } from "../workout/names";
import "../workout/workout.css";

const TRACKS = [["load", "Weight × reps"], ["bodyweight", "Bodyweight + kg"], ["assisted", "Assisted"], ["reps", "Reps only"], ["time", "Time"], ["distance", "Distance + time"]] as const;
const GRIPS = ["Neutral", "Overhand", "Underhand", "Wide", "Close"] as const;
// The equipment to pick from. Smith, plate-loaded and band are kinds of the broader ones the log has always used.
const GEAR: { label: string; equip: Equip }[] = [{ label: "Barbell", equip: "barbell" }, { label: "Dumbbell", equip: "dumbbell" }, { label: "Cable", equip: "cable" }, { label: "Machine", equip: "machine" }, { label: "Plate-loaded", equip: "machine" }, { label: "Smith", equip: "machine" }, { label: "Bodyweight", equip: "body" }, { label: "Kettlebell", equip: "kettlebell" }, { label: "Band", equip: "other" }, { label: "Other", equip: "other" }];
type Tracks = typeof TRACKS[number][0];
const Chips = <T extends string>(p: { label: string; options: readonly { v: T; label: string }[]; on: (v: T) => boolean; pick: (v: T) => void }) =>
  <div class="wo-chips" role="group" aria-label={p.label}><For each={p.options}>{(o) => <button aria-pressed={p.on(o.v)} onClick={() => { haptic("select"); p.pick(o.v); }}>{o.label}</button>}</For></div>;

// New exercise: a name, whether it's a variant of something listed, what it works and with what. The rest has defaults.
export default function NewExercise(p: { workoutId?: string; exercise?: string; of?: string }) {
  const [name, setName] = createSignal(p.exercise ?? "");
  const find = (n?: string) => n ? catalog().movements.find(m => sameName(m.name, n)) : undefined;
  const [of, setOf] = createSignal(find(p.of)?.name);
  const parent = () => find(of());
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
  const w = () => workouts(state.events).find(x => x.id === p.workoutId);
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
  return <Full title="New exercise" sub={p.workoutId ? `To ${w()?.name ?? "workout"}` : undefined} onBack={back} close pane class="wo"
    foot={<Button variant="primary" size="lg" class="block" disabled={!clean() || taken() || busy()} onClick={save}>{taken() && clean() ? "Already listed" : p.workoutId ? `Add to ${w()?.name ?? "workout"}` : "Save exercise"}</Button>}>
    <section class="pn-sec"><span class="lbl">Name</span><input class="wo-field" value={name()} onInput={(e) => setName(e.currentTarget.value)} aria-label="Exercise name" /></section>
    <Show when={near().length}><section class="pn-sec"><span class="lbl">Variant of</span>
      <Chips label="Variant of" options={[...near().map(m => ({ v: m.name, label: m.name })), { v: "", label: "New movement" }]} on={v => (of() ?? "") === v} pick={v => { setOf(v || undefined); const m = find(v); if (m) setPart(m.region); }} /></section></Show>
    <section class="pn-sec"><div class="pn-h"><span class="lbl">Body part</span><span class="lbl">{patternOf(full(), part()) ?? ""}</span></div>
      <Chips label="Body part" options={PARTS} on={v => part() === v} pick={v => { setPart(v); setMuscles(undefined); }} /></section>
    <section class="pn-sec"><span class="lbl">Equipment</span><Chips label="Equipment" options={GEAR.map(g => ({ v: g.label, label: g.label }))} on={v => gear() === v} pick={setGear} /></section>
    <section class="pn-sec"><span class="lbl">Tracks</span><Chips label="Tracks" options={TRACKS.map(([v, label]) => ({ v, label }))} on={v => tracking() === v} pick={v => setTracks(v)} /></section>
    <Show when={!distance()}>
      <section class="pn-sec"><span class="lbl">Grip</span><Chips label="Grip" options={GRIPS.map(v => ({ v, label: v }))} on={v => grip() === v} pick={v => setGrip(grip() === v ? undefined : v)} /></section>
      <section class="pn-sec"><div class="pn-row"><span>One side at a time</span><Switch label="One side at a time" checked={uni()} onChange={setUni} /></div></section>
    </Show>
    <Show when={listed().length}><section class="pn-sec"><span class="lbl">Main muscles</span><Chips label="Main muscles" options={listed().map(v => ({ v, label: v }))} on={v => worked().includes(v)}
      pick={v => setMuscles(worked().includes(v) ? worked().filter(x => x !== v) : [...worked(), v])} /></section></Show>
  </Full>;
}
