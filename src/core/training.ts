import { createMemo, createSignal, mapArray } from "solid-js";
import { EQUIPS, PARTS, equipLabel, sameName, type Equip, type Part } from "../domain/exercises";
import { blockName, fmtPair, isCardio, previousFor, restFor, rowFromSet, sameBlock, working, type PlanRow } from "../domain/training";
import { FOCUS_SETS, GROUPS, HOLD_SETS, MAX_SETS, SPLITS, SPREAD, type Group, type Split } from "../domain/program";
import { LIFT, goalName, growBy, phase } from "../app/goals";
import { activeDuration } from "../domain/workout";
import type { Movement } from "../domain/catalog";
import type { Session } from "../domain/progress";
import type { Workout } from "../domain/types";
import type { Sheet } from "../machines/app";
import { catalog, state } from "../app/log";
import { open } from "../app/nav";
import { addExercises } from "../app/names";
import { current } from "../app/start";
import { rest, restDefaults, setRest } from "../app/plan";
import { exerciseModel } from "../app/models/exercise";
import { MEASURE, RANGES, exercisePageModel, type Measure } from "../app/models/exercisePage";
import { movementPageModel } from "../app/models/movement";
import { GEAR, TRACKS, newExerciseModel, type Tracks } from "../app/models/newExercise";
import { trainingModel } from "../app/models/training";
import { workoutModel } from "../app/models/workout";
import { save as saveTemplate, workoutsModel } from "../app/models/workouts";
import { act, bool, int, list, maybe, named, num, one, orUndefined, str, type Contract } from "./contract";

type Of<N extends Sheet["name"]> = Extract<Sheet, { name: N }>;

/** How long a workout has run. Running, it's the time since `since`, which the UI counts; otherwise it's activeMs. */
const clock = (w: Workout) => { const at = Date.now(), ms = "activeMs" in w && w.status === "completed" ? w.activeMs : activeDuration(w, at); return w.status === "running" ? { since: at - ms, activeMs: null } : { since: null, activeMs: ms }; };

