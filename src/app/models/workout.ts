import { createMemo } from "solid-js";
import { activeDuration, setTimes, workouts } from "../../domain/workout";
import { catalog, state, trendOn } from "../log";
import { changePlan, keepLayout, nudgeRest, planOf, prunePlans, rest, restDefaults, seedPlan, setBarDefault, setRest, setRestDefault } from "../plan";
import { blockName, exerciseOrder, fill, fmtDur, insertAt, isCardio, layoutOf, loggedIds, moveTo, previousFor, restFor, rowFromSet, rowsFor, sameBlock, setFromRow, stamp, type PlanRow, withLayout } from "../../domain/training";
import { cancelWorkout, deleteEvent, putEvent, updateWorkout } from "../../store/store";
import { haptic, reportSaveError, sure, toast } from "../../port";
import { doneExercises, prCount, prsIn } from "../../domain/progress";
import { type Workout as WorkoutT, type WorkoutSet } from "../../domain/types";
import { dateKey } from "../../domain/calendar";
import { uid } from "../../domain/id";
import { close } from "../nav";
import { begin } from "../start";
import { nextSet } from "../nextSet";
import { draftOf } from "../draftWorkout";
import { sameName } from "../../domain/exercises";

export function workoutModel(p: { workoutId: string }) {
  const w = createMemo(() => workouts(state.events).find(x => x.id === p.workoutId) ?? draftOf(p.workoutId));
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
  // A row as the set it'd be logged as, or what it still needs.
  const setOf = (name: string, row: PlanRow) => setFromRow(row, blockName(name), isCardio(blockName(name), w()?.sets ?? []) || tracksOn(name) === "distance", tracksOn(name));
  /** Whether it can be ticked as it stands, with last time's figures where there are none yet. */
  const ready = (name: string, row: PlanRow, prev?: WorkoutSet) => typeof setOf(name, fill(row, prev)) !== "string";
  // One added to a finished workout has no place on its clock.
  const ticked = (x: WorkoutT) => { const doneAt = Date.now(); return { doneAt, ...(x.status === "completed" ? {} : { doneMs: Math.round(activeDuration(x, doneAt)) }) }; };
  const times = createMemo(() => { const x = w(); return x ? setTimes(x) : new Map<string, never>(); });
  /** An exercise's split once every set of it is ticked: how long it took, and the workout's clock at its last one. */
  const split = (name: string) => { const rows = rowsOf(name), mine = rows.flatMap(r => times().get(r.id) ?? []);
    return mine.length && rows.every(r => logged().has(r.id)) ? { ms: mine.reduce((a, t) => a + t.ms, 0), at: Math.max(...mine.map(t => t.at)) } : null; };
  const toggle = (name: string, row: PlanRow, i: number) => {
    const x = w(); if (!x) return;
    if (logged().has(row.id)) { haptic("dismiss"); return save(x, { type: "removeSet", id: row.id }); }
    const prev = previousFor(state.events, blockName(name), x.at)?.[i];
    const full = fill(row, prev), set = setOf(name, full);
    if (typeof set === "string") { haptic("destructive"); return toast(set); }
    haptic("confirm");
    edit(name, rows => rows.map(r => r.id === row.id ? full : r));
    save(x, { type: "putSet", set: stamp(set, catalog().variant(blockName(name)).variant.tracks, ticked(x), trendOn()(dateKey(x.at))) });
    const secs = restFor(plan(), name, restDefaults());
    if (x.status === "running" && secs) setRest({ workoutId: x.id, exercise: name, until: Date.now() + secs * 1000, total: secs });
  };
  // Typing into a ticked set changes the saved set when you leave the field (or it's put back if it isn't valid).
  const change = (name: string, row: PlanRow, patch: Partial<PlanRow>) => edit(name, rows => rows.map(r => r.id === row.id ? { ...r, ...patch } : r));
  const commit = (name: string, id: string) => {
    const x = w(), row = rowsOf(name).find(r => r.id === id);
    if (!x || !row || !logged().has(id)) return;
    const set = setOf(name, row);
    if (typeof set !== "string") {
      // An edit keeps when the set was ticked and the body weight it was ticked at.
      const was = x.sets.find(s => s.id === id), body = was?.kind === "strength" ? was.bodyKg : undefined;
      return save(x, { type: "putSet", set: stamp(set, catalog().variant(blockName(name)).variant.tracks, was?.doneAt !== undefined ? { doneAt: was.doneAt, ...(was.doneMs === undefined ? {} : { doneMs: was.doneMs }) } : ticked(x), body ?? trendOn()(dateKey(x.at))) });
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
  // Rest set on an exercise sticks to this workout (and so to a template saved from it) and becomes your default
  // for that exercise next time. A template's is only its own.
  const setRestFor = (name: string, secs: number) => {
    const x = w(); if (!x) return;
    changePlan(x.id, pl => { const key = Object.keys(pl.rest).find(k => sameBlock(k, name)) ?? name; pl.rest[key] = secs; return pl; });
    if (!draftOf(x.id)) setRestDefault(blockName(name), secs);
    if (!secs && rest()?.workoutId === x.id && sameBlock(rest()!.exercise, name)) setRest(undefined);
  };
  const setBar = (name: string, kg: number) => setBarDefault(blockName(name), kg);
  const restNow = (secs: number) => { const x = w(); if (x?.status === "running") { haptic("press"); setRest({ workoutId: x.id, exercise: "", until: Date.now() + secs * 1000, total: secs }); } };
  // The page goes first, down into the workout's pill, and what's saved follows. If it can't be saved the workout's still going.
  const finish = () => {
    const x = w(); if (!x) return;
    if (!x.sets.length) return toast("Tick off a set first");
    if (rest()?.workoutId === x.id) setRest(undefined);
    close();
    return updateWorkout(x.id, { type: "layout", blocks: layoutOf(x, plan()) }).then(() => updateWorkout(x.id, { type: "finish", at: Date.now() })).then(done => {
      keepLayout(x.id, new Set(done.sets.map(s => s.id)));
      prunePlans(id => workouts(state.events).some(o => o.id === id));
      const n = prCount(state.events, done);
      haptic("finish"); toast(`${done.name} saved · ${fmtDur(done.activeMs)}${n ? ` · ${n} PR${n === 1 ? "" : "s"}` : ""}`);
    }).catch(reportSaveError);
  };
  // Asked for by name where it's offered, and it comes back with Undo, so it isn't asked again.
  const discard = () => {
    const x = w(); if (!x) return;
    if (rest()?.workoutId === x.id) setRest(undefined);
    close();
    return cancelWorkout(x.id).then(() => { toast("Workout discarded", () => putEvent(x, "absent")); }).catch(reportSaveError);
  };
  const remove = async () => { const x = w(); if (x && await sure(`Delete ${x.name}?`, "Delete")) deleteEvent(x).then(() => { close(); toast(`${x.name} deleted`, () => putEvent(x, "absent")); }).catch(reportSaveError); };
  const pauseResume = () => { const x = w(); if (!x || !live()) return; haptic("press");
    save(x, { type: x.status === "running" ? "pause" : "resume", at: Date.now() }); if (x.status === "running" && rest()?.workoutId === x.id) setRest(undefined); };
  const doAgain = () => { const x = w(); if (x) { close(); begin(x); } };
  const counts = createMemo(() => { const x = w(); let done = 0, all = 0; if (x) for (const n of order()) for (const row of rowsFor(x, plan(), n)) { all++; if (logged().has(row.id)) done++; } return { done, all }; });
  // The set to do next: the first unticked row, in order.
  const next = () => nextSet(w(), plan());
  // A saved workout goes by its name; one named after the time of day says how long it's been instead.
  const saved = () => state.presets.some(p => sameName(p.name, w()?.name ?? ""));
  // For an empty workout: what you've done lately, one tap each.
  const recent = createMemo(() => live() && !order().length ? doneExercises(state.events).slice(0, 6) : []);
  const nudge = (s: number) => { haptic("select"); nudgeRest(s); }, skipRest = () => { haptic("dismiss"); setRest(undefined); };
  return { w, plan, order, prs, logged, live, rowsOf, ready, split, toggle, change, commit, addSet, removeRow, removeExercise, moveExercise, moveSet, setBar, setRestFor, restNow, finish, discard, pauseResume, counts, next, saved, recent, nudge, skipRest, remove, doAgain };
}
