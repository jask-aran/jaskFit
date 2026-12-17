import { Button } from "@/components/ui/controls";
import { For, Index, Show, createMemo, createSignal, onCleanup } from "solid-js";
import { Check, Pause, Play, Plus, MoreHorizontal, Trash2 } from "lucide-solid";
import { haptic } from "@/components/ui/haptics";
import { state, updateWorkout, cancelWorkout, deleteEvent, putEvent } from "../store/store";
import { activeDuration, workouts } from "../domain/workout";
import { uid } from "../domain/id";
import { sameName } from "../domain/exercises";
import {
  DEFAULT_REST, blockName, exerciseOrder, sameBlock, fill, fmtClock, fmtDur, fmtNum, fmtSet, isCardio, loggedIds, previousFor,
  rowFromSet, rowsFor, setFromRow, volume, working, type PlanRow,
} from "../domain/training";
import { close, open } from "../ctx";
import { toast, reportSaveError } from "../ui/kit";
import { Bar, DropMenu, MoreButton, Section, type MenuItem } from "../ui/food";
import { changePlan, keepLayout, nudgeRest, planOf, prunePlans, rest, setRest } from "../workout/plan";
import { begin } from "../workout/start";
import type { Workout as WorkoutT } from "../domain/types";
import { prCount, prsIn } from "../domain/progress";
import { PR_LABEL } from "./ExercisePage";
import "../workout/workout.css";

const RESTS = [0, 60, 90, 120, 180];

// Swipe a set left to remove it, as Strong does: the row's contents slide over a red band with a bin; past a third
// of the width it goes, anything less springs back. Vertical drags stay scrolls.
function swipeAway(remove: () => void) {
  let x0 = 0, y0 = 0, dx = 0, el: HTMLElement | undefined, sideways: boolean | undefined;
  const put = (v: number, animate: boolean) => { if (!el) return; el.toggleAttribute("data-swiping", v < 0); el.toggleAttribute("data-settling", animate); el.style.setProperty("--dx", `${v}px`); };
  const reset = () => { if (el) { put(0, true); const t = el; setTimeout(() => t.removeAttribute("data-settling"), 200); } el = undefined; sideways = undefined; dx = 0; };
  return {
    onPointerDown: (e: PointerEvent) => { if (e.pointerType === "mouse") return; el = e.currentTarget as HTMLElement; x0 = e.clientX; y0 = e.clientY; },
    onPointerMove: (e: PointerEvent) => {
      if (!el) return;
      const mx = e.clientX - x0, my = e.clientY - y0;
      if (sideways === undefined && Math.hypot(mx, my) > 8) sideways = Math.abs(mx) > Math.abs(my) && mx < 0;
      if (!sideways) { if (sideways === false) reset(); return; }
      dx = Math.min(0, mx); put(dx, false);
    },
    onPointerUp: () => {
      const target = el; if (!target) return;
      if (sideways && -dx > target.offsetWidth / 3) { haptic("dismiss"); el = target; put(-target.offsetWidth, true); setTimeout(remove, 180); el = undefined; sideways = undefined; return; }
      reset();
    },
    onPointerCancel: () => reset(),
  };
}
const restLabel = (s: number) => s ? fmtClock(s * 1000) : "Off";

