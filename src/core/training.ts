import { createMemo, createSignal, mapArray } from "solid-js";
import { barFor } from "../domain/plates";
import { EQUIPS, PARTS, equipLabel, partLabel, sameName, type Equip, type Part } from "../domain/exercises";
import { blockName, exerciseOrder, fmtPair, isCardio, previousFor, restFor, rowFromSet, rowsFor, sameBlock, working, type PlanRow } from "../domain/training";
import { FOCUS_SETS, GROUPS, HOLD_SETS, MAX_SETS, SPLITS, SPREAD, type Group, type Split } from "../domain/program";
import { LIFT, goalName, growBy, phase } from "../app/goals";
import { activeDuration } from "../domain/workout";
import { musclesOf, patternOf, type Movement } from "../domain/catalog";
import type { Session } from "../domain/progress";
import type { Workout } from "../domain/types";
import type { Sheet } from "../machines/app";
import { catalog, state } from "../app/log";
import { open } from "../app/nav";
import { addExercises, figureOf } from "../app/names";
import { nextSet } from "../app/nextSet";
import { current } from "../app/start";
import { keepLoad, loadsOn, planOf, rest, restDefaults, setRest } from "../app/plan";
import { exerciseModel } from "../app/models/exercise";
import { MEASURE, RANGES, exercisePageModel, type Measure } from "../app/models/exercisePage";
import { movementPageModel } from "../app/models/movement";
import { GEAR, GRIPS, TRACKS, newExerciseModel, type Tracks } from "../app/models/newExercise";
import { trainingModel } from "../app/models/training";
import { templateModel } from "../app/models/template";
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
      strength: m.lifts().map(l => ({ ...named(l.name), hold: l.held, unit: l.unit, now: l.now, points: l.pts, change: l.change ?? null })), history: past().map(x => ({ ...x, did: x.did.map(d => ({ ...d, pr: !!m.prMap().get(x.id)?.has(d.move) })), template: state.presets.some(p => sameName(p.name, x.name)) })) }; },
    acts: { start: act({ template: maybe(str) }, ({ template }) => { const p = template ? preset(template) : undefined; return p ? m.again(p) : m.go(); }), again: act({ workout: str }, ({ workout }) => { const w = was(workout); return w && m.again(w); }),
      saveAsTemplate: act({ workout: str }, ({ workout }) => { const w = was(workout); if (w) saveTemplate(w); }), deleteTemplate: act({ template: str }, ({ template }) => { const p = preset(template); return p && m.dropPreset(p); }) },
  };
};
const row = ({ id, ...r }: PlanRow) => ({ kg: r.kg ?? null, reps: r.reps ?? null, min: r.min ?? null, km: r.km ?? null });
/** The exercises of a workout or a template with their sets, and everything that changes them. */
const laidOut = (m: ReturnType<typeof workoutModel>, id: string) => {
  const rowIn = (block: string, set: string) => { const all = m.rowsOf(block), i = all.findIndex(r => r.id === set); return i < 0 ? undefined : { i, r: all[i] }; }, M = maybe(num);
  // Last time's sets, which typing into this one never changes.
  const before = createMemo(() => { const x = m.w(); return new Map(x ? m.order().map(key => [key, previousFor(state.events, blockName(key), x.at)]) : []); });
  // The bar it's loaded on, or null where there are no plates.
  const barOf = (name: string) => { const { tracks, equipment } = catalog().variant(name).variant; return tracks === "load" ? state.settings.bar?.[name.trim().toLowerCase()] ?? barFor(name, equipment) : null; };
  return {
    rowIn,
    blocks: (x: Workout) => m.order().map(key => { const name = blockName(key), prev = before().get(key), tracks = catalog().variant(name).variant.tracks; let work = 0;
      return { id: key, ...named(name), tracks, cardio: isCardio(name, x.sets) || tracks === "distance", restSecs: restFor(m.plan(), key, restDefaults()), records: m.prs().find(p => sameName(p.exercise, name))?.kinds ?? [], bar: barOf(name), loads: loadsOn(barOf(name) ?? -1),
        split: m.split(key), sets: m.rowsOf(key).map((r, i) => ({ id: r.id, label: r.warm ? "W" : String(++work), warm: !!r.warm, kind: r.type ?? null, done: m.logged().has(r.id), ready: m.ready(key, r, prev?.[i]), ...row(r), before: prev?.[i] ? { ...row(rowFromSet(prev[i])), reads: fmtPair(prev[i], tracks) } : null })) }; }),
    acts: {
      set: act({ block: str, set: str, kg: M, reps: M, min: M, km: M, warm: maybe(bool), kind: maybe(one("drop", "failure")) }, ({ block, set, kind, ...v }) => { const f = rowIn(block, set); if (!f) return;
        m.change(block, f.r, { ...Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, x ?? undefined])), ...(kind === undefined ? {} : { type: kind ?? undefined }) }); return m.commit(block, set); }),
      addSet: act({ block: str }, ({ block }) => m.addSet(block)), removeSet: act({ block: str, set: str }, ({ block, set }) => { const f = rowIn(block, set); return f && m.removeRow(block, f.r); }), moveSet: act({ block: str, from: int, to: int }, ({ block, from, to }) => m.moveSet(block, from, to)),
      addExercises: act({ names: list(str) }, ({ names }) => addExercises(id, names)), removeExercise: act({ block: str }, ({ block }) => m.removeExercise(block)), moveExercise: act({ block: str, to: int }, ({ block, to }) => { if (m.order().some(n => sameBlock(n, block))) m.moveExercise(block, to); }),
      bar: act({ block: str, kg: num }, ({ block, kg }) => m.setBar(block, Math.min(100, Math.max(0, kg)))),
      load: act({ block: str, plates: list(num) }, ({ block, plates }) => { const bar = barOf(blockName(block)); if (bar !== null) keepLoad(bar, plates); }),
      restAfter: act({ block: str, secs: int }, ({ block, secs }) => m.setRestFor(block, Math.max(0, secs))),
    },
  };
};
export const workout = (s: Of<"workout">) => {
  const m = workoutModel(s), at = laidOut(m, s.workoutId);
  return {
    show: () => { const x = m.w(); if (!x) return null; const r = rest();
      return { id: x.id, name: x.name, at: x.at, status: x.status, ...clock(x), sets: m.counts(), saved: m.saved(), next: (n => n ? { block: n.block, id: n.row.id, move: n.move, set: n.set, of: n.of, ready: !!n.load } : null)(m.live() ? m.next() : undefined),
        rest: m.live() && r?.workoutId === x.id ? { until: r.until, total: r.total, block: r.exercise } : null, recent: m.recent().map(e => named(e.name)),
        blocks: at.blocks(x) }; },
    acts: {
      tick: act({ block: str, set: str }, ({ block, set }) => { const f = at.rowIn(block, set); return f && m.toggle(block, f.r, f.i); }),
      ...at.acts, rest: act({ secs: int }, ({ secs }) => m.restNow(secs)), nudgeRest: act({ secs: int }, ({ secs }) => m.nudge(secs)), skipRest: act(() => m.skipRest()),
      pause: act(() => m.pauseResume()), finish: act(() => m.finish()), discard: act(() => m.discard()), saveAsTemplate: act(() => { const x = m.w(); if (x) saveTemplate(x); }), again: act(() => m.doAgain()), delete: act(() => m.remove()),
    },
  };
};
/** A template being made or changed: a workout's exercises and sets, with nothing to tick. id: null until it's saved. */
export const template = (s: Of<"template">) => {
  const m = templateModel(s), at = laidOut(m.edit, m.key);
  return { show: () => { const x = m.edit.w(); return { id: m.existing()?.id ?? null, draft: m.key, name: m.name(), changed: m.changed(), canSave: m.ok(), canStart: !current(), recent: m.edit.recent().map(e => named(e.name)), blocks: x ? at.blocks(x) : [] }; },
    acts: { ...at.acts, name: act({ text: str }, ({ text }) => m.rename(text)), add: act(() => open({ name: "exercise", workoutId: m.key })), save: act(() => m.save()), start: act(() => m.start()), duplicate: act(() => m.duplicate()), delete: act(() => m.drop()), leave: act(() => m.leave()) } };
};
export const exercise = (s: Of<"exercise">) => {
  const m = exerciseModel(s), [opened, setOpened] = createSignal<string>();
  const row = (v: Movement["variants"][number], last: boolean) => ({ ...named(v.name), gear: v.gear ?? equipLabel(v.equipment), grip: v.grip ?? null, last: last ? m.last(v.name) : null }), tick = <T extends { exercise: string }>(x: T) => ({ ...x, picked: m.isPicked(x.exercise) });
  // Read from the log once; only what's ticked changes as you pick. A movement's variants come once it's opened, or once
  // something is searched for; one with a single variant is that variant.
  const recent = createMemo(() => m.recentShown().map(n => ({ ...named(n), last: m.browse() ? m.last(n) : null })));
  const parts = createMemo(() => PARTS.map(p => ({ id: p.v, name: p.label, movements: catalog().movements.filter(x => x.region === p.v && x.variants.some(m.fits)).map(x => { const vs = x.variants.filter(m.fits), open = vs.length > 1 && (opened() === x.id || !!m.q());
    return { id: x.id, name: x.name, pattern: x.pattern ?? null, figure: x.variants.map(v => figureOf(v.name)).find(f => f) ?? null, count: vs.length, only: vs.length === 1 ? row(vs[0], m.browse()) : null, variants: open ? vs.map(v => row(v, true)) : null }; }) })).filter(p => p.movements.length));
  return {
    show: () => ({ browsing: m.browse(), done: m.recent().length, into: m.browse() ? null : m.to(), search: m.q(), gear: m.equip(), gears: EQUIPS.map(e => ({ gear: e, name: equipLabel(e) })), canCreate: m.typed() && !m.known() ? m.typed() : null, picked: m.picked(), recent: recent().map(tick),
      parts: parts().map(p => ({ ...p, movements: p.movements.map(x => ({ ...x, only: x.only && tick(x.only), variants: x.variants?.map(tick) ?? null })) })) }),
    acts: { search: act({ text: str }, ({ text }) => m.setQ(text)), gear: act({ is: one<Equip | "all">("all", ...EQUIPS) }, ({ is }) => m.setEquip(is)), openMovement: act({ id: maybe(str) }, ({ id }) => setOpened(orUndefined(id))), pick: act({ exercise: str }, ({ exercise: n }) => m.pick(n)), add: act(() => m.add()), create: act({ variantOf: maybe(str) }, ({ variantOf }) => m.make(orUndefined(variantOf))) },
  };
};
export const newExercise = (s: Of<"newExercise">) => {
  const m = newExerciseModel(s);
  return { show: () => ({ name: m.name(), full: m.full(), into: s.workoutId ? m.w()?.name ?? "workout" : null, taken: !!m.clean() && m.taken(), canSave: !!m.clean() && !m.taken() && !m.busy(), variantOf: m.of() ?? null, near: m.near().map(x => x.name), part: m.part(), parts: PARTS.map(p => ({ part: p.v, name: p.label })), pattern: patternOf(m.full(), m.part()) ?? null, gear: m.gear(), gears: GEAR.map(g => g.label), grip: m.grip() ?? null, grips: GRIPS,
      tracks: m.tracking(), tracksAre: TRACKS.map(([tracks, name]) => ({ tracks, name })), oneSide: m.uni(), muscles: m.worked(), musclesListed: m.listed() }),
    acts: { name: act({ text: str }, ({ text }) => m.setName(text)), variantOf: act({ movement: maybe(str) }, ({ movement }) => m.variantOf(orUndefined(movement))), part: act({ is: one<Part>(...PARTS.map(p => p.v)) }, ({ is }) => m.works(is)), gear: act({ is: one(...GEAR.map(g => g.label)) }, ({ is }) => m.setGear(is)), grip: act({ is: maybe(str) }, ({ is }) => m.setGrip(orUndefined(is))),
      tracks: act({ is: one<Tracks>(...TRACKS.map(t => t[0])) }, ({ is }) => m.setTracks(is)), oneSide: act({ on: bool }, ({ on }) => m.setUni(on)), muscles: act({ are: list(str) }, ({ are }) => m.setMuscles(are)), save: act(() => m.save()) } };
};
export const movement = (s: Of<"movement">) => { const m = movementPageModel(s);
  return { show: () => ({ name: m.m().name, part: partLabel(m.m().region), pattern: m.m().pattern ?? null, muscles: musclesOf(m.m()), sessions: m.total(),
      // The drawing is of the variant you came from, or the first that has one.
      figure: [s.exercise, ...m.m().variants.map(v => v.name)].map(figureOf).find(f => f) ?? null,
      variants: m.rows().map(r => ({ id: r.v.name, ...named(r.v.name), gear: r.v.gear ?? equipLabel(r.v.equipment), grip: r.v.grip ?? null, sessions: r.n, best: r.best ?? null, points: r.pts, last: r.last ? { ...row(rowFromSet({ ...r.last, id: "" })), reads: fmtPair(r.last, r.v.tracks) } : null, record: r.pr })) }), acts: {} }; };
