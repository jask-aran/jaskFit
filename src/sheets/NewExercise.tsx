import { For, Show, createSignal } from "solid-js";
import { Button } from "@/components/ui/controls";
import { haptic } from "@/components/ui/haptics";
import { putExercise, state } from "../store/store";
import { catalog } from "../store/derived";
import { workouts } from "../domain/workout";
import { uid } from "../domain/id";
import { EQUIPS, PARTS, equipLabel, sameName, type Equip, type Part } from "../domain/exercises";
import { MUSCLES, musclesOf, patternOf } from "../domain/catalog";
import { back, sheets } from "../ctx";
import { Full, Switch, reportSaveError, toast } from "../ui/kit";
import { addExercises } from "../workout/names";
import "../workout/workout.css";

const TRACKS = [["load", "Weight × reps"], ["bodyweight", "Bodyweight + kg"], ["assisted", "Assisted"]] as const;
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
  const [equip, setEquip] = createSignal<Equip>("barbell");
  const [tracks, setTracks] = createSignal<Tracks>(), [uni, setUni] = createSignal(false), [muscles, setMuscles] = createSignal<string[]>();
  const tracking = () => tracks() ?? (equip() === "body" ? "bodyweight" : "load");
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
      await putExercise({ id: uid(), name: full(), part: part(), equip: equip(), createdAt: Date.now(), ...(part() === "cardio" ? { cardio: true as const } : { tracks: tracking() }),
        ...(uni() ? { unilateral: true as const } : {}), ...(m.length ? { muscles: m } : {}) });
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
    <section class="pn-sec"><span class="lbl">Equipment</span><Chips label="Equipment" options={EQUIPS.map(v => ({ v, label: equipLabel(v) }))} on={v => equip() === v} pick={setEquip} /></section>
    <Show when={part() !== "cardio"}>
      <section class="pn-sec"><span class="lbl">Tracks</span><Chips label="Tracks" options={TRACKS.map(([v, label]) => ({ v, label }))} on={v => tracking() === v} pick={v => setTracks(v)} /></section>
      <section class="pn-sec"><div class="pn-row"><span>One side at a time</span><Switch label="One side at a time" checked={uni()} onChange={setUni} /></div></section>
    </Show>
    <Show when={listed().length}><section class="pn-sec"><span class="lbl">Main muscles</span><Chips label="Main muscles" options={listed().map(v => ({ v, label: v }))} on={v => worked().includes(v)}
      pick={v => setMuscles(worked().includes(v) ? worked().filter(x => x !== v) : [...worked(), v])} /></section></Show>
  </Full>;
}
