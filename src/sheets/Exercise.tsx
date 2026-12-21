import { Row } from "@/components/ui/row";
import { For, Show, createMemo, createSignal } from "solid-js";
import { Search, X, Plus } from "lucide-solid";
import { haptic } from "@/components/ui/haptics";
import { state, putExercise } from "../store/store";
import { catalog } from "../store/derived";
import { uid } from "../domain/id";
import type { Equip, Part } from "../domain/exercises";
import { workouts } from "../domain/workout";
import { LIBRARY, PARTS, EQUIPS, equipLabel, partLabel, sameName } from "../domain/exercises";
import { blockName, exerciseOrder, newRows, nextBlock, previousFor, fmtNum } from "../domain/training";
import { back, open } from "../ctx";
import { byDay, records, sessions } from "../domain/progress";
import { Bar, Section } from "../ui/food";
import { changePlan, planOf } from "../workout/plan";
import type { Movement } from "../domain/catalog";
import "../workout/workout.css";

// Add exercise (laid out like Add food): search, then what you've done lately, then every exercise by body part.
// Tap one to put it in the workout with as many empty sets as last time; a name that isn't listed can be added as typed.
// Without a workout it is Exercises: the same list, each with your best, and a tap opens its exercise page.
export default function Exercise(p: { workoutId?: string }) {
  const browse = () => !p.workoutId;
  const [q, setQ] = createSignal("");
  const w = () => workouts(state.events).find(x => x.id === p.workoutId);
  const inIt = (n: string) => { const x = w(); return !!x && exerciseOrder(x, planOf(x.id)).some(o => sameName(blockName(o), n)); };
  const has = (n: string) => q().trim().split(/\s+/).every(t => n.toLowerCase().includes(t.toLowerCase()));
  // Every name you've logged, newest first, so your own names (and ones you typed) come back.
  const recent = createMemo(() => {
    const out: string[] = [];
    for (const x of workouts(state.events).sort((a, b) => b.at - a.at)) for (const s of x.sets) if (!out.some(o => sameName(o, s.exercise))) out.push(s.exercise);
    return out;
  });
  // Your best estimated 1RM (or longest distance) for each exercise you've done, worked out once per log change.
  const bests = createMemo(() => {
    const m = new Map<string, string>();
    if (!browse()) return m;
    for (const n of recent()) { const r = records(byDay(sessions(state.events, n))); const v = r.e1rm ? `${fmtNum(Math.round(r.e1rm.value))} kg` : r.km ? `${fmtNum(r.km.value)} km` : ""; if (v) m.set(n.toLowerCase(), v); }
    return m;
  });
  const bestOf = (n: string) => bests().get(n.toLowerCase());
  const typed = () => q().trim().replace(/\s+/g, " ");
  const known = () => [...recent(), ...LIBRARY.map(e => e.name), ...state.exercises.map(e => e.name)].some(n => sameName(n, typed()));
  const mine = (n: string) => state.exercises.some(e => sameName(e.name, n));
  const sub = (n: string) => { const { movement, variant } = catalog().variant(n); const listed = variant.source === "official" || mine(n);
    return listed ? `${partLabel(movement.region)} · ${equipLabel(variant.equipment)}${mine(n) ? " · Yours" : ""}` : "Your own"; };
  // A name that isn't listed: say what it works and with what, so it lands in the right group and counts in the strength index.
  const [making, setMaking] = createSignal<{ name: string; part: Part; equip: Equip } | undefined>();
  const create = async () => {
    const m = making(); if (!m) return;
    const name = m.name.trim().replace(/\s+/g, " "); if (!name) return;
    await putExercise({ id: uid(), name, part: m.part, equip: m.equip, ...(m.part === "cardio" ? { cardio: true as const } : {}), createdAt: Date.now() });
    setMaking(undefined); setQ(""); add(name);
  };

  const add = (name: string) => {
    if (browse()) return open({ name: "exercisePage", exercise: name });
    const x = w(); if (!x) return back();
    haptic("confirm");
    const prev = previousFor(state.events, name, x.at);
    // Already in the workout: it comes again as its own block, below the rest.
    changePlan(x.id, plan => {
      const ex = exerciseOrder(x, plan), key = nextBlock(ex, name);
      plan.ex = [...ex, key];
      if (!(plan.rows[key]?.length)) plan.rows[key] = newRows(prev);
      return plan;
    });
    back();
  };
  // Rows are role=button divs, as in Add food: a drag that starts anywhere on one scrolls the list.
  const row = (n: string) => <Row class="frow jf-row" role="button" tabindex="0" aria-label={browse() ? n : `Add ${n}`} onClick={() => add(n)}
    onKeyDown={(e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); add(n); } }}
    label={n} detail={inIt(n) ? `${sub(n)} · In this workout` : sub(n)} meta={browse() ? bestOf(n) || undefined : undefined} />;

  const [openMove, setOpenMove] = createSignal<string | undefined>();
  const movementRow = (m: Movement) => {
    const vs = () => m.variants.filter(v => has(v.name));
    if (m.variants.length === 1) return row(m.variants[0].name);
    return <>
      <Row class="frow jf-row" role="button" tabindex="0" aria-expanded={openMove() === m.id || !!q()} onClick={() => setOpenMove(openMove() === m.id ? undefined : m.id)}
        onKeyDown={(e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpenMove(openMove() === m.id ? undefined : m.id); } }}
        label={m.name} detail={m.variants.map(v => v.label).join(" · ")} />
      <Show when={openMove() === m.id || q()}><div class="wo-variants"><For each={vs()}>{(v) => row(v.name)}</For></div></Show>
    </>;
  };
  const newForm = () => { const m = making()!; return <div class="wo-new" role="group" aria-label="New exercise">
    <label class="wo-new-name"><span>Name</span><input value={m.name} onInput={(e) => setMaking({ ...m, name: e.currentTarget.value })} aria-label="Exercise name" /></label>
    <span class="wo-new-h">Body part</span>
    <div class="wo-chips"><For each={PARTS}>{(x) => <button aria-pressed={making()?.part === x.v} onClick={() => setMaking({ ...making()!, part: x.v })}>{x.label}</button>}</For></div>
    <span class="wo-new-h">Equipment</span>
    <div class="wo-chips"><For each={EQUIPS}>{(x) => <button aria-pressed={making()?.equip === x} onClick={() => setMaking({ ...making()!, equip: x })}>{equipLabel(x)}</button>}</For></div>
    <p class="wo-new-note">It's saved on your phone and used straight away. It's also sent for review so it can join the list for everyone, with only its name, body part and equipment.</p>
    <div class="wo-new-act"><button onClick={() => setMaking(undefined)}>Cancel</button><button class="primary" disabled={!making()?.name.trim()} onClick={create}>Add exercise</button></div>
  </div>; };
  return <div class="full addfood2 wo" role="dialog" aria-label={browse() ? "Exercises" : "Add exercise"}>
    <Bar onBack={back} title={browse() ? "Exercises" : "Add exercise"} />
    <div class="af2-search"><label><Search size={18} />
      <input placeholder="Search" value={q()} onInput={(e) => setQ(e.currentTarget.value)} aria-label="Search exercises" />
      <Show when={q()}><button aria-label="Clear search" onClick={() => setQ("")}><X size={18} /></button></Show>
    </label></div>
    <div class="fscroll" style={{ "padding-bottom": "calc(var(--space-3xl) + var(--safe-b))" }}><div class="flist">
      <Show when={making()}>{newForm()}</Show>
      <Show when={!browse() && typed() && !known()}>
        <button class="fadd" onClick={() => setMaking({ name: typed(), part: "other", equip: "other" })}><span><Plus size={16} /></span>Add “{typed()}”</button>
      </Show>
      <Show when={!browse() && !making() && !q()}><button class="fadd" onClick={() => setMaking({ name: "", part: "other", equip: "other" })}><span><Plus size={16} /></span>New exercise</button></Show>
      <Show when={recent().filter(has).length}><Section>Recent</Section><For each={recent().filter(has).slice(0, q() ? 50 : 8)}>{row}</For></Show>
      <For each={PARTS}>{(part) => {
        // Each exercise is a movement; a movement with more than one variant (barbell, dumbbell, Smith…) opens to them.
        const moves = () => catalog().movements.filter(m => m.region === part.v && m.variants.some(v => has(v.name) && !recent().some(r => sameName(r, v.name))));
        return <Show when={moves().length}><Section>{part.label}</Section><For each={moves()}>{(m) => movementRow(m)}</For></Show>;
      }}</For>
    </div></div>
  </div>;
}
