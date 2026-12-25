import * as core from "../core/training";
import { screen } from "../ui/screen";
import { Thumb } from "../ui/Figure";
import { For, Show } from "solid-js";
import { Check, ChevronDown, ChevronUp, Plus, Search, X } from "lucide-solid";
import { Button } from "@/components/ui/controls";
import { back } from "../app/nav";
import { Full } from "../ui/kit";
import { unfold } from "../ui/arrive";
import "../workout/workout.css";

// Add exercise: search and an equipment filter, what you've done lately, then every movement by body part, opening to
// its variants. Pick as many as you like, then add them together, in the order you picked them.
// Without a workout it is Exercises: the same list, and a tap opens the movement.
export default function Exercise(p: { workoutId?: string; planned?: string }) {
  const s = screen(core.exercise({ name: "exercise", ...p })), d = () => s.data, browse = () => d().browsing, to = () => d().into, picked = () => d().picked;
  type Row = ReturnType<typeof d>["recent"][number]; type Move = ReturnType<typeof d>["parts"][number]["movements"][number];
  const search = (text: string) => s.act("search", { text }), pick = (x: Row) => s.act("pick", { exercise: x.exercise }), make = (variantOf?: string) => s.act("create", { variantOf });
  const name = (x: Row) => browse() ? x.exercise : `${x.picked ? "Remove" : "Add"} ${x.exercise}`, pressed = (x: Row) => browse() ? undefined : x.picked;
  // One exercise on a line: the movement, then which variant.
  const single = (x: Row) => <button class="pn-row" aria-label={name(x)} aria-pressed={pressed(x)} onClick={() => pick(x)}>
    <span class="fig-row"><Thumb figure={x.figure} /><span class="pn-two"><b>{x.move}</b><span class="mono">{x.variant}</span></span></span>
    <Show when={browse()} fallback={x.picked ? <Check class="wo-on" /> : <Plus />}><span class="mono pn-meta">{x.last}</span></Show>
  </button>;
  const movementRow = (m: Move) => <Show when={!m.only} fallback={single(m.only!)}>
      <button class="pn-row" aria-expanded={!!m.variants} onClick={() => s.act("openMovement", { id: m.variants ? undefined : m.id })}>
        <span class="fig-row"><Thumb figure={m.figure} /><span class="pn-two"><b>{m.name}</b><span class="mono">{m.count} variants{m.pattern ? ` · ${m.pattern}` : ""}</span></span></span>{m.variants ? <ChevronUp /> : <ChevronDown />}</button>
      <Show when={m.variants}>{(vs) => <div class="wo-variants" ref={unfold}><For each={vs()}>{(v) => <button aria-label={name(v)} aria-pressed={pressed(v)} onClick={() => pick(v)}>
          <Show when={!browse()}><i class="wo-box" data-on={v.picked ? "" : undefined} /></Show>
          <span class="pn-two"><span>{v.variant}</span><span class="mono">{[v.gear, v.grip].filter(Boolean).join(" · ")}</span></span><span class="mono pn-meta">{v.last}</span></button>}</For>
        <button class="mono wo-more" onClick={() => make(m.name)}>+ New variant</button></div>}</Show>
    </Show>;

  return <Full title={browse() ? "Exercises" : "Add exercise"} sub={browse() ? `${d().done} done` : `To ${to()}`} onBack={back} pane class="wo"
    under={<div class="wo-find">
      <label><Search /><input placeholder="Search movements and variants" value={d().search} onInput={(e) => search(e.currentTarget.value)} aria-label="Search exercises" />
        <Show when={d().search}><button aria-label="Clear search" onClick={() => search("")}><X /></button></Show></label>
      <div class="wo-filters" data-bleed data-mobile-swipe-ignore role="group" aria-label="Equipment"><For each={[{ gear: "all" as const, name: "All" }, ...d().gears.filter(g => g.gear !== "other")]}>{(g) =>
        <button aria-pressed={d().gear === g.gear} onClick={() => s.act("gear", { is: g.gear })}>{g.name}</button>}</For></div>
    </div>}
    foot={<div class="wo-foot"><Button variant="secondary" size="lg" onClick={() => make()}>New</Button>
      <Show when={!browse()}><Button variant="primary" size="lg" disabled={!picked().length} onClick={() => s.act("add")}>{picked().length ? `Add ${picked().length} to ${to()}` : "Pick exercises"}</Button></Show></div>}>
    <Show when={d().canCreate}><section class="pn-sec"><button class="pn-row pn-quiet" onClick={() => make()}><span class="pn-lead"><Plus />Create “{d().canCreate}”</span></button></section></Show>
    <Show when={d().recent.length}><section class="pn-sec"><span class="lbl">Recent</span><For each={d().recent}>{single}</For></section></Show>
    <For each={d().parts}>{(part) => <section class="pn-sec"><span class="lbl">{part.name}</span><For each={part.movements}>{movementRow}</For></section>}</For>
  </Full>;
}
