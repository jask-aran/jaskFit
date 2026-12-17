import { For, Index, Show, createMemo, createSignal, onCleanup } from "solid-js";
import { Check, Pause, Play, Plus, MoreHorizontal } from "lucide-solid";
import { haptic } from "@/components/ui/haptics";
import { state, updateWorkout, cancelWorkout, deleteEvent, putEvent } from "../store/store";
import { activeDuration, workouts } from "../domain/workout";
import { uid } from "../domain/id";
import { sameName } from "../domain/exercises";
import {
  DEFAULT_REST, bestYet, exerciseOrder, fill, fmtClock, fmtDur, fmtNum, fmtSet, isCardio, loggedIds, previousFor,
  rowFromSet, rowsFor, setFromRow, volume, working, type PlanRow,
} from "../domain/training";
import { close, open } from "../ctx";
import { toast, reportSaveError } from "../ui/kit";
import { Bar, Big, Btn, DropMenu, Foot, MoreButton, Section, type MenuItem } from "../ui/food";
import { changePlan, nudgeRest, planOf, prunePlans, rest, setRest } from "../workout/plan";
import { begin } from "../workout/start";
import type { Workout as WorkoutT } from "../domain/types";
import "../workout/workout.css";

const RESTS = [0, 60, 90, 120, 180];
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
  const logged = createMemo(() => { const x = w(); return x ? loggedIds(x) : new Set<string>(); });
  const live = () => w()?.status !== "completed";
  const save = (x: WorkoutT, action: Parameters<typeof updateWorkout>[1]) => updateWorkout(x.id, action).catch(reportSaveError);

  // Every change goes through the plan; a row the plan had lost (a set saved elsewhere) is written into it first.
  const edit = (name: string, f: (rows: PlanRow[]) => PlanRow[]) => {
    const x = w(); if (!x) return;
    changePlan(x.id, pl => {
      const key = Object.keys(pl.rows).find(k => sameName(k, name)) ?? name;
      pl.rows[key] = f(rowsFor(x, pl, name));
      if (!pl.ex.some(n => sameName(n, name))) pl.ex = [...exerciseOrder(x, pl)];
      return pl;
    });
  };
  const rowsOf = (name: string) => { const x = w(); return x ? rowsFor(x, plan(), name) : []; };

  const toggle = (name: string, row: PlanRow, i: number) => {
    const x = w(); if (!x) return;
    if (logged().has(row.id)) { haptic("dismiss"); return save(x, { type: "removeSet", id: row.id }); }
    const prev = previousFor(state.events, name, x.at)?.[i];
    const full = fill(row, prev), set = setFromRow(full, name, isCardio(name, x.sets));
    if (typeof set === "string") { haptic("dismiss"); return toast(set); }
    haptic("confirm");
    edit(name, rows => rows.map(r => r.id === row.id ? full : r));
    save(x, { type: "putSet", set });
    const secs = plan().rest[Object.keys(plan().rest).find(k => sameName(k, name)) ?? name] ?? DEFAULT_REST;
    if (x.status === "running" && secs) setRest({ workoutId: x.id, exercise: name, until: Date.now() + secs * 1000, total: secs });
  };
  // Typing into a ticked set changes the saved set when you leave the field (or it's put back if it isn't valid).
  const change = (name: string, row: PlanRow, patch: Partial<PlanRow>) => edit(name, rows => rows.map(r => r.id === row.id ? { ...r, ...patch } : r));
  const commit = (name: string, id: string) => {
    const x = w(), row = rowsOf(name).find(r => r.id === id);
    if (!x || !row || !logged().has(id)) return;
    const set = setFromRow(row, name, isCardio(name, x.sets));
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
    const sets = x.sets.filter(s => sameName(s.exercise, name));
    changePlan(x.id, pl => { pl.ex = exerciseOrder(x, pl).filter(n => !sameName(n, name));
      for (const k of Object.keys(pl.rows)) if (sameName(k, name)) delete pl.rows[k]; return pl; });
    (async () => { for (const s of sets) await updateWorkout(x.id, { type: "removeSet", id: s.id }); })().catch(reportSaveError);
    toast(`${name} removed`, sets.length ? async () => { for (const s of sets) await updateWorkout(x.id, { type: "putSet", set: s }); } : undefined);
  };
  const move = (name: string, by: number) => {
    const x = w(); if (!x) return;
    changePlan(x.id, pl => { const ex = exerciseOrder(x, pl), i = ex.findIndex(n => sameName(n, name)), j = i + by;
      if (i >= 0 && j >= 0 && j < ex.length) [ex[i], ex[j]] = [ex[j], ex[i]]; pl.ex = ex; return pl; });
  };
  const setRestFor = (name: string, secs: number) => { const x = w(); if (x) changePlan(x.id, pl => { pl.rest[name] = secs; return pl; }); };

  const finish = () => {
    const x = w(); if (!x) return;
    if (!x.sets.length) return toast("Tick off a set first, or discard the workout from the menu");
    if (rest()?.workoutId === x.id) setRest(undefined);
    updateWorkout(x.id, { type: "finish", at: Date.now() }).then(done => {
      prunePlans(id => id !== x.id && workouts(state.events).some(o => o.id === id && o.status !== "completed"));
      close(); toast(`${done.name} saved · ${fmtDur(done.activeMs)}`);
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
    <div class="full fmeal wo" role="dialog" aria-label={x().name}>
      <Bar onBack={close} close right={<DropMenu label="Workout actions" items={menu} trigger={(o, isOpen) => <MoreButton onClick={o} open={isOpen} />} />} />
      <div class="fhead"><div class="lbl">{when()}{live() ? "" : " · Finished"}</div><h1>{x().name}</h1></div>
      <Big n={fmtClock(live() ? activeDuration(x(), now()) : x().activeMs)} unit={x().status === "paused" ? "paused" : live() ? "" : "active"}
        right={<Show when={live()}><button class="wo-pp" aria-label={x().status === "running" ? "Pause" : "Resume"} onClick={pauseResume}>{x().status === "running" ? <Pause size={20} /> : <Play size={20} />}</button></Show>} />
      <div class="fmac"><span><b>{working(x()).length}</b> sets</span><Show when={volume(x())}><span><b>{fmtNum(Math.round(volume(x())))}</b> kg</span></Show><span><b>{order().length}</b> exercise{order().length === 1 ? "" : "s"}</span></div>

      <div class="fscroll" style={{ "padding-top": "var(--space-lg)" }}><div class="flist" style={{ "padding-bottom": "var(--space-3xl)" }}>
        <For each={order()}>{(name) => {
          const cardio = () => isCardio(name, x().sets);
          const prev = createMemo(() => previousFor(state.events, name, x().at));
          const restOf = () => plan().rest[Object.keys(plan().rest).find(k => sameName(k, name)) ?? name] ?? DEFAULT_REST;
          const exMenu = (): MenuItem[] => [
            ...RESTS.map(s => ({ label: `Rest ${restLabel(s)}`, on: restOf() === s, run: () => setRestFor(name, s) })),
            ...(order()[0] && !sameName(order()[0], name) ? [{ label: "Move up", run: () => move(name, -1) }] : []),
            ...(order().at(-1) && !sameName(order().at(-1)!, name) ? [{ label: "Move down", run: () => move(name, 1) }] : []),
            { label: "Remove exercise", danger: true, run: () => removeExercise(name) },
          ];
          return <div class="wo-ex">
            <Section right={<DropMenu label={`${name} actions`} items={exMenu} trigger={(o, isOpen) => <button class="fbar-b jf-touch-end" style={{ "--ink": "var(--icon-lg)" }} aria-label={`${name} actions`} aria-expanded={isOpen} onClick={o}><MoreHorizontal size={20} /></button>} />}>
              <span class="wo-name">{name}</span><Show when={bestYet(state.events, x(), name)}><span class="wo-best">Best yet</span></Show>
            </Section>
            <div class="wo-sets" role="table" aria-label={`${name} sets`}>
              <div class="wo-hd" role="row"><span>Set</span><span>Last time</span><span>{cardio() ? "min" : "kg"}</span><span>{cardio() ? "km" : "Reps"}</span><span><Check size={14} /></span></div>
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
                return <div class="wo-row" role="row" data-done={done() ? "" : undefined}>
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
        <button class="fadd" onClick={() => open({ name: "exercise", workoutId: x().id })}><span><Plus size={16} /></span>Add exercise</button>
      </div></div>

      <Show when={restLeft() > 0}>
        <div><div class="wo-rest" role="timer" aria-label="Rest">
          <div class="wo-rest-bar" style={{ "--p": restLeft() / ((rest()?.total ?? 1) * 1000) }} />
          <button onClick={() => nudgeRest(-15)} aria-label="15 seconds less">−15</button>
          <b class="mono">{fmtClock(restLeft())}</b>
          <button onClick={() => nudgeRest(15)} aria-label="15 seconds more">+15</button>
          <button onClick={() => { haptic("dismiss"); setRest(undefined); }}>Skip</button>
        </div></div>
      </Show>
      <Show when={live()}><Foot><Btn onClick={finish}>Finish</Btn></Foot></Show>
    </div>}
  </Show>;
}
