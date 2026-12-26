import * as training from "../core/training";
import { screen } from "../ui/screen";
import { haptic } from "../port";
import { keysFor, numberField, type Counted } from "../ui/NumberKeys";
import { Thumb } from "../ui/Figure";
import { Drain } from "../ui/Drain";
import { MiniPlates } from "../ui/PlateKeys";
import type { Load } from "../domain/plates";
import { createEffect, createMemo, For, Index, Show, createSignal, on, onCleanup, type JSX } from "solid-js";
import { duration, easing, reducedMotion } from "@/components/ui/motion";
import { arrivals, stepped, swell } from "../ui/arrive";
import { LocateFixed, Check, GripVertical, Pause, Play, Plus, MoreHorizontal, Timer } from "lucide-solid";
import { REST_CHOICES, fmtClock, fmtDur, fmtNum } from "../domain/training";
import { close, open } from "../app/nav";
import { Full } from "../ui/kit";
import { Chip, DropMenu, MoreButton, type MenuItem } from "../ui/food";
import { PillButton } from "@/components/ui/pill";
import { Dialog } from "@/components/ui/dialog";
import { CardForm } from "@/components/ui/card";
import { Actions } from "@/components/ui/actions";
import { Button } from "@/components/ui/controls";
import { HOLD, SWIPE, lockDirection, release, slotFor } from "../ui/gesture";
import { PR_LABEL } from "./ExercisePage";
import "../workout/workout.css";

const ON_DEMAND = [60, 90, 120, 180];

// Swipe a set left to remove it, as Strong does. The row captures the pointer once the drag is clearly sideways
// (ui/gesture.ts decides), so a drag that starts on a number field isn't lost. A short swipe snaps open to show
// Delete; a long one or a quick flick removes it straight away, with Undo.
let closeOpenRow: (() => void) | undefined;
function swipeRow(remove: () => void) {
  let el: HTMLElement | undefined, id = -1, x0 = 0, y0 = 0, base = 0, dx = 0, lastX = 0, lastT = 0, v = 0, lock: ReturnType<typeof lockDirection>;
  const put = (x: number, animate: boolean) => {
    if (!el) return;
    el.toggleAttribute("data-swiping", x < 0); el.toggleAttribute("data-settling", animate); el.style.setProperty("--dx", `${x}px`);
  };
  const settle = (target: HTMLElement, x: number) => {
    target.toggleAttribute("data-swiping", x < 0); target.setAttribute("data-settling", ""); target.style.setProperty("--dx", `${x}px`);
    setTimeout(() => target.removeAttribute("data-settling"), 200);
  };
  // A sideways drag shouldn't also press the tick or open a field when the finger lifts.
  const swallowClick = () => {
    const stop = (e: Event) => { e.stopPropagation(); e.preventDefault(); };
    window.addEventListener("click", stop, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 300);
  };
  const end = () => { el = undefined; id = -1; lock = undefined; dx = 0; v = 0; };
  return {
    onPointerDown: (e: PointerEvent) => {
      if (e.pointerType === "mouse") return;
      const target = e.currentTarget as HTMLElement;
      if (closeOpenRow && !target.hasAttribute("data-open")) closeOpenRow();
      el = target; id = e.pointerId; x0 = lastX = e.clientX; y0 = e.clientY; lastT = e.timeStamp;
      base = target.hasAttribute("data-open") ? -SWIPE.openPx : 0;
    },
    onPointerMove: (e: PointerEvent) => {
      if (!el || e.pointerId !== id) return;
      const mx = e.clientX - x0, my = e.clientY - y0;
      if (lock === undefined) {
        lock = lockDirection(mx, my);
        if (lock === "scroll") { end(); return; }
        if (lock === undefined) return;
        el.setPointerCapture(id);
        (document.activeElement as HTMLElement | null)?.blur?.();
      }
      dx = Math.min(0, base + mx);
      const dt = Math.max(1, e.timeStamp - lastT);
      v = 0.7 * ((e.clientX - lastX) / dt) + 0.3 * v; lastX = e.clientX; lastT = e.timeStamp;
      put(dx, false);
    },
    onPointerUp: (e: PointerEvent) => {
      const target = el; if (!target || e.pointerId !== id) return;
      // A tap on a row that's open just closes it.
      if (lock === undefined && base < 0) { swallowClick(); target.removeAttribute("data-open"); settle(target, 0); closeOpenRow = undefined; end(); return; }
      if (lock !== "sideways") { end(); return; }
      swallowClick();
      const where = release(dx, v, target.offsetWidth);
      if (where === "delete") {
        haptic("dismiss"); target.removeAttribute("data-open"); settle(target, -target.offsetWidth);
        if (closeOpenRow) closeOpenRow = undefined;
        setTimeout(() => { remove(); target.style.setProperty("--dx", "0px"); target.removeAttribute("data-swiping"); }, 180);
      } else if (where === "open") {
        haptic("select"); target.setAttribute("data-open", ""); settle(target, -SWIPE.openPx);
        closeOpenRow = () => { target.removeAttribute("data-open"); settle(target, 0); closeOpenRow = undefined; };
      } else {
        target.removeAttribute("data-open"); settle(target, 0);
        if (closeOpenRow) closeOpenRow = undefined;
      }
      end();
    },
    onPointerCancel: () => { if (el) { el.removeAttribute("data-open"); settle(el, 0); } end(); },
  };
}
const restLabel = (s: number) => s ? fmtClock(s * 1000) : "Off";