export const workouts = () => {
  const m = workoutsModel(), preset = (id: string) => state.presets.find(p => p.id === id), was = (id: string) => m.done().find(w => w.id === id);
  // A workout that hasn't changed is told the same way: only a new one is worked out.
  const past = createMemo(mapArray(m.done, w => ({ id: w.id, name: w.name, at: w.at, sets: working(w).length, activeMs: w.activeMs, did: m.did(w) })));
  return {
    show: () => { const w = current(); return { running: w ? { id: w.id, name: w.name } : null, templates: m.templates().map(p => ({ id: p.id, name: p.name, when: m.when(p), lastAt: m.lastOf(p.name)?.at ?? null, exercises: m.moves(p.exercises.map(x => ({ name: x.name, sets: x.sets.length }))) })), week: m.week().map(d => ({ day: d.d, planned: d.plan, done: d.n })), sessionsPlanned: m.planned() ?? null, hasPlan: !!state.settings.training,
      strength: m.lifts().map(l => ({ ...named(l.name), hold: l.held, unit: l.unit, now: l.now, points: l.pts, change: l.change ?? null })), history: past().map(x => ({ ...x, records: m.prMap().get(x.id) ?? 0, template: state.presets.some(p => sameName(p.name, x.name)) })) }; },
    acts: { start: act({ template: maybe(str) }, ({ template }) => { const p = template ? preset(template) : undefined; return p ? m.again(p) : m.go(); }), again: act({ workout: str }, ({ workout }) => { const w = was(workout); return w && m.again(w); }),
      saveAsTemplate: act({ workout: str }, ({ workout }) => { const w = was(workout); if (w) saveTemplate(w); }), deleteTemplate: act({ template: str }, ({ template }) => { const p = preset(template); return p && m.dropPreset(p); }) },
  };
};
const row = ({ id, ...r }: PlanRow) => ({ kg: r.kg ?? null, reps: r.reps ?? null, min: r.min ?? null, km: r.km ?? null });
export const workout = (s: Of<"workout">) => {
  const m = workoutModel(s), rowIn = (block: string, set: string) => { const all = m.rowsOf(block), i = all.findIndex(r => r.id === set); return i < 0 ? undefined : { i, r: all[i] }; }, M = maybe(num);
  // Last time's sets, which typing into this one never changes.
  const before = createMemo(() => { const x = m.w(); return new Map(x ? m.order().map(key => [key, previousFor(state.events, blockName(key), x.at)]) : []); });
  return {
    show: () => { const x = m.w(); if (!x) return null; const r = rest();
      return { id: x.id, name: x.name, at: x.at, status: x.status, ...clock(x), sets: m.counts(), saved: m.saved(), next: (n => n ? { block: n.exercise, move: n.move, set: n.set, of: n.of } : null)(m.next()),
        rest: m.live() && r?.workoutId === x.id ? { until: r.until, total: r.total, block: r.exercise } : null, recent: m.recent().map(e => named(e.name)),
        blocks: m.order().map(key => { const name = blockName(key), prev = before().get(key), tracks = catalog().variant(name).variant.tracks; let work = 0;
          return { id: key, ...named(name), tracks, cardio: isCardio(name, x.sets) || tracks === "distance", restSecs: restFor(m.plan(), key, restDefaults()), records: m.prs().find(p => sameName(p.exercise, name))?.kinds ?? [],
            sets: m.rowsOf(key).map((r, i) => ({ id: r.id, label: r.warm ? "W" : String(++work), warm: !!r.warm, kind: r.type ?? null, done: m.logged().has(r.id), ...row(r), before: prev?.[i] ? { ...row(rowFromSet(prev[i])), reads: fmtPair(prev[i], tracks) } : null })) }; }) }; },
    acts: {
      tick: act({ block: str, set: str }, ({ block, set }) => { const f = rowIn(block, set); return f && m.toggle(block, f.r, f.i); }),
      set: act({ block: str, set: str, kg: M, reps: M, min: M, km: M, warm: maybe(bool), kind: maybe(one("drop", "failure")) }, ({ block, set, kind, ...v }) => { const f = rowIn(block, set); if (!f) return;
        m.change(block, f.r, { ...Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, x ?? undefined])), ...(kind === undefined ? {} : { type: kind ?? undefined }) }); return m.commit(block, set); }),
      addSet: act({ block: str }, ({ block }) => m.addSet(block)), removeSet: act({ block: str, set: str }, ({ block, set }) => { const f = rowIn(block, set); return f && m.removeRow(block, f.r); }), moveSet: act({ block: str, from: int, to: int }, ({ block, from, to }) => m.moveSet(block, from, to)),
      addExercises: act({ names: list(str) }, ({ names }) => addExercises(s.workoutId, names)), removeExercise: act({ block: str }, ({ block }) => m.removeExercise(block)), moveExercise: act({ block: str, to: int }, ({ block, to }) => { if (m.order().some(n => sameBlock(n, block))) m.moveExercise(block, to); }),
      restAfter: act({ block: str, secs: int }, ({ block, secs }) => m.setRestFor(block, Math.max(0, secs))), rest: act({ secs: int }, ({ secs }) => m.restNow(secs)), nudgeRest: act({ secs: int }, ({ secs }) => m.nudge(secs)), skipRest: act(() => m.skipRest()),
      pause: act(() => m.pauseResume()), finish: act(() => m.finish()), discard: act(() => m.discard()), saveAsTemplate: act(() => { const x = m.w(); if (x) saveTemplate(x); }), again: act(() => m.doAgain()), delete: act(() => m.remove()),
    },
  };
};
export const exercise = (s: Of<"exercise">) => {
  const m = exerciseModel(s), [opened, setOpened] = createSignal<string>();
  const variant = (v: Movement["variants"][number]) => ({ ...named(v.name), gear: v.gear ?? equipLabel(v.equipment), grip: v.grip ?? null, picked: m.isPicked(v.name), last: m.last(v.name) });
  return {
    show: () => ({ browsing: m.browse(), into: m.browse() ? null : m.to(), search: m.q(), gear: m.equip(), gears: EQUIPS.map(e => ({ gear: e, name: equipLabel(e) })), canCreate: m.typed() && !m.known() ? m.typed() : null, picked: m.picked(), recent: m.recentShown().map(n => ({ ...named(n), picked: m.isPicked(n), last: m.last(n) })),
      // A movement's variants come once it's opened, or once something is searched for.
      parts: PARTS.map(p => ({ part: p.v, name: p.label, movements: catalog().movements.filter(x => x.region === p.v && x.variants.some(m.fits)).map(x => { const vs = x.variants.filter(m.fits); return { id: x.id, name: x.name, pattern: x.pattern ?? null, count: vs.length, only: vs.length === 1 ? vs[0].name : null, variants: opened() === x.id || m.q() ? vs.map(variant) : null }; }) })).filter(p => p.movements.length) }),
    acts: { search: act({ text: str }, ({ text }) => m.setQ(text)), gear: act({ is: one<Equip | "all">("all", ...EQUIPS) }, ({ is }) => m.setEquip(is)), openMovement: act({ id: maybe(str) }, ({ id }) => setOpened(orUndefined(id))), pick: act({ exercise: str }, ({ exercise: n }) => m.pick(n)), add: act(() => m.add()), create: act({ variantOf: maybe(str) }, ({ variantOf }) => m.make(orUndefined(variantOf))) },
  };
};
export const newExercise = (s: Of<"newExercise">) => {
  const m = newExerciseModel(s);
  return { show: () => ({ name: m.name(), full: m.full(), taken: m.taken(), canSave: !!m.clean() && !m.taken() && !m.busy(), variantOf: m.of() ?? null, near: m.near().map(x => x.name), part: m.part(), parts: PARTS.map(p => ({ part: p.v, name: p.label })), gear: m.gear(), gears: GEAR.map(g => g.label), grip: m.grip() ?? null, tracks: m.tracking(), oneSide: m.uni(), muscles: m.worked(), musclesListed: m.listed() }),
    acts: { name: act({ text: str }, ({ text }) => m.setName(text)), variantOf: act({ movement: maybe(str) }, ({ movement }) => m.setOf(movement ? m.find(movement)?.name : undefined)), part: act({ is: one<Part>(...PARTS.map(p => p.v)) }, ({ is }) => m.setPart(is)), gear: act({ is: one(...GEAR.map(g => g.label)) }, ({ is }) => m.setGear(is)), grip: act({ is: maybe(str) }, ({ is }) => m.setGrip(orUndefined(is))),
      tracks: act({ is: one<Tracks>(...TRACKS.map(t => t[0])) }, ({ is }) => m.setTracks(is)), oneSide: act({ on: bool }, ({ on }) => m.setUni(on)), muscles: act({ are: list(str) }, ({ are }) => m.setMuscles(are)), save: act(() => m.save()) } };
};
export const movement = (s: Of<"movement">) => { const m = movementPageModel(s);
  return { show: () => ({ name: m.m().name, part: m.m().region, sessions: m.total(), variants: m.rows().map(r => ({ ...named(r.v.name), sessions: r.n, best: r.best ?? null, points: r.pts, last: r.last ? row(rowFromSet({ ...r.last, id: "" })) : null, record: r.pr })) }), acts: {} }; };
