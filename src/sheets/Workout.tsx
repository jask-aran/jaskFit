import { sure } from "../ui/sure";
import { numberField } from "../ui/NumberKeys";
import { Thumb } from "../ui/Figure";
import { For, Index, Show, createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import { Check, GripVertical, Pause, Play, Plus, MoreHorizontal, Timer } from "lucide-solid";
import { haptic } from "@/components/ui/haptics";
import { state, updateWorkout, cancelWorkout, deleteEvent, putEvent } from "../store/store";
import { activeDuration, workouts } from "../domain/workout";
import { uid } from "../domain/id";
import { sameName } from "../domain/exercises";
import {
  REST_CHOICES, blockName, exerciseOrder, sameBlock, fill, fmtClock, fmtDur, fmtNum, fmtPair, insertAt, isCardio, loggedIds, moveTo,
  layoutOf, previousFor, restFor, rowFromSet, rowsFor, setFromRow, stamp, withLayout, type PlanRow,
} from "../domain/training";
import { close, open } from "../ctx";
import { Full, toast, reportSaveError } from "../ui/kit";
import { addExercises, twoPart } from "../workout/names";
import { DropMenu, MoreButton, type MenuItem } from "../ui/food";
import { PillButton } from "@/components/ui/pill";
import { changePlan, keepLayout, nudgeRest, planOf, prunePlans, rest, restDefaults, seedPlan, setRest, setRestDefault } from "../workout/plan";
import { HOLD, SWIPE, lockDirection, release, slotFor } from "../ui/gesture";
import { trendOn, catalog } from "../store/derived";
import { dateKey } from "../domain/calendar";
import { begin } from "../workout/start";
import type { Workout as WorkoutT } from "../domain/types";
import { doneExercises, prCount, prsIn } from "../domain/progress";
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

// A workout: its name, clock and progress on top, then a card with each exercise and its
// sets as rows (last time's numbers in grey, then weight and reps, then a tick). A ticked set is saved to the log as
// you go, so there is nothing to commit; Finish ends the clock. A finished workout opens the same way, to fix a set.
export default function Workout(p: { workoutId: string }) {
  const w = createMemo(() => workouts(state.events).find(x => x.id === p.workoutId));
  const [now, setNow] = createSignal(Date.now());
  const tick = setInterval(() => setNow(Date.now()), 1000); onCleanup(() => clearInterval(tick));
  const plan = () => planOf(p.workoutId);
  // Opened where its plan isn't (another device, cleared storage): start from the layout saved in the log.
  { const x0 = w(), pl = planOf(p.workoutId); if (x0 && !pl.ex.length && x0.blocks?.length) seedPlan(x0.id, withLayout(x0, pl)); }
  // Save the layout to the log once sets exist, so the order survives on any device.
  const saveLayout = () => { const x = w(); if (x?.sets.length) updateWorkout(x.id, { type: "layout", blocks: layoutOf(x, plan()) }).catch(reportSaveError); };
  const order = createMemo(() => { const x = w(); return x ? exerciseOrder(x, plan()) : []; });
  const prs = createMemo(() => { const x = w(); return x ? prsIn(state.events, x) : []; });
  const logged = createMemo(() => { const x = w(); return x ? loggedIds(x) : new Set<string>(); });
  const live = () => w()?.status !== "completed";
  const save = (x: WorkoutT, action: Parameters<typeof updateWorkout>[1]) => updateWorkout(x.id, action).catch(reportSaveError);

  // Every change goes through the plan; a row the plan had lost (a set saved elsewhere) is written into it first.
  const edit = (name: string, f: (rows: PlanRow[]) => PlanRow[]) => {
    const x = w(); if (!x) return;
    changePlan(x.id, pl => {
      const key = Object.keys(pl.rows).find(k => sameBlock(k, name)) ?? name;
      pl.rows[key] = f(rowsFor(x, pl, name));
      if (!pl.ex.some(n => sameBlock(n, name))) pl.ex = [...exerciseOrder(x, pl)];
      return pl;
    });
  };
  const rowsOf = (name: string) => { const x = w(); return x ? rowsFor(x, plan(), name) : []; };

  const tracksOn = (name: string) => catalog().variant(blockName(name)).variant.tracks;
  const toggle = (name: string, row: PlanRow, i: number) => {
    const x = w(); if (!x) return;
    if (logged().has(row.id)) { haptic("dismiss"); return save(x, { type: "removeSet", id: row.id }); }
    const prev = previousFor(state.events, blockName(name), x.at)?.[i];
    const full = fill(row, prev), set = setFromRow(full, blockName(name), isCardio(blockName(name), x.sets) || tracksOn(name) === "distance", tracksOn(name));
    if (typeof set === "string") { haptic("dismiss"); return toast(set); }
    haptic("confirm");
    edit(name, rows => rows.map(r => r.id === row.id ? full : r));
    save(x, { type: "putSet", set: stamp(set, catalog().variant(blockName(name)).variant.tracks, Date.now(), trendOn()(dateKey(x.at))) });
    const secs = restFor(plan(), name, restDefaults());
    if (x.status === "running" && secs) setRest({ workoutId: x.id, exercise: name, until: Date.now() + secs * 1000, total: secs });
  };
  // Typing into a ticked set changes the saved set when you leave the field (or it's put back if it isn't valid).
  const change = (name: string, row: PlanRow, patch: Partial<PlanRow>) => edit(name, rows => rows.map(r => r.id === row.id ? { ...r, ...patch } : r));
  const commit = (name: string, id: string) => {
    const x = w(), row = rowsOf(name).find(r => r.id === id);
    if (!x || !row || !logged().has(id)) return;
    const set = setFromRow(row, blockName(name), isCardio(blockName(name), x.sets) || tracksOn(name) === "distance", tracksOn(name));
    if (typeof set !== "string") {
      // An edit keeps when the set was ticked and the body weight it was ticked at.
      const was = x.sets.find(s => s.id === id), at = was?.kind === "strength" ? was.doneAt : undefined, body = was?.kind === "strength" ? was.bodyKg : undefined;
      return save(x, { type: "putSet", set: stamp(set, catalog().variant(blockName(name)).variant.tracks, at ?? Date.now(), body ?? trendOn()(dateKey(x.at))) });
    }
    toast(set);
    const saved = x.sets.find(s => s.id === id);
    if (saved) change(name, row, rowFromSet(saved));
  };
  const addSet = (name: string) => { haptic("press"); edit(name, rows => { const last = rows.at(-1);
    return [...rows, { id: uid(), ...(last?.kg !== undefined ? { kg: last.kg } : {}), ...(last?.km !== undefined ? { km: last.km } : {}) }]; }); };
  // Every removed set can come back for a few seconds, with the same id in the same place.
  const removeRow = (name: string, row: PlanRow) => {
    const x = w(); if (!x) return;
    const at = rowsOf(name).findIndex(r => r.id === row.id), saved = x.sets.find(s => s.id === row.id);
    if (saved) save(x, { type: "removeSet", id: row.id });
    edit(name, rows => rows.filter(r => r.id !== row.id));
    toast("Set removed", async () => {
      edit(name, rows => rows.some(r => r.id === row.id) ? rows : insertAt(rows, at, row));
      const now = w(); if (saved && now) await updateWorkout(now.id, { type: "putSet", set: saved });
    }, "Undo", 5000);
  };
  const removeExercise = async (name: string) => {
    const x = w(); if (!x) return;
    const ids = new Set(rowsFor(x, plan(), name).map(r => r.id)), sets = x.sets.filter(s => ids.has(s.id));
    if (sets.length && !await sure(`Remove ${blockName(name)} and its ${sets.length} set${sets.length === 1 ? "" : "s"}?`, "Remove")) return;
    changePlan(x.id, pl => { pl.ex = exerciseOrder(x, pl).filter(n => !sameBlock(n, name));
      for (const k of Object.keys(pl.rows)) if (sameBlock(k, name)) delete pl.rows[k]; return pl; });
    (async () => { for (const s of sets) await updateWorkout(x.id, { type: "removeSet", id: s.id }); })().catch(reportSaveError);
    toast(`${blockName(name)} removed`, sets.length ? async () => { for (const s of sets) await updateWorkout(x.id, { type: "putSet", set: s }); } : undefined);
  };
  const moveExercise = (name: string, to: number) => {
    const x = w(); if (!x) return;
    changePlan(x.id, pl => { const ex = exerciseOrder(x, pl), i = ex.findIndex(n => sameBlock(n, name));
      pl.ex = moveTo(ex, i, to); return pl; });
    saveLayout();
  };
  const moveSet = (name: string, from: number, to: number) => { edit(name, rows => moveTo(rows, from, to)); saveLayout(); };
  const move = (name: string, by: number) => { const i = order().findIndex(n => sameBlock(n, name)); if (i >= 0) moveExercise(name, i + by); };
  // Rest set on an exercise sticks to this workout (and so to a template saved from it) and becomes your default
  // for that exercise next time.
  const setRestFor = (name: string, secs: number) => {
    const x = w(); if (!x) return;
    changePlan(x.id, pl => { const key = Object.keys(pl.rest).find(k => sameBlock(k, name)) ?? name; pl.rest[key] = secs; return pl; });
    setRestDefault(blockName(name), secs);
    if (!secs && rest()?.workoutId === x.id && sameBlock(rest()!.exercise, name)) setRest(undefined);
  };
  const restNow = (secs: number) => { const x = w(); if (x?.status === "running") { haptic("press"); setRest({ workoutId: x.id, exercise: "", until: Date.now() + secs * 1000, total: secs }); } };

  // Hold an exercise's grip to lift it: every exercise folds to one line and the held one follows the finger.
  const [lift, setLift] = createSignal<{ name: string; from: number; slot: number; dy: number } | undefined>();
  let listEl: HTMLDivElement | undefined;
  const grip = (name: string) => {
    let timer: ReturnType<typeof setTimeout> | undefined, x0 = 0, y0 = 0, id = -1, el: HTMLElement | undefined, centre = 0, others: number[] = [];
    const measure = () => {
      const items = [...(listEl?.querySelectorAll<HTMLElement>(".wo-ex") ?? [])], from = order().findIndex(n => sameBlock(n, name));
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
          const from = order().findIndex(n => sameBlock(n, name)); if (from < 0) return;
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
        if (l && l.name === name) { if (l.slot !== l.from) { haptic("confirm"); moveExercise(name, l.slot); } setLift(undefined); }
        id = -1; el = undefined;
      },
      onPointerCancel: () => { cancel(); setLift(undefined); id = -1; },
    };
  };

  const finish = () => {
    const x = w(); if (!x) return;
    if (!x.sets.length) return toast("Tick off a set first");
    if (rest()?.workoutId === x.id) setRest(undefined);
    updateWorkout(x.id, { type: "layout", blocks: layoutOf(x, plan()) }).then(() => updateWorkout(x.id, { type: "finish", at: Date.now() })).then(done => {
      keepLayout(x.id, new Set(done.sets.map(s => s.id)));
      prunePlans(id => workouts(state.events).some(o => o.id === id));
      const n = prCount(state.events, done);
      close(); toast(`${done.name} saved · ${fmtDur(done.activeMs)}${n ? ` · ${n} PR${n === 1 ? "" : "s"}` : ""}`);
    }).catch(reportSaveError);
  };
  const discard = async () => {
    const x = w(); if (!x || !await sure(x.sets.length ? `Discard this workout and its ${x.sets.length} set${x.sets.length === 1 ? "" : "s"}?` : "Discard this workout?", "Discard")) return;
    if (rest()?.workoutId === x.id) setRest(undefined);
    cancelWorkout(x.id).then(() => { close(); toast("Workout discarded", () => putEvent(x, "absent")); }).catch(reportSaveError);
  };
  const remove = async () => { const x = w(); if (x && await sure(`Delete ${x.name}?`, "Delete")) deleteEvent(x).then(() => { close(); toast(`${x.name} deleted`, () => putEvent(x, "absent")); }).catch(reportSaveError); };
  const pauseResume = () => { const x = w(); if (!x || !live()) return; haptic("press");
    save(x, { type: x.status === "running" ? "pause" : "resume", at: Date.now() }); if (x.status === "running" && rest()?.workoutId === x.id) setRest(undefined); };
  const menu = (): MenuItem[] => {
    const x = w(); if (!x) return [];
    return live()
      ? [{ label: "Discard workout", danger: true, run: discard }] : [{ label: "Do again", run: () => { close(); begin(x); } }, { label: "Delete", danger: true, run: remove }];
  };
  const when = () => { const x = w(); return x ? new Date(x.at).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : ""; };
  const restLeft = () => { const r = rest(); return r && r.workoutId === p.workoutId ? Math.max(0, r.until - now()) : 0; };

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
          if (l.slot !== l.from) { haptic("confirm"); moveSet(name, l.from, l.slot); }
          setSetDrag(undefined);
        }
        pid = -1; void lifted;
      },
      onPointerCancel: () => { cancel(); setSetDrag(undefined); pid = -1; },
    };
  };

  const counts = createMemo(() => { const x = w(); let done = 0, all = 0; if (x) for (const n of order()) for (const row of rowsFor(x, plan(), n)) { all++; if (logged().has(row.id)) done++; } return { done, all }; });
  // The set to do next: the first unticked row, in order.
  const next = () => nextSet(w(), plan());
  // A saved workout goes by its name; one named after the time of day says how long it's been instead.
  const saved = () => state.presets.some(p => sameName(p.name, w()?.name ?? ""));
  // For an empty workout: what you've done lately, one tap each.
  const recent = createMemo(() => live() && !order().length ? doneExercises(state.events).slice(0, 6) : []);
  const resting = () => live() && restLeft() > 0;
  const nudge = (s: number) => { haptic("select"); nudgeRest(s); }, skipRest = () => { haptic("dismiss"); setRest(undefined); };
  // The rest is at the foot: its time in a pill with a bar under the row; tap the pill for the controls.
  const [restOpen, setRestOpen] = createSignal(false);
  createEffect(() => { if (!resting()) setRestOpen(false); });
  const restBar = () => <i class="wo-restbar" aria-hidden="true"><b style={{ width: `${rest() ? Math.min(100, restLeft() / (rest()!.total * 10)) : 0}%` }} /></i>;
  const sub = () => { const x = w(); if (!x) return ""; const { done, all } = counts();
    return live() ? `${[x.status === "paused" ? "Paused" : "", saved() ? fmtClock(activeDuration(x, now())) : "", all ? `${done} of ${all} sets` : ""].filter(Boolean).join(" · ") || x.name}` : `${when()} · ${fmtDur(x.status === "completed" ? x.activeMs : 0)}`; };

  return <Show when={w()} fallback={<Full title="Workout" onBack={close} close pane><span class="lbl">This workout isn't in your log any more</span></Full>}>{(x) =>
    <Full title={live() && !saved() ? fmtClock(activeDuration(x(), now())) : x().name} label={x().name} sub={sub()} onBack={close} down={live()} close={!live()} pane class={`wo ${live() ? "wo-live" : ""}`}
      action={<DropMenu label="Workout actions" items={menu} trigger={(o, isOpen) => <MoreButton onClick={o} open={isOpen} />} />}
      under={<Show when={live() && counts().all}><div class="wo-progress" aria-hidden="true"><i><b style={{ width: `${counts().done / counts().all * 100}%` }} /></i></div></Show>}
      foot={live() ? <>
        <Show when={resting() && restOpen()}><div class="wo-rest ui-frost" role="group" aria-label="Rest controls">
          <div><b class="mono">{fmtClock(restLeft())}</b><Show when={next()}>{(n) => <span>{n().move}<small>{n().set === "W" ? "Warm-up" : `Set ${n().set} of ${n().of}`}</small></span>}</Show></div>
          {restBar()}
          <div><button class="mono" onClick={() => nudge(-15)} aria-label="15 seconds less">−15</button><button class="mono" onClick={() => nudge(15)} aria-label="15 seconds more">+15</button><button onClick={skipRest} aria-label="Skip rest">Skip</button></div>
        </div></Show>
        <div class="wo-act">
          <PillButton label={x().status === "running" ? "Pause" : "Resume"} icon={x().status === "running" ? <Pause fill="currentColor" stroke-width={0} /> : <Play fill="currentColor" stroke-width={0} />} button={{ onClick: pauseResume }} />
          <Show when={resting()} fallback={<Show when={x().status === "running"}><DropMenu label="Start a rest" up align="left" items={() => ON_DEMAND.map(s => ({ label: `Rest ${restLabel(s)}`, run: () => restNow(s) }))}
            trigger={(o, isOpen) => <PillButton label="Start a rest" icon={<Timer />} open={isOpen} button={{ "aria-expanded": isOpen, onClick: o }} />} /></Show>}>
            <button class="wo-act-rest ui-frost mono" aria-label="Rest" aria-expanded={restOpen()} onClick={() => { haptic("open"); setRestOpen(!restOpen()); }}><Timer />{fmtClock(restLeft())}</button></Show>
          <button class="wo-act-add ui-frost" aria-label="Add exercise" onClick={() => open({ name: "exercise", workoutId: x().id })}><Plus />{resting() ? "Add" : "Add exercise"}</button>
          <Show when={x().sets.length} fallback={<button class="wo-finish ui-frost" data-off="" onClick={discard}>Discard</button>}><button class="wo-finish" onClick={() => { haptic("confirm"); finish(); }}>Finish</button></Show>
        </div>
        <Show when={resting()}><div style={{ visibility: restOpen() ? "hidden" : undefined }}>{restBar()}</div></Show></> : undefined}>
      <div class="wo-list" ref={listEl} data-lifting={lift() ? "" : undefined}>
        <For each={order()}>{(name, index) => {
          const cardio = () => isCardio(blockName(name), x().sets) || tracks() === "distance";
          const plain = () => tracks() === "time" || tracks() === "reps";
          const tracks = () => catalog().variant(blockName(name)).variant.tracks;
          const prev = createMemo(() => previousFor(state.events, blockName(name), x().at));
          const restOf = () => restFor(plan(), name, restDefaults());
          const held = () => lift()?.name === name;
          // While another exercise is lifted, this one shifts to show where the held one will land.
          const shift = () => { const l = lift(); if (!l || held()) return 0; const i = index();
            return l.from < i && l.slot >= i ? -1 : l.from > i && l.slot <= i ? 1 : 0; };
          const exMenu = (): MenuItem[] => [
            ...(order()[0] && !sameBlock(order()[0], name) ? [{ label: "Move up", run: () => move(name, -1) }] : []),
            ...(order().at(-1) && !sameBlock(order().at(-1)!, name) ? [{ label: "Move down", run: () => move(name, 1) }] : []),
            { label: "Remove exercise", danger: true, run: () => removeExercise(name) },
          ];
          return <div class="wo-ex" data-held={held() ? "" : undefined} data-shift={shift() || undefined}
            style={held() ? { transform: `translateY(${lift()!.dy}px)` } : undefined}>
            <div class="wo-exh">
              <span class="wo-grip" aria-hidden="true" {...grip(name)}><GripVertical /></span>
              <Thumb name={blockName(name)} /><button class="wo-name" onClick={() => open({ name: "movement", exercise: blockName(name) })}><b>{twoPart(blockName(name)).move}</b><span>{twoPart(blockName(name)).variant}<For each={prs().find(p => sameName(p.exercise, blockName(name)))?.kinds ?? []}>{(k) => <em> · {PR_LABEL[k]} PR</em>}</For></span></button>
              <span class="wo-count mono">{rowsOf(name).filter(r => logged().has(r.id)).length} / {rowsOf(name).length}</span>
              <DropMenu label={`${name} rest`} items={() => REST_CHOICES.map(s => ({ label: restLabel(s), on: restOf() === s, run: () => setRestFor(name, s) }))}
                trigger={(o, isOpen) => <button class="wo-restchip mono" data-on={restOf() ? "" : undefined} aria-label={`Rest for ${blockName(name)}: ${restLabel(restOf())}`} aria-expanded={isOpen} onClick={o}><Timer />Rest {restOf() ? restLabel(restOf()) : "off"}</button>} />
              <DropMenu label={`${name} actions`} items={exMenu} trigger={(o, isOpen) => <button class="pn-ib" data-small aria-label={`${name} actions`} aria-expanded={isOpen} onClick={o}><MoreHorizontal /></button>} />
            </div>
            <div class="wo-sets" role="table" aria-label={`${name} sets`}>
              <div class="wo-hd" role="row"><span>Set</span><span>Previous</span><span>{cardio() ? "min" : plain() ? "" : tracks() === "assisted" ? "Assist kg" : tracks() === "bodyweight" ? "+kg" : "kg"}</span><span>{cardio() ? "km" : tracks() === "time" ? "Sec" : "Reps"}</span><span /></div>
              <Index each={rowsOf(name)}>{(row, i) => {
                const done = () => logged().has(row().id);
                const p0 = () => prev()?.[i];
                const hint = () => { const s = p0(); return s ? rowFromSet(s) : undefined; };
                const label = () => { let work = 0, out = ""; for (const r of rowsOf(name).slice(0, i + 1)) out = r.warm ? "W" : String(++work); return out; };
                const num = (field: "kg" | "reps" | "min" | "km", aria: string) =>
                  <input class="wo-in mono" {...numberField()} aria-label={`Set ${label()} ${aria}`}
                    placeholder={hint()?.[field] !== undefined ? fmtNum(hint()![field]!) : ""} value={row()[field] ?? ""}
                    onInput={(e) => { const v = e.currentTarget.value; change(name, row(), { [field]: v === "" ? undefined : Number(v) }); }}
                    onBlur={() => commit(name, row().id)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />;
                const held = () => setDrag()?.id === row().id;
                const shiftSet = () => { const l = setDrag(); if (!l || l.name !== name || held()) return 0; return l.from < i && l.slot >= i ? -1 : l.from > i && l.slot <= i ? 1 : 0; };
                // A running rest shows under the set that started it: the last one ticked in this exercise.
                const restHere = () => { const q = rest(); return restLeft() > 0 && q?.exercise === name && rowsOf(name).reduce((last, r, k) => logged().has(r.id) ? k : last, -1) === i ? q : undefined; };
                return <><div class="wo-row" role="row" data-done={done() ? "" : undefined} data-held={held() ? "" : undefined} data-shift={shiftSet() || undefined}
                  style={held() ? { transform: `translateY(${setDrag()!.dy}px)` } : undefined} {...swipeRow(() => removeRow(name, row()))}>
                  <button class="wo-del" data-bleed tabIndex={-1} aria-label={`Delete set ${label()}`} onClick={() => { haptic("dismiss"); closeOpenRow = undefined; removeRow(name, row()); }}>Delete</button><span class="wo-band" data-bleed aria-hidden="true" />
                  <DropMenu label={`Set ${label()}`} align="left" items={() => [
                    ...(cardio() ? [] : [{ label: "Warm-up set", on: !!row().warm, run: () => { change(name, row(), { warm: !row().warm, type: undefined }); commit(name, row().id); } },
                      { label: "Drop set", on: row().type === "drop", run: () => { change(name, row(), { type: row().type === "drop" ? undefined : "drop", warm: undefined }); commit(name, row().id); } },
                      { label: "Failure set", on: row().type === "failure", run: () => { change(name, row(), { type: row().type === "failure" ? undefined : "failure", warm: undefined }); commit(name, row().id); } }]),
                    { label: "Remove set", danger: true, run: () => removeRow(name, row()) },
                  ]} trigger={(o) => <button class="wo-n" {...setGrip(name, row().id)} data-warm={row().warm ? "" : undefined} data-type={row().type} aria-label={`Set ${label()} options`} onClick={o}>{row().type === "drop" ? "D" : row().type === "failure" ? "F" : label()}</button>} />
                  <span class="wo-prev">{p0() ? fmtPair(p0()!, tracks()) : "—"}</span>
                  {cardio() ? num("min", "minutes") : plain() ? <span /> : num("kg", "weight in kg")}
                  {cardio() ? num("km", "distance in km") : num("reps", tracks() === "time" ? "seconds" : "reps")}
                  <button class="wo-tick" aria-label={done() ? `Untick set ${label()}` : `Tick off set ${label()}`} aria-pressed={done()} onClick={() => toggle(name, row(), i)}><Check stroke-width={2.6} /></button>
                </div>
                <Show when={restHere()}>{(q) => <div class="wo-under" aria-hidden="true"><i><b style={{ width: `${100 - restLeft() / (q().total * 10)}%` }} /></i><span class="mono">{fmtClock(restLeft())} of {restLabel(q().total)}</span></div>}</Show></>;
              }}</Index>
            </div>
            <button class="wo-addset mono" aria-label="Add set" onClick={() => addSet(name)}>+ Set</button>
          </div>;
        }}</For>
        <Show when={!live()}><button class="pn-row pn-quiet" onClick={() => open({ name: "exercise", workoutId: x().id })}><span class="pn-lead"><Plus />Add exercise</span></button></Show>
        <Show when={recent().length}><section class="pn-sec"><span class="lbl">Recent</span><For each={recent()}>{(r) => <button class="pn-row" aria-label={`Add ${r.name}`} onClick={() => { haptic("confirm"); addExercises(x().id, [r.name]); }}>
          <span class="fig-row"><Thumb name={r.name} /><span class="pn-two"><b>{twoPart(r.name).move}</b><span class="mono">{twoPart(r.name).variant}</span></span></span><Plus /></button>}</For></section></Show>
      </div>
    </Full>}
  </Show>;
}

/** The first set not ticked yet, in the workout's order: what the rest strip and the workout bar say is next. */
export function nextSet(x: WorkoutT | undefined, plan: ReturnType<typeof planOf>) {
  if (!x) return undefined;
  const done = loggedIds(x);
  for (const key of exerciseOrder(x, plan)) {
    let work = 0; const rows = rowsFor(x, plan, key);
    for (const row of rows) { if (!row.warm) work++; if (!done.has(row.id)) return { exercise: blockName(key), row, at: rows.indexOf(row), move: twoPart(blockName(key)).move, set: row.warm ? "W" : String(work), of: rows.filter(r => !r.warm).length }; }
  }
  return undefined;
}