export const exercisePage = (s: Of<"exercisePage">) => {
  const m = exercisePageModel(s), point = (x: Session) => ({ at: x.at, value: m.value(x) ?? null, record: m.isPR(x) });
  return { show: () => { const top = m.top(), now = m.now(); return { ...named(s.exercise), muscles: m.muscles(), tracks: m.tracks(), measure: m.measure(), measures: m.options().map(k => ({ measure: k, name: MEASURE[k].label })), label: m.label(), unit: m.units(), places: MEASURE[m.measure()].dp, range: m.range(), points: m.inRange().map(point), now: now ? { value: m.value(now)!, at: now.at } : null, change: m.change() ?? null, best: top ? { value: top.value, at: top.at } : null,
      repMaxes: m.held() ? [] : m.rec().repMaxes.map(r => ({ reps: r.reps, kg: r.value, at: r.at })),
      // Every session, the latest first, without its warm-ups.
      history: [...m.days()].reverse().map(x => ({ ...point(x), workout: x.workoutId, sets: x.sets.filter(y => y.kind === "cardio" || !y.warmup).map(y => ({ ...row(rowFromSet({ ...y, id: "" })), reads: fmtPair(y, m.tracks()) })) })) }; },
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
export const inProgress = (w: Workout | undefined) => { if (!w) return null; const r = rest(), plan = planOf(w.id), next = nextSet(w, plan);
  return { id: w.id, name: w.name, status: w.status, ...clock(w), sets: { done: w.sets.length, all: exerciseOrder(w, plan).reduce((n, k) => n + rowsFor(w, plan, k).length, 0) }, next: next ? { move: next.move, set: next.set, of: next.of } : null, rest: r?.workoutId === w.id ? { until: r.until, total: r.total } : null }; };
export const skipRest = () => setRest(undefined);
