import { For, Show, createMemo, createSignal } from "solid-js";
import { Search, X, Plus } from "lucide-solid";
import { haptic } from "@/components/ui/haptics";
import { state } from "../store/store";
import { workouts } from "../domain/workout";
import { LIBRARY, PARTS, equipLabel, partLabel, sameName, findExercise } from "../domain/exercises";
import { exerciseOrder, newRows, previousFor } from "../domain/training";
import { back } from "../ctx";
import { Bar, Section } from "../ui/food";
import { changePlan, planOf } from "../workout/plan";
import "../workout/workout.css";

// Add exercise (laid out like Add food): search, then what you've done lately, then every exercise by body part.
// Tap one to put it in the workout with as many empty sets as last time; a name that isn't listed can be added as typed.
export default function Exercise(p: { workoutId: string }) {
  const [q, setQ] = createSignal("");
  const w = () => workouts(state.events).find(x => x.id === p.workoutId);
  const inIt = (n: string) => { const x = w(); return !!x && exerciseOrder(x, planOf(x.id)).some(o => sameName(o, n)); };
  const has = (n: string) => q().trim().split(/\s+/).every(t => n.toLowerCase().includes(t.toLowerCase()));
  // Every name you've logged, newest first, so your own names (and ones you typed) come back.
  const recent = createMemo(() => {
    const out: string[] = [];
    for (const x of workouts(state.events).sort((a, b) => b.at - a.at)) for (const s of x.sets) if (!out.some(o => sameName(o, s.exercise))) out.push(s.exercise);
    return out;
  });
  const typed = () => q().trim().replace(/\s+/g, " ");
  const known = () => [...recent(), ...LIBRARY.map(e => e.name)].some(n => sameName(n, typed()));
  const sub = (n: string) => { const d = findExercise(n); return d ? `${partLabel(d.part)} · ${equipLabel(d.equip)}` : "Your own"; };

  const add = (name: string) => {
    const x = w(); if (!x) return back();
    haptic("confirm");
    const prev = previousFor(state.events, name, x.at);
    changePlan(x.id, plan => {
      if (!plan.ex.some(n => sameName(n, name))) plan.ex = [...exerciseOrder(x, plan), name];
      if (!(plan.rows[name]?.length) && !x.sets.some(s => sameName(s.exercise, name))) plan.rows[name] = newRows(prev);
      return plan;
    });
    back();
  };
  const row = (n: string) => <button class="frow jf-row" role="button" aria-label={`Add ${n}`} disabled={inIt(n)} onClick={() => add(n)}>
    <div class="frow-n"><div>{n}</div><small>{inIt(n) ? "In this workout" : sub(n)}</small></div>
  </button>;

  return <div class="full addfood2 wo" role="dialog" aria-label="Add exercise">
    <Bar onBack={back} title="Add exercise" />
    <div class="af2-search"><label><Search size={18} />
      <input placeholder="Search" value={q()} onInput={(e) => setQ(e.currentTarget.value)} aria-label="Search exercises" />
      <Show when={q()}><button aria-label="Clear search" onClick={() => setQ("")}><X size={18} /></button></Show>
    </label></div>
    <div class="fscroll" style={{ "padding-bottom": "calc(var(--space-3xl) + var(--safe-b))" }}><div class="flist">
      <Show when={typed() && !known()}>
        <button class="fadd" onClick={() => add(typed())}><span><Plus size={16} /></span>Add “{typed()}”</button>
      </Show>
      <Show when={recent().filter(has).length}><Section>Recent</Section><For each={recent().filter(has).slice(0, q() ? 50 : 8)}>{row}</For></Show>
      <For each={PARTS}>{(part) => {
        const list = () => LIBRARY.filter(e => e.part === part.v && has(e.name) && !recent().some(r => sameName(r, e.name))).map(e => e.name);
        return <Show when={list().length}><Section>{part.label}</Section><For each={list()}>{row}</For></Show>;
      }}</For>
    </div></div>
  </div>;
}
