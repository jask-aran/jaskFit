import { createMemo } from "solid-js";
import { workouts } from "../../domain/workout";
import { activeGoal, catalog, state } from "../log";
import { type Preset, type Workout } from "../../domain/types";
import { sameName } from "../../domain/exercises";
import { byDay, doneExercises, lately, prCount, sessions } from "../../domain/progress";
import { dueIn } from "../../domain/quick";
import { open, today } from "../nav";
import { addDays, dateKey } from "../../domain/calendar";
import { parseKey } from "../../domain/calc";
import { twoPart } from "../names";
import { fmtNum, presetFrom, working } from "../../domain/training";
import { begin, current } from "../start";
import { haptic, reportSaveError, sure, toast } from "../../port";
import { deletePreset, putPreset } from "../../store/store";
import { planOf } from "../plan";
import { uid } from "../../domain/id";

export const WEEKDAY = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const save = (w: Workout) => {
  const same = state.presets.find(p => sameName(p.name, w.name));
  putPreset({ ...presetFrom(w, planOf(w.id), same?.id ?? uid()), ...(same?.days ? { days: same.days } : {}), ...(same?.plan ? { plan: true as const } : {}) }).then(() => toast(same ? `Updated ${w.name}` : `Saved ${w.name}`)).catch(reportSaveError);
};

export function workoutsModel() {
  const done = createMemo(() => workouts(state.events).filter((w): w is Extract<Workout, { status: "completed" }> => w.status === "completed").sort((a, b) => b.at - a.at));
  const lastOf = (name: string) => done().find(w => sameName(w.name, name));
  const prMap = createMemo(() => new Map(done().map(w => [w.id, prCount(state.events, w)])));
  const planDays = createMemo(() => state.presets.flatMap(p => p.days ?? []));
  const due = (p: Preset) => dueIn(p, today());
  const when = (p: Preset) => p.days?.length ? due(p) ? p.days.map(d => WEEKDAY[d]).join(", ") : "Today" : "";
  const week = createMemo(() => { const t = today(), first = addDays(t, -((parseKey(t).getDay() + 6) % 7)); return ["M", "T", "W", "T", "F", "S", "S"].map((d, i) => { const k = addDays(first, i); return { d, plan: planDays().includes(i), n: done().filter(w => dateKey(w.at) === k).length }; }); });
  const planned = () => state.settings.training?.days.length ?? activeGoal(today())?.sessionsPerWeek;
  // The next one due first, then the one you've left longest.
  const templates = createMemo(() => [...state.presets].sort((a, b) => due(a) - due(b) || (lastOf(a.name)?.at ?? 0) - (lastOf(b.name)?.at ?? 0) || a.name.localeCompare(b.name)));
  // What was done, as sets of each exercise in order: "3 × Bench press".
  const moves = (xs: { name: string; sets: number }[]) => { const m = new Map<string, number>(); for (const x of xs) { const k = twoPart(x.name).move; m.set(k, (m.get(k) ?? 0) + x.sets); } return [...m].map(([k, n]) => `${n} × ${k}`).join(", "); };
  const did = (w: Workout) => moves(working(w).map(s => ({ name: s.exercise, sets: 1 })));
  const go = () => { const w = current(); haptic("confirm"); if (w) open({ name: "workout", workoutId: w.id }); else begin(); };
  const again = (from: Preset | Workout) => { haptic("confirm"); begin(from); };
  const presetMenu = (p: Preset) => [{ label: "Start", run: () => again(p) }, { label: "Delete", danger: true, run: () => { void dropPreset(p); } }];
  const dropPreset = (p: Preset) => sure(`Delete the ${p.name} template?`, "Delete").then(yes => yes ? deletePreset(p.id).then(() => toast(`Deleted ${p.name}`, () => putPreset(p))) : undefined).catch(reportSaveError);
  const lifts = createMemo(() => doneExercises(state.events).slice(0, 6).flatMap(x => { const l = lately(byDay(sessions(state.events, x.name))); return l ? [{ name: x.name, held: catalog().variant(x.name).variant.tracks === "time", ...l }] : []; }));
  const num = (v: number, unit: string) => fmtNum(unit === "km" ? Math.round(v * 10) / 10 : Math.round(v)), over = (d: number) => d < 14 ? `${d} days` : `${Math.round(d / 7)} wk`;
  return { done, lastOf, prMap, when, week, planned, templates, moves, did, go, again, presetMenu, lifts, num, over, dropPreset };
}
