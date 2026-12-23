import { exerciseModel } from "../app/models/exercise";
import { catalog } from "../app/log";
import { Thumb } from "../ui/Figure";
import { For, Show, createSignal } from "solid-js";
import { Check, ChevronDown, ChevronUp, Plus, Search, X } from "lucide-solid";
import { Button } from "@/components/ui/controls";
import { EQUIPS, PARTS, equipLabel } from "../domain/exercises";
import { back } from "../app/nav";
import { Full } from "../ui/kit";
import { twoPart } from "../app/names";
import type { Movement } from "../domain/catalog";
import "../workout/workout.css";

// Add exercise: search and an equipment filter, what you've done lately, then every movement by body part, opening to
// its variants. Pick as many as you like, then add them together, in the order you picked them.
// Without a workout it is Exercises: the same list, and a tap opens the movement.
export default function Exercise(p: { workoutId?: string; planned?: string }) {
  const { browse, to, q, setQ, equip, setEquip, fits, recent, recentShown, typed, known, last, picked, isPicked, pick, add, make, name } = exerciseModel(p);
  const [openMove, setOpenMove] = createSignal<string | undefined>();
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