// A workout, laid out like a meal: when and what on top, the clock as the big number, then each exercise with its
// sets as rows (last time's numbers in grey, then weight and reps, then a tick). A ticked set is saved to the log as
// you go, so there is nothing to commit; Finish ends the clock. A finished workout opens the same way, to fix a set.
export default function Workout(p: { workoutId: string }) {
  const w = createMemo(() => workouts(state.events).find(x => x.id === p.workoutId));
  const [now, setNow] = createSignal(Date.now());
  const tick = setInterval(() => setNow(Date.now()), 1000); onCleanup(() => clearInterval(tick));
  const plan = () => planOf(p.workoutId);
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

  const toggle = (name: string, row: PlanRow, i: number) => {
    const x = w(); if (!x) return;
    if (logged().has(row.id)) { haptic("dismiss"); return save(x, { type: "removeSet", id: row.id }); }
    const prev = previousFor(state.events, blockName(name), x.at)?.[i];
    const full = fill(row, prev), set = setFromRow(full, blockName(name), isCardio(blockName(name), x.sets));
    if (typeof set === "string") { haptic("dismiss"); return toast(set); }
    haptic("confirm");
    edit(name, rows => rows.map(r => r.id === row.id ? full : r));
    save(x, { type: "putSet", set });
    const secs = plan().rest[Object.keys(plan().rest).find(k => sameBlock(k, name)) ?? name] ?? DEFAULT_REST;
    if (x.status === "running" && secs) setRest({ workoutId: x.id, exercise: name, until: Date.now() + secs * 1000, total: secs });
  };
  // Typing into a ticked set changes the saved set when you leave the field (or it's put back if it isn't valid).
  const change = (name: string, row: PlanRow, patch: Partial<PlanRow>) => edit(name, rows => rows.map(r => r.id === row.id ? { ...r, ...patch } : r));
  const commit = (name: string, id: string) => {
    const x = w(), row = rowsOf(name).find(r => r.id === id);
    if (!x || !row || !logged().has(id)) return;
    const set = setFromRow(row, blockName(name), isCardio(blockName(name), x.sets));
    if (typeof set !== "string") return save(x, { type: "putSet", set });
    toast(set);
    const saved = x.sets.find(s => s.id === id);
    if (saved) change(name, row, rowFromSet(saved));
  };
  const addSet = (name: string) => { haptic("press"); edit(name, rows => { const last = rows.at(-1);
    return [...rows, { id: uid(), ...(last?.kg !== undefined ? { kg: last.kg } : {}), ...(last?.km !== undefined ? { km: last.km } : {}) }]; }); };
  const removeRow = (name: string, row: PlanRow) => {
    const x = w(); if (!x) return;
    if (logged().has(row.id)) save(x, { type: "removeSet", id: row.id });
    edit(name, rows => rows.filter(r => r.id !== row.id));
  };
  const removeExercise = (name: string) => {
    const x = w(); if (!x) return;
    const ids = new Set(rowsFor(x, plan(), name).map(r => r.id)), sets = x.sets.filter(s => ids.has(s.id));
    changePlan(x.id, pl => { pl.ex = exerciseOrder(x, pl).filter(n => !sameBlock(n, name));
      for (const k of Object.keys(pl.rows)) if (sameBlock(k, name)) delete pl.rows[k]; return pl; });
    (async () => { for (const s of sets) await updateWorkout(x.id, { type: "removeSet", id: s.id }); })().catch(reportSaveError);
    toast(`${blockName(name)} removed`, sets.length ? async () => { for (const s of sets) await updateWorkout(x.id, { type: "putSet", set: s }); } : undefined);
  };
  const move = (name: string, by: number) => {
    const x = w(); if (!x) return;
    changePlan(x.id, pl => { const ex = exerciseOrder(x, pl), i = ex.findIndex(n => sameBlock(n, name)), j = i + by;
      if (i >= 0 && j >= 0 && j < ex.length) [ex[i], ex[j]] = [ex[j], ex[i]]; pl.ex = ex; return pl; });
  };
  const setRestFor = (name: string, secs: number) => { const x = w(); if (x) changePlan(x.id, pl => { pl.rest[name] = secs; return pl; }); };

  const finish = () => {
    const x = w(); if (!x) return;
    if (!x.sets.length) return toast("Tick off a set first, or discard the workout from the menu");
    if (rest()?.workoutId === x.id) setRest(undefined);
    updateWorkout(x.id, { type: "finish", at: Date.now() }).then(done => {
      keepLayout(x.id, new Set(done.sets.map(s => s.id)));
      prunePlans(id => workouts(state.events).some(o => o.id === id));
      const n = prCount(state.events, done);
      close(); toast(`${done.name} saved · ${fmtDur(done.activeMs)}${n ? ` · ${n} PR${n === 1 ? "" : "s"}` : ""}`);
    }).catch(reportSaveError);
  };
  const discard = () => {
    const x = w(); if (!x) return;
    if (rest()?.workoutId === x.id) setRest(undefined);
    cancelWorkout(x.id).then(() => { close(); toast("Workout discarded", () => putEvent(x, "absent")); }).catch(reportSaveError);
  };
  const remove = () => { const x = w(); if (x) deleteEvent(x).then(() => { close(); toast(`${x.name} deleted`, () => putEvent(x, "absent")); }).catch(reportSaveError); };
  const pauseResume = () => { const x = w(); if (!x || !live()) return; haptic("press");
    save(x, { type: x.status === "running" ? "pause" : "resume", at: Date.now() }); if (x.status === "running" && rest()?.workoutId === x.id) setRest(undefined); };
  const menu = (): MenuItem[] => {
    const x = w(); if (!x) return [];
    return live()
      ? [{ label: x.status === "running" ? "Pause" : "Resume", run: pauseResume }, { label: "Discard workout", danger: true, run: discard }]
      : [{ label: "Do again", run: () => { close(); begin(x); } }, { label: "Delete", danger: true, run: remove }];
  };
  const when = () => { const x = w(); return x ? new Date(x.at).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : ""; };
  const restLeft = () => { const r = rest(); return r && r.workoutId === p.workoutId ? Math.max(0, r.until - now()) : 0; };

  return <Show when={w()} fallback={<div class="full wo" role="dialog" aria-label="Workout"><Bar onBack={close} close /><div class="af2-empty">This workout isn't in your log any more.</div></div>}>{(x) =>
    <div class="full fmeal wo" role="dialog" aria-label={x().name} data-mobile-swipe-ignore={live() ? "" : undefined}>
      <Bar onBack={close} close plain down={live()} right={<>
        <Show when={live()}><b class="wo-barclock" data-paused={x().status === "paused" ? "" : undefined}>{fmtClock(activeDuration(x(), now()))}</b></Show>
        <DropMenu label="Workout actions" items={menu} trigger={(o, isOpen) => <MoreButton onClick={o} open={isOpen} />} />
        <Show when={live()}><Button variant="ghost" size="icon" aria-label={x().status === "running" ? "Pause" : "Resume"} onClick={pauseResume}>{x().status === "running" ? <Pause /> : <Play />}</Button>
          <button class="wo-finish" onClick={() => { haptic("confirm"); finish(); }}>Finish</button></Show></>} />
      <div class="wo-head">
        <div class="wo-title">
          <div class="wo-when">{when()}{live() ? "" : ` · ${fmtClock(x().activeMs)}`}</div>
          <h1>{x().name}</h1>
        </div>
        <div class="wo-stats">
          <div><b>{working(x()).length}</b><span>{working(x()).length === 1 ? "Set" : "Sets"}</span></div>
          <div><b>{fmtNum(Math.round(volume(x())))}</b><span>kg</span></div>
          <div><b>{order().length}</b><span>{order().length === 1 ? "Exercise" : "Exercises"}</span></div>
        </div>
      </div>
      <Show when={restLeft() > 0}>
        <div><div class="wo-rest" role="timer" aria-label="Rest">
          <div class="wo-rest-bar" style={{ "--p": restLeft() / ((rest()?.total ?? 1) * 1000) }} />
          <button onClick={() => nudgeRest(-15)} aria-label="15 seconds less">−15</button>
          <b>{fmtClock(restLeft())}</b>
          <button onClick={() => nudgeRest(15)} aria-label="15 seconds more">+15</button>
          <button class="wo-rest-skip" onClick={() => { haptic("dismiss"); setRest(undefined); }}>Skip</button>
        </div></div>
      </Show>
      <div class="fscroll" style={{ "padding-top": "var(--space-lg)" }}><div class="flist" style={{ "padding-bottom": "var(--space-3xl)" }}>
        <For each={order()}>{(name) => {
          const cardio = () => isCardio(blockName(name), x().sets);
          const prev = createMemo(() => previousFor(state.events, blockName(name), x().at));
          const restOf = () => plan().rest[Object.keys(plan().rest).find(k => sameBlock(k, name)) ?? name] ?? DEFAULT_REST;
          const exMenu = (): MenuItem[] => [
            ...RESTS.map(s => ({ label: `Rest ${restLabel(s)}`, on: restOf() === s, run: () => setRestFor(name, s) })),
            ...(order()[0] && !sameBlock(order()[0], name) ? [{ label: "Move up", run: () => move(name, -1) }] : []),
            ...(order().at(-1) && !sameBlock(order().at(-1)!, name) ? [{ label: "Move down", run: () => move(name, 1) }] : []),
            { label: "Remove exercise", danger: true, run: () => removeExercise(name) },
          ];
          return <div class="wo-ex">
            <Section right={<DropMenu label={`${name} actions`} items={exMenu} trigger={(o, isOpen) => <Button variant="ghost" size="icon-sm" class="wo-more" aria-label={`${name} actions`} aria-expanded={isOpen} onClick={o}><MoreHorizontal /></Button>} />}>
              <button class="wo-name" onClick={() => open({ name: "exercisePage", exercise: blockName(name) })}>{blockName(name)}</button><For each={prs().find(p => sameName(p.exercise, blockName(name)))?.kinds ?? []}>{(k) => <span class="wo-best">{PR_LABEL[k]} PR</span>}</For>
            </Section>
            <div class="wo-sets" role="table" aria-label={`${name} sets`}>
              <div class="wo-hd" role="row"><span>Set</span><span>Previous</span><span>{cardio() ? "min" : "kg"}</span><span>{cardio() ? "km" : "Reps"}</span><span><Check size={14} /></span></div>
              <Index each={rowsOf(name)}>{(row, i) => {
                const done = () => logged().has(row().id);
                const p0 = () => prev()?.[i];
                const hint = () => { const s = p0(); return s ? rowFromSet(s) : undefined; };
                const label = () => { let work = 0, out = ""; for (const r of rowsOf(name).slice(0, i + 1)) out = r.warm ? "W" : String(++work); return out; };
                const num = (field: "kg" | "reps" | "min" | "km", aria: string) =>
                  <input class="wo-in mono" type="number" inputmode="decimal" step="any" aria-label={`Set ${label()} ${aria}`}
                    placeholder={hint()?.[field] !== undefined ? fmtNum(hint()![field]!) : ""} value={row()[field] ?? ""}
                    onInput={(e) => { const v = e.currentTarget.value; change(name, row(), { [field]: v === "" ? undefined : Number(v) }); }}
                    onBlur={() => commit(name, row().id)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />;
                return <div class="wo-row" role="row" data-done={done() ? "" : undefined} {...swipeAway(() => removeRow(name, row()))}>
                  <span class="wo-del" data-bleed aria-hidden="true"><Trash2 size={22} /></span><span class="wo-band" data-bleed aria-hidden="true" />
                  <DropMenu label={`Set ${label()}`} align="left" items={() => [
                    ...(cardio() ? [] : [{ label: "Warm-up set", on: !!row().warm, run: () => { change(name, row(), { warm: !row().warm }); commit(name, row().id); } }]),
                    { label: "Remove set", danger: true, run: () => removeRow(name, row()) },
                  ]} trigger={(o) => <button class="wo-n" data-warm={row().warm ? "" : undefined} aria-label={`Set ${label()} options`} onClick={o}>{label()}</button>} />
                  <span class="wo-prev">{p0() ? fmtSet(p0()!) : "—"}</span>
                  {cardio() ? num("min", "minutes") : num("kg", "weight in kg")}
                  {cardio() ? num("km", "distance in km") : num("reps", "reps")}
                  <button class="wo-tick" aria-label={done() ? `Untick set ${label()}` : `Tick off set ${label()}`} aria-pressed={done()} onClick={() => toggle(name, row(), i)}><Check size={18} stroke-width={2.6} /></button>
                </div>;
              }}</Index>
            </div>
            <button class="wo-addset" onClick={() => addSet(name)}><Plus size={16} />Add set</button>
          </div>;
        }}</For>
        <div class="wo-start wo-addex"><Button variant="secondary" size="lg" class="block" onClick={() => open({ name: "exercise", workoutId: x().id })}><Plus />Add exercise</Button></div>
      </div></div>

    </div>}
  </Show>;
}
