import { Thumb } from "../ui/Figure";
import { For, Show, createMemo, createSignal } from "solid-js";
import { Check, ChevronDown, ChevronUp, Plus, Search, X } from "lucide-solid";
import { Button } from "@/components/ui/controls";
import { haptic } from "@/components/ui/haptics";
import { state } from "../store/store";
import { catalog } from "../store/derived";
import { workouts } from "../domain/workout";
import { EQUIPS, LIBRARY, PARTS, equipLabel, sameName, type Equip } from "../domain/exercises";
import { best, fmtNum, fmtPair, previousFor } from "../domain/training";
import { back, open } from "../ctx";
import { byDay, records, sessions } from "../domain/progress";
import { Full } from "../ui/kit";
import { addExercises, addToPlan, twoPart } from "../workout/names";
import type { Movement, Variant } from "../domain/catalog";
import "../workout/workout.css";

// Add exercise: search and an equipment filter, what you've done lately, then every movement by body part, opening to
// its variants. Pick as many as you like, then add them together, in the order you picked them.
// Without a workout it is Exercises: the same list, and a tap opens the movement.
export default function Exercise(p: { workoutId?: string; planned?: string }) {
  const browse = () => !p.workoutId && !p.planned, to = () => p.planned ?? w()?.name ?? "workout";
  const [q, setQ] = createSignal(""), [equip, setEquip] = createSignal<Equip | "all">("all");
  const w = () => workouts(state.events).find(x => x.id === p.workoutId);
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

  const [openMove, setOpenMove] = createSignal<string | undefined>();
  const name = (n: string) => browse() ? n : `${isPicked(n) ? "Remove" : "Add"} ${n}`;
  // One exercise on a line: the movement, then which variant.
  const single = (n: string) => <button class="pn-row" aria-label={name(n)} aria-pressed={browse() ? undefined : isPicked(n)} onClick={() => pick(n)}>
    <span class="fig-row"><Thumb name={n} /><span class="pn-two"><b>{twoPart(n).move}</b><span class="mono">{twoPart(n).variant}</span></span></span>
    <Show when={browse()} fallback={isPicked(n) ? <Check class="wo-on" /> : <Plus />}><span class="mono pn-meta">{last(n)}</span></Show>
  </button>;
  const movementRow = (m: Movement) => {
    const vs = () => m.variants.filter(fits), isOpen = () => openMove() === m.id || !!q();
    return <Show when={vs().length > 1} fallback={<Show when={vs()[0]}>{(v) => single(v().name)}</Show>}>
      <button class="pn-row" aria-expanded={isOpen()} onClick={() => setOpenMove(openMove() === m.id ? undefined : m.id)}>
        <span class="fig-row"><Thumb movement={m} /><span class="pn-two"><b>{m.name}</b><span class="mono">{vs().length} variants{m.pattern ? ` · ${m.pattern}` : ""}</span></span></span>{isOpen() ? <ChevronUp /> : <ChevronDown />}</button>
      <Show when={isOpen()}><div class="wo-variants"><For each={vs()}>{(v) => <button aria-label={name(v.name)} aria-pressed={browse() ? undefined : isPicked(v.name)} onClick={() => pick(v.name)}>
          <Show when={!browse()}><i class="wo-box" data-on={isPicked(v.name) ? "" : undefined} /></Show>
          <span class="pn-two"><span>{twoPart(v.name).variant}</span><span class="mono">{[v.gear ?? equipLabel(v.equipment), v.grip].filter(Boolean).join(" · ")}</span></span><span class="mono pn-meta">{last(v.name)}</span></button>}</For>
        <button class="mono wo-more" onClick={() => make(m.name)}>+ New variant</button></div></Show>
    </Show>;
  };

  return <Full title={browse() ? "Exercises" : "Add exercise"} sub={browse() ? `${recent().length} done` : `To ${to()}`} onBack={back} pane class="wo"
    under={<div class="wo-find">
      <label><Search /><input placeholder="Search movements and variants" value={q()} onInput={(e) => setQ(e.currentTarget.value)} aria-label="Search exercises" />
        <Show when={q()}><button aria-label="Clear search" onClick={() => setQ("")}><X /></button></Show></label>
      <div class="wo-filters" data-bleed data-mobile-swipe-ignore role="group" aria-label="Equipment"><For each={["all", ...EQUIPS.filter(e => e !== "other")] as const}>{(e) =>
        <button aria-pressed={equip() === e} onClick={() => setEquip(e)}>{e === "all" ? "All" : equipLabel(e)}</button>}</For></div>
    </div>}
    foot={<div class="wo-foot"><Button variant="secondary" size="lg" onClick={() => make()}>New</Button>
      <Show when={!browse()}><Button variant="primary" size="lg" disabled={!picked().length} onClick={add}>{picked().length ? `Add ${picked().length} to ${to()}` : "Pick exercises"}</Button></Show></div>}>
    <Show when={typed() && !known()}><section class="pn-sec"><button class="pn-row pn-quiet" onClick={() => make()}><span class="pn-lead"><Plus />Create “{typed()}”</span></button></section></Show>
    <Show when={recentShown().length}><section class="pn-sec"><span class="lbl">Recent</span><For each={recentShown()}>{single}</For></section></Show>
    <For each={PARTS}>{(part) => {
      const moves = () => catalog().movements.filter(m => m.region === part.v && m.variants.some(fits));
      return <Show when={moves().length}><section class="pn-sec"><span class="lbl">{part.label}</span><For each={moves()}>{movementRow}</For></section></Show>;
    }}</For>
  </Full>;
}