type Laid = ReturnType<ReturnType<typeof training.template>["show"]>;
type Resting = NonNullable<ReturnType<ReturnType<typeof training.workout>["show"]>>["rest"];
// The exercises of a workout, or of a template, as cards: each with its sets as rows. onTick: with nothing to tick there
// are no ticks. edits: whether anything can be changed. recent: what to offer while there's nothing in it.
/** Puts the keys up for a set: at its first empty figure, or its reps when the rest is filled in. */
export function typeSet(id: string) {
  const all = [...document.querySelectorAll<HTMLInputElement>(`.wo-row[data-set="${CSS.escape(id)}"] input`)], to = all.find(x => !x.value && !x.placeholder && x.dataset.optional === undefined) ?? all.at(-1);
  const row = to?.closest(".wo-row"), pane = to?.closest(".full-pane"); if (!to || !row || !pane) return;
  const at = row.getBoundingClientRect(), seen = pane.getBoundingClientRect(); if (at.top < seen.top || at.bottom > seen.bottom) row.scrollIntoView({ block: "center" });
  to.focus({ preventScroll: true });
}

export function Blocks(p: { s: { act: ReturnType<typeof screen<Laid, ReturnType<typeof training.template>["acts"]>>["act"] }; of: Laid["blocks"]; recent: Laid["recent"]; edits: boolean; onTick?: (at: { block: string; set: string }) => void; next?: { block: string; id: string } | null; rest?: Resting; restLeft?: number; children?: JSX.Element }) {
  const s = p.s, blocks = () => p.of;
  // A set or an exercise added slides into its list; a set removed closes up before it goes.
  const newBlock = arrivals(undefined, true);
  const closeUp = (el: HTMLElement | null, then: () => void) => {
    if (!el || reducedMotion()) return then();
    const go = el.animate([{ height: `${el.offsetHeight}px`, minHeight: 0, opacity: 1 }, { height: 0, minHeight: 0, opacity: 0 }], { duration: duration("--duration-quick"), easing: easing("--ease-leave"), fill: "forwards" });
    void go.finished.then(() => { then(); go.cancel(); });
  };
  // Ticked from the keys, a set hands them to the next one of its exercise. With the exercise done they go, and its split shows.
  const [handing, setHanding] = createSignal<{ block: string; set: string }>();
  createEffect(() => { const h = handing(), b = h && blocks().find(x => x.id === h.block); if (!h || !b?.sets.find(x => x.id === h.set)?.done) return;
    setHanding(undefined); const to = p.next; queueMicrotask(() => { if (to?.block === h.block) typeSet(to.id); else (document.activeElement as HTMLElement | null)?.blur(); }); });
  // Hold an exercise's grip to lift it: every exercise folds to one line and the held one follows the finger.
  const [lift, setLift] = createSignal<{ name: string; from: number; slot: number; dy: number } | undefined>();
  let listEl: HTMLDivElement | undefined;
  const grip = (name: string) => {
    let timer: ReturnType<typeof setTimeout> | undefined, x0 = 0, y0 = 0, id = -1, el: HTMLElement | undefined, centre = 0, others: number[] = [];
    const measure = () => {
      const items = [...(listEl?.querySelectorAll<HTMLElement>(".wo-ex") ?? [])], from = blocks().findIndex(b => b.id === name);
      const rects = items.map(i => i.getBoundingClientRect());
      centre = rects[from] ? rects[from].top + rects[from].height / 2 : 0;
      others = rects.filter((_, i) => i !== from).map(r => r.top + r.height / 2);
    };
    const cancel = () => { clearTimeout(timer); timer = undefined; };
    return {
      onPointerDown: (e: PointerEvent) => {
        el = e.currentTarget as HTMLElement; id = e.pointerId; x0 = e.clientX; y0 = e.clientY;
        el.setPointerCapture(id);
        timer = setTimeout(() => {
          timer = undefined;
          const from = blocks().findIndex(b => b.id === name); if (from < 0) return;
          haptic("hold"); setLift({ name, from, slot: from, dy: 0 });
          requestAnimationFrame(() => { measure(); setLift(l => l && { ...l, dy: y0 - centre }); });
        }, HOLD.ms);
      },
      onPointerMove: (e: PointerEvent) => {
        if (e.pointerId !== id) return;
        if (timer && Math.hypot(e.clientX - x0, e.clientY - y0) > HOLD.slopPx) cancel();
        const l = lift(); if (!l || l.name !== name || !centre) return;
        const slot = slotFor(e.clientY, others);
        if (slot !== l.slot) haptic("select");
        setLift({ ...l, slot, dy: e.clientY - centre });
      },
      onPointerUp: () => {
        cancel();
        const l = lift();
        if (l && l.name === name) { if (l.slot !== l.from) { haptic("confirm"); s.act("moveExercise", { block: name, to: l.slot }); } setLift(undefined); }
        id = -1; el = undefined;
      },
      onPointerCancel: () => { cancel(); setLift(undefined); id = -1; },
    };
  };

  // Hold a set's number to lift it, then drag it within its exercise; numbers and warm-up labels renumber as it moves.
  const [setDrag, setSetDrag] = createSignal<{ name: string; id: string; from: number; slot: number; dy: number } | undefined>();
  const setGrip = (name: string, id: string) => {
    let timer: ReturnType<typeof setTimeout> | undefined, x0 = 0, y0 = 0, pid = -1, centre = 0, others: number[] = [], lifted = false;
    const cancel = () => { clearTimeout(timer); timer = undefined; };
    return {
      onPointerDown: (e: PointerEvent) => {
        const el = e.currentTarget as HTMLElement, rowEl = el.closest(".wo-row") as HTMLElement | null, list = el.closest(".wo-sets");
        pid = e.pointerId; x0 = e.clientX; y0 = e.clientY; lifted = false;
        timer = setTimeout(() => {
          timer = undefined;
          const rows = [...(list?.querySelectorAll<HTMLElement>(".wo-row") ?? [])], from = rows.indexOf(rowEl!); if (from < 0) return;
          const rects = rows.map(r => r.getBoundingClientRect());
          centre = rects[from].top + rects[from].height / 2; others = rects.filter((_, i) => i !== from).map(r => r.top + r.height / 2);
          el.setPointerCapture(pid); lifted = true; haptic("hold");
          setSetDrag({ name, id, from, slot: from, dy: y0 - centre });
        }, HOLD.ms);
      },
      onPointerMove: (e: PointerEvent) => {
        if (e.pointerId !== pid) return;
        if (timer && Math.hypot(e.clientX - x0, e.clientY - y0) > HOLD.slopPx) cancel();
        const l = setDrag(); if (!l || l.id !== id) return;
        const slot = slotFor(e.clientY, others); if (slot !== l.slot) haptic("select");
        setSetDrag({ ...l, slot, dy: e.clientY - centre });
      },
      onPointerUp: () => {
        cancel(); const l = setDrag();
        if (l && l.id === id) {
          const stop = (ev: Event) => { ev.stopPropagation(); ev.preventDefault(); };
          window.addEventListener("click", stop, { capture: true, once: true }); setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 300);
          if (l.slot !== l.from) { haptic("confirm"); s.act("moveSet", { block: name, from: l.from, to: l.slot }); }
          setSetDrag(undefined);
        }
        pid = -1; void lifted;
      },
      onPointerCancel: () => { cancel(); setSetDrag(undefined); pid = -1; },
    };
  };

  return <div class="wo-list" ref={listEl} data-lifting={lift() ? "" : undefined}>
    <For each={blocks()}>{(b, index) => {
      const name = b.id, plain = () => b.tracks === "time" || b.tracks === "reps";
      const held = () => lift()?.name === name;
      // Each card's own, so a new card arrives whole rather than its rows arriving again inside it.
      const newRow = arrivals();
      // The rest this exercise set off, while it runs.
      const running = () => { const q = p.rest; return (p.restLeft ?? 0) > 0 && q?.block === name ? q : undefined; };
      const ran = createMemo<ReturnType<typeof running>>((was) => running() ?? was);
      // While another exercise is lifted, this one shifts to show where the held one will land.
      const shift = () => { const l = lift(); if (!l || held()) return 0; const i = index();
        return l.from < i && l.slot >= i ? -1 : l.from > i && l.slot <= i ? 1 : 0; };
      const exMenu = (): MenuItem[] => [
        ...(index() ? [{ label: "Move up", run: () => s.act("moveExercise", { block: name, to: index() - 1 }) }] : []),
        ...(index() < blocks().length - 1 ? [{ label: "Move down", run: () => s.act("moveExercise", { block: name, to: index() + 1 }) }] : []),
        { label: "Remove exercise", danger: true, run: () => s.act("removeExercise", { block: name }) },
      ];
      return <div class="wo-ex" ref={newBlock} data-held={held() ? "" : undefined} data-shift={shift() || undefined}
        style={held() ? { transform: `translateY(${lift()!.dy}px)` } : undefined}>
        <div class="wo-exh">
          <Show when={p.edits}><span class="wo-grip" aria-hidden="true" {...grip(name)}><GripVertical /></span></Show>
          <button class="wo-name" onClick={() => open({ name: "movement", exercise: b.exercise })}><b>{b.move}</b><span>{b.variant}<For each={b.records}>{(k) => <em> · {PR_LABEL[k]} PR</em>}</For></span></button>
          <span class="wo-count mono">{b.sets.filter(r => r.done).length} / {b.sets.length}</span>
          {/* Done, its rest gives way to its split: how long it took, over the clock when it ended. */}
          <Show when={b.split}>{(t) => <span class="wo-split mono" role="img" aria-label={`${b.exercise} took ${fmtClock(t().ms)}, done at ${fmtClock(t().at)}`}><b>{fmtClock(t().ms)}</b><span>at {fmtClock(t().at)}</span></span>}</Show>
          <Show when={p.edits && !b.split}><DropMenu label={`${name} rest`} items={() => REST_CHOICES.map(secs => ({ label: restLabel(secs), on: b.restSecs === secs, run: () => s.act("restAfter", { block: name, secs }) }))}
            trigger={(o, isOpen) => <button class="wo-restchip mono" data-on={b.restSecs || running() ? "" : undefined} data-running={running() ? "" : undefined} aria-label={`Rest for ${b.exercise}: ${restLabel(b.restSecs)}`} aria-expanded={isOpen} onClick={o}>
              <Show when={ran()}>{(q) => <Drain until={q().until} total={q().total} />}</Show>
              <Timer />Rest {running() ? fmtClock((p.restLeft ?? 0)) : b.restSecs ? restLabel(b.restSecs) : "off"}</button>} /></Show>
          <Show when={p.edits}><DropMenu label={`${name} actions`} items={exMenu} trigger={(o, isOpen) => <button class="pn-ib" data-small aria-label={`${name} actions`} aria-expanded={isOpen} onClick={o}><MoreHorizontal /></button>} /></Show>
        </div>
        <div class="wo-sets" inert={!p.edits} data-bar={b.bar != null ? "" : undefined} role="table" aria-label={`${name} sets`}>
          <div class="wo-hd" role="row"><span>Set</span><span>Previous</span><span>{b.cardio ? "min" : plain() ? "" : b.tracks === "assisted" ? "Assist kg" : b.tracks === "bodyweight" ? "+kg" : "kg"}</span><Show when={b.bar != null}><span /></Show><span>{b.cardio ? "km" : b.tracks === "time" ? "Sec" : "Reps"}</span><span /></div>
          <Index each={b.sets}>{(row, i) => {
            let line: HTMLDivElement | undefined, mark: HTMLButtonElement | undefined;
            // The plates being put on this set, before they're left as they are.
            const [putOn, setOn] = createSignal<Load>();
            let box: HTMLButtonElement | undefined; const tick = () => { if (!row().done) swell(box, 1.3); p.onTick?.(at()); };
            const at = () => ({ block: name, set: row().id }), remove = () => closeUp(line ?? null, () => s.act("removeSet", at()));
            createEffect(on(() => [row().id, row().warm, row().kind] as const, ([id, warm, kind], was) => { if (was && was[0] === id && (was[1] !== warm || was[2] !== kind)) swell(mark, 1.5); }, { defer: true }));
            const num = (field: "kg" | "reps" | "min" | "km", aria: string) => {
              const put = (v: string) => { const n = Number(v); s.act("set", { ...at(), [field]: v === "" || !Number.isFinite(n) ? null : n }); };
              // A ticked set is in the log: it changes when you leave the field, not with every digit, and goes back if it isn't valid.
              let typed = false;
              return <input class="wo-in mono" {...numberField()} data-optional={field === "km" || field === "kg" && b.tracks === "bodyweight" ? "" : undefined} data-load={field === "kg" ? b.bar ?? undefined : undefined}
                ref={(el) => { keysFor(el, { yours: () => b.loads, finish: () => !p.onTick || row().done ? undefined : { label: `Complete set ${row().label}`, can: row().ready, run: () => { setHanding(at()); tick(); } } });
                  el.addEventListener("counted", (e) => { const { kg, plates, kept } = (e as CustomEvent<Counted>).detail; setOn({ kg, plates }); if (kept) s.act("load", { block: name, plates }); }); el.addEventListener("barchange", (e) => s.act("bar", { block: name, kg: (e as CustomEvent<number>).detail })); }} aria-label={`Set ${row().label} ${aria}`}
                placeholder={row().before?.[field] != null ? fmtNum(row().before![field]!) : ""} value={row()[field] ?? ""}
                onInput={(e) => { if (row().done) typed = true; else put(e.currentTarget.value); }}
                onBlur={(e) => { if (!typed) return; typed = false; put(e.currentTarget.value); e.currentTarget.value = String(row()[field] ?? ""); }} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />; };
            const held = () => setDrag()?.id === row().id;
            const shiftSet = () => { const l = setDrag(); if (!l || l.name !== name || held()) return 0; return l.from < i && l.slot >= i ? -1 : l.from > i && l.slot <= i ? 1 : 0; };
            return <div class="wo-row" role="row" ref={(el) => { line = el; newRow(el); }} data-set={row().id} data-next={p.next?.id === row().id ? "" : undefined} data-done={row().done ? "" : undefined} data-held={held() ? "" : undefined} data-shift={shiftSet() || undefined}
              style={held() ? { transform: `translateY(${setDrag()!.dy}px)` } : undefined} {...swipeRow(remove)}>
              <button class="wo-del" data-bleed tabIndex={-1} aria-label={`Delete set ${row().label}`} onClick={() => { haptic("dismiss"); closeOpenRow = undefined; remove(); }}>Delete</button><span class="wo-band" data-bleed aria-hidden="true" />
              <DropMenu label={`Set ${row().label}`} align="left" items={() => { const mark = (letter: string, type: string) => <b class="wo-mark" data-type={type}>{letter}</b>;
                const kind = (k: "drop" | "failure") => ({ icon: mark(k === "drop" ? "D" : "F", k), on: row().kind === k, run: () => s.act("set", { ...at(), kind: row().kind === k ? null : k, warm: null }) }); return [
                ...(b.cardio ? [] : [{ label: "Warm-up set", icon: mark("W", "warm"), on: row().warm, run: () => s.act("set", { ...at(), warm: !row().warm, kind: null }) }, ...(p.onTick ? [{ label: "Drop set", ...kind("drop") }, { label: "Failure set", ...kind("failure") }] : [])]),
                { label: "Remove set", danger: true, run: remove },
              ]; }} trigger={(o) => <button class="wo-n" ref={mark} {...setGrip(name, row().id)} data-type={row().warm ? "warm" : row().kind ?? undefined} aria-label={`Set ${row().label} options`} onClick={o}>{row().kind === "drop" ? "D" : row().kind === "failure" ? "F" : row().label}</button>} />
              <span class="wo-prev">{row().before?.reads ?? "—"}</span>
              {b.cardio ? num("min", "minutes") : plain() ? <span /> : num("kg", "weight in kg")}
              {/* The weight as plates, between it and the reps: a tap goes straight to counting them. */}
              <Show when={b.bar != null}><button class="wo-plates" data-keys-stay aria-label={`Set ${row().label} plates`}
                onClick={() => { const kg = line?.querySelector("input"); kg?.focus({ preventScroll: true }); kg?.dispatchEvent(new CustomEvent("plates", { bubbles: true })); }}>
                <MiniPlates kg={row().kg ?? row().before?.kg ?? 0} bar={b.bar!} yours={putOn() ? [putOn()!, ...b.loads] : b.loads} /></button></Show>
              {b.cardio ? num("km", "distance in km") : num("reps", b.tracks === "time" ? "seconds" : "reps")}
              <button class="wo-tick" aria-label={row().done ? `Untick set ${row().label}` : `Tick off set ${row().label}`} aria-pressed={row().done} ref={box} onClick={tick}><Check stroke-width={2.6} /></button>
            </div>;
          }}</Index>
        </div>
        <Show when={p.edits}><button class="wo-addset" aria-label="Add set" onClick={() => s.act("addSet", { block: name })}>+ Add set</button></Show>
      </div>;
    }}</For>
    {p.children}
    <Show when={p.recent.length}><section class="pn-sec"><span class="lbl">Recent</span><For each={p.recent}>{(r) => <button class="pn-row" aria-label={`Add ${r.exercise}`} onClick={() => { haptic("confirm"); s.act("addExercises", { names: [r.exercise] }); }}>
      <span class="fig-row"><Thumb figure={r.figure} /><span class="pn-two"><b>{r.move}</b><span class="mono">{r.variant}</span></span></span><Plus /></button>}</For></section></Show>
  </div>;
}

