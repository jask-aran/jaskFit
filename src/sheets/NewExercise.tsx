import * as core from "../core/training";
import { screen } from "../ui/screen";
import { haptic } from "../port";
import { For, Show } from "solid-js";
import { Button } from "@/components/ui/controls";
import { back } from "../app/nav";
import { Full, Switch } from "../ui/kit";
import "../workout/workout.css";
const same = <T extends string>(l: readonly T[]) => l.map(v => ({ v, label: v }));
const Chips = <T extends string>(p: { label: string; options: readonly { v: T; label: string }[]; on: (v: T) => boolean; pick: (v: T) => void }) =>
  <div class="wo-chips" role="group" aria-label={p.label}><For each={p.options}>{(o) => <button aria-pressed={p.on(o.v)} onClick={() => { haptic("select"); p.pick(o.v); }}>{o.label}</button>}</For></div>;

// New exercise: a name, whether it's a variant of something listed, what it works and with what. The rest has defaults.
export default function NewExercise(p: { workoutId?: string; exercise?: string; of?: string }) {
  const s = screen(core.newExercise({ name: "newExercise", ...p })), d = () => s.data;
  return <Full title="New exercise" sub={d().into ? `To ${d().into}` : undefined} onBack={back} close pane class="wo"
    foot={<Button variant="primary" size="lg" class="block" disabled={!d().canSave} onClick={() => s.act("save")}>{d().taken ? "Already listed" : d().into ? `Add to ${d().into}` : "Save exercise"}</Button>}>
    <section class="pn-sec"><span class="lbl">Name</span><input class="wo-field" value={d().name} onInput={(e) => s.act("name", { text: e.currentTarget.value })} aria-label="Exercise name" /></section>
    <Show when={d().near.length}><section class="pn-sec"><span class="lbl">Variant of</span>
      <Chips label="Variant of" options={[...same(d().near), { v: "", label: "New movement" }]} on={v => (d().variantOf ?? "") === v} pick={v => s.act("variantOf", { movement: v || null })} /></section></Show>
    <section class="pn-sec"><div class="pn-h"><span class="lbl">Body part</span><span class="lbl">{d().pattern ?? ""}</span></div>
      <Chips label="Body part" options={d().parts.map(x => ({ v: x.part, label: x.name }))} on={v => d().part === v} pick={is => s.act("part", { is })} /></section>
    <section class="pn-sec"><span class="lbl">Equipment</span><Chips label="Equipment" options={same(d().gears)} on={v => d().gear === v} pick={is => s.act("gear", { is })} /></section>
    <section class="pn-sec"><span class="lbl">Tracks</span><Chips label="Tracks" options={d().tracksAre.map(x => ({ v: x.tracks, label: x.name }))} on={v => d().tracks === v} pick={is => s.act("tracks", { is })} /></section>
    <Show when={d().tracks !== "distance"}>
      <section class="pn-sec"><span class="lbl">Grip</span><Chips label="Grip" options={same(d().grips)} on={v => d().grip === v} pick={v => s.act("grip", { is: d().grip === v ? null : v })} /></section>
      <section class="pn-sec"><div class="pn-row"><span>One side at a time</span><Switch label="One side at a time" checked={d().oneSide} onChange={(on) => s.act("oneSide", { on })} /></div></section>
    </Show>
    <Show when={d().musclesListed.length}><section class="pn-sec"><span class="lbl">Main muscles</span><Chips label="Main muscles" options={same(d().musclesListed)} on={v => d().muscles.includes(v)}
      pick={v => s.act("muscles", { are: d().muscles.includes(v) ? d().muscles.filter(x => x !== v) : [...d().muscles, v] })} /></section></Show>
  </Full>;
}
