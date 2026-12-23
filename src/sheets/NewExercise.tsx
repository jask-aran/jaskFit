import { newExerciseModel, GEAR, TRACKS } from "../app/models/newExercise";
import { haptic } from "../port";
import { For, Show } from "solid-js";
import { Button } from "@/components/ui/controls";
import { PARTS } from "../domain/exercises";
import { patternOf } from "../domain/catalog";
import { back } from "../app/nav";
import { Full, Switch } from "../ui/kit";
import "../workout/workout.css";
const GRIPS = ["Neutral", "Overhand", "Underhand", "Wide", "Close"] as const;
const Chips = <T extends string>(p: { label: string; options: readonly { v: T; label: string }[]; on: (v: T) => boolean; pick: (v: T) => void }) =>
  <div class="wo-chips" role="group" aria-label={p.label}><For each={p.options}>{(o) => <button aria-pressed={p.on(o.v)} onClick={() => { haptic("select"); p.pick(o.v); }}>{o.label}</button>}</For></div>;

// New exercise: a name, whether it's a variant of something listed, what it works and with what. The rest has defaults.
export default function NewExercise(p: { workoutId?: string; exercise?: string; of?: string }) {
  const { name, setName, find, of, setOf, near, setPart, part, gear, setGear, grip, setGrip, setTracks, uni, setUni, setMuscles, tracking, distance, clean, full, worked, listed, taken, busy, w, save } = newExerciseModel(p);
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