// A workout: its name, clock and progress on top, then a card with each exercise and its
// sets as rows (last time's numbers in grey, then weight and reps, then a tick). A ticked set is saved to the log as
// you go, so there is nothing to commit; Finish ends the clock. A finished workout opens as its results.
export default function Workout(p: { workoutId: string }) {
  const s = screen(training.workout({ name: "workout", ...p })), live = () => s.data?.status !== "completed";
  // A finished workout is its results; Edit brings the rest of it back.
  const [fixing, setFixing] = createSignal(false), edits = () => live() || fixing();
  // The page leaves as it is: what it shows is about to be over.
  const [ending, setEnding] = createSignal(false); let how: "finish" | "discard" | undefined;
  const end = () => { const go = how; how = undefined; if (go) { s.hold(); s.act(go); } };
  // The time is the UI's to count: how long it's run, and what's left of a rest.
  const [now, setNow] = createSignal(Date.now()), tick = setInterval(() => setNow(Date.now()), 1000);
  onCleanup(() => clearInterval(tick));
  const ran = () => { const d = s.data!; return d.since === null ? d.activeMs ?? 0 : Math.max(0, now() - d.since); };
  const restLeft = () => s.data?.rest ? Math.max(0, s.data.rest.until - now()) : 0, resting = () => restLeft() > 0;
  // The rest is at the foot: its time in a pill with a bar under the row; tap the pill for the controls.
  // A saved workout goes by its name; one named after the time of day says how long it's been instead.
  const sub = () => { const d = s.data!, { done, all } = d.sets;
    return live() ? [d.status === "paused" ? "Paused" : "", d.saved ? fmtClock(ran()) : ""].filter(Boolean).join(" · ") || (all ? "" : d.name)
      : `${new Date(d.at).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} · ${fmtDur(ran())}`; };
  const menu = (): MenuItem[] => [{ label: "Do again", run: () => s.act("again") }, { label: "Delete", danger: true, run: () => s.act("delete") }];
  // The rest that's running, or the last one, which stays on screen while it closes; and its time when it last ran.
  const lastRest = createMemo<NonNullable<typeof s.data>["rest"]>((was) => resting() ? s.data?.rest ?? was : was, null);
  const lastLeft = createMemo<number>((was) => restLeft() || was, 0);
  let counted: HTMLElement | undefined;
  createEffect(on(() => s.data?.sets.done, (n, was) => { if (n !== undefined && was !== undefined && n !== was) stepped(counted, n > was ? 1 : -1); }, { defer: true }));
  return <Show when={s.data} fallback={<Full title="Workout" onBack={close} close pane><span class="lbl">This workout isn't in your log any more</span></Full>}>{(x) =>
    <Full folds={live() ? ".wo-bar" : undefined} title={live() && !x().saved ? fmtClock(ran()) : x().name} label={x().name} sub={sub()} onBack={close} down={live()} close={!live()} pane class={`wo ${live() ? "wo-live" : fixing() ? "" : "wo-results"}`}
      action={live() ? undefined : <><Chip onClick={() => setFixing(f => !f)}>{fixing() ? "Done" : "Edit"}</Chip><DropMenu label="Workout actions" items={menu} trigger={(o, isOpen) => <MoreButton onClick={o} open={isOpen} />} /></>}
      aside={<Show when={live() && x().sets.all}><div class="wo-progress" role="img" aria-label={`${x().sets.done} of ${x().sets.all} sets`}><i><b style={{ transform: `scaleX(${x().sets.done / x().sets.all})` }} /></i><span class="mono" ref={counted}>{x().sets.done}/{x().sets.all}</span></div></Show>}
      foot={live() ? <>
        <div class="wo-act">
          <PillButton label={x().status === "running" ? "Pause" : "Resume"} icon={x().status === "running" ? <Pause fill="currentColor" stroke-width={0} /> : <Play fill="currentColor" stroke-width={0} />} button={{ onClick: () => s.act("pause") }} />
          <Show when={!resting()}><Show when={x().status === "running"}><DropMenu label="Start a rest" up align="left" items={() => ON_DEMAND.map(secs => ({ label: `Rest ${restLabel(secs)}`, run: () => s.act("rest", { secs }) }))}
            trigger={(o, isOpen) => <PillButton label="Start a rest" icon={<Timer />} open={isOpen} button={{ "aria-expanded": isOpen, onClick: o }} />} /></Show></Show>
          <button class="wo-act-add ui-frost" aria-label="Add exercise" onClick={() => open({ name: "exercise", workoutId: x().id })}><Plus /><span><span class="wo-act-add-word">Add </span>exercise</span></button>
          {/* The marked set, from wherever the page is scrolled to: ticked if it's filled in, or else gone to. */}
          <Show when={x().next}>{(n) => <span class="wo-act-set" data-ready={n().ready ? "" : undefined}><PillButton label={`${n().ready ? "Complete" : "Go to"} ${n().move}, set ${n().set}`} icon={n().ready ? <Check stroke-width={2.6} /> : <LocateFixed />}
            button={{ onClick: () => { if (n().ready) return s.act("tick", { block: n().block, set: n().id }); haptic("select"); typeSet(n().id); } }} /></span>}</Show>
          <button class="wo-finish" onClick={() => { haptic("press"); setEnding(true); }}>Finish</button>
        </div>
        {/* One question either way. With nothing ticked there's nothing to save. */}
        <Dialog alert open={ending()} onOpenChange={setEnding} onAfterClose={end} title={x().sets.done ? `Finish ${x().name}?` : "Discard this workout?"}><CardForm onSubmit={(e) => e.preventDefault()}>
          <Show when={x().sets.done}><div class="wo-end mono"><b>{fmtClock(ran())}</b><span>{x().sets.done}/{x().sets.all} sets</span></div></Show>
          <Actions><Button variant="ghost" outline onClick={() => setEnding(false)}>Cancel</Button>
            <Button variant="destructive" onClick={() => { how = "discard"; setEnding(false); }}>Discard</Button>
            <Show when={x().sets.done}><Button class="wo-yes" onClick={() => { how = "finish"; setEnding(false); }}>Finish</Button></Show></Actions></CardForm></Dialog>
        {/* A rest is a slim line under the foot, with its time and controls in it. It opens and closes under it. */}
        <div class="wo-restbox" data-open={resting() ? "" : undefined} inert={!resting()}><div><Show when={lastRest()}>{(q) => <div class="wo-rest" role="group" aria-label="Rest controls">
          <button class="mono" onClick={() => s.act("nudgeRest", { secs: -15 })} aria-label="15 seconds less">−15</button>
          <div class="wo-restline"><Drain until={q().until} total={q().total} /></div>
          <b class="mono" role="timer" aria-label="Rest left">{fmtClock(lastLeft())}</b>
          <button class="mono" onClick={() => s.act("nudgeRest", { secs: 15 })} aria-label="15 seconds more">+15</button>
          <button onClick={() => s.act("skipRest")} aria-label="Skip rest">Skip</button></div>}</Show></div></div></> : undefined}>
      <Blocks s={s} of={x().blocks} recent={x().recent} edits={edits()} onTick={(at) => s.act("tick", at)} next={x().next} rest={x().rest} restLeft={restLeft()}>
        <Show when={fixing()}><button class="pn-row pn-quiet" onClick={() => open({ name: "exercise", workoutId: x().id })}><span class="pn-lead"><Plus />Add exercise</span></button></Show>
      </Blocks>
    </Full>}
  </Show>;
}