export const exercisePage = (s: Of<"exercisePage">) => {
  const m = exercisePageModel(s), point = (x: Session) => ({ at: x.at, workout: x.workoutId, value: m.value(x) ?? null, record: m.isPR(x), sets: x.sets.map(y => row(rowFromSet({ ...y, id: "" }))) });
  return { show: () => { const top = m.top(); return { ...named(s.exercise), muscles: m.muscles(), tracks: m.tracks(), sessions: m.list().length, measure: m.measure(), measures: m.options().map(k => ({ measure: k, name: MEASURE[k].label })), label: m.label(), unit: m.units(), range: m.range(), points: m.inRange().map(point), now: m.now() ? m.value(m.now()!) ?? null : null, change: m.change() ?? null, best: top ? { value: top.value, at: top.at } : null, history: m.days().slice(-30).reverse().map(point) }; },
    acts: { measure: act({ is: one<Measure>(...Object.keys(MEASURE) as Measure[]) }, ({ is }) => m.setPicked(is)), range: act({ days: one(...RANGES.map(r => r.v)) }, ({ days }) => m.setRange(days)) } };
};
export const training = () => {
  const m = trainingModel(), inWeek = (w: string, x: string) => m.week().find(q => q.name === w)?.exercises.find(e => sameName(e.name, x)), W = { workout: str, exercise: str };
  return {
    show: () => ({ goal: m.goal ? { name: goalName(m.goal), phase: phase(m.goal) } : null, endsOn: m.end(), days: m.days(), split: m.split(), splits: Object.entries(SPLITS).map(([split, name]) => ({ split: split as Split, name })), focus: m.focus(), groups: GROUPS, rate: m.rate(), rateIs: m.word(), likely: { lo: m.likely().lo, mid: m.likely().mid, hi: m.likely().hi }, totalPct: m.total(), rates: LIFT, mainLift: (l => l ? { ...named(l.name), best: l.best, growsTo: l.best * growBy(m.rate(), m.left()) } : null)(m.lift()), sets: m.all(), mostSets: MAX_SETS * 2, top: HOLD_SETS + LIFT.max + FOCUS_SETS + SPREAD, busy: m.busy(),
      targets: m.targets().map(t => ({ group: t.group, lo: t.lo, hi: t.hi, focus: !!t.focus, planned: m.planned().get(t.group) ?? 0, now: m.now.get(t.group) ?? 0 })), week: m.week().map(w => ({ name: w.name, days: w.days, sets: m.setsIn(w), exercises: w.exercises.map(x => ({ ...named(x.name), sets: x.sets })) })) }),
    acts: { day: act({ day: int }, ({ day }) => { if (day >= 0 && day < 7) m.toggleDay(day); }), split: act({ is: one<Split>(...Object.keys(SPLITS) as Split[]) }, ({ is }) => m.setPicked(is)), focus: act({ group: one<Group>(...GROUPS) }, ({ group }) => m.toggleFocus(group)), rate: act({ to: num }, ({ to }) => m.setRate(Math.max(LIFT.min, Math.min(LIFT.max, to)))),
      sets: act({ ...W, to: int }, ({ workout: w, exercise: x, to }) => { if (inWeek(w, x)) m.setCounts(m.key(w, x), Math.min(MAX_SETS * 2, Math.max(1, to))); }), drop: act(W, ({ workout: w, exercise: x }) => m.drop(w, x)), addTo: act({ workout: str }, ({ workout: w }) => open({ name: "exercise", planned: w })), save: act(() => m.save()) },
  };
};
/** The workout in progress, for whatever a UI keeps on every page. */
export const inProgress = (w: Workout | undefined) => { if (!w) return null; const r = rest(); return { id: w.id, name: w.name, status: w.status, ...clock(w), rest: r?.workoutId === w.id ? { until: r.until, total: r.total } : null }; };
export const skipRest = () => setRest(undefined);
