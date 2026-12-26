import { haptic, reportSaveError, toast } from "../port";
import { createMemo, createSignal } from "solid-js";
import { emptyPlan, type Plan } from "../domain/training";
import { MAX_PLATES, PLATES, loaded, platesFor, type Load } from "../domain/plates";
import { saveSettings, state } from "../store/store";

// The unticked rows of each workout, and the rest timer, live on this device beside the log (domain/training.ts says
// why). They are scaffolding for the set you're about to do: losing them loses nothing that was logged.
const PLANS = "jf.plan.v1", REST = "jf.rest.v1", REST_DEFAULTS = "jf.restdefaults.v1";
const read = <T,>(key: string, fallback: T): T => {
  try { const v = JSON.parse(localStorage.getItem(key) ?? "null"); return v && typeof v === "object" ? v : fallback; } catch { return fallback; }
};
const write = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* best effort */ } };

const [plans, setPlans] = createSignal<Record<string, Plan>>(read(PLANS, {}));
export const planOf = (id: string): Plan => plans()[id] ?? emptyPlan();
export function changePlan(id: string, f: (p: Plan) => Plan) {
  const cur = planOf(id);
  const next = { ...plans(), [id]: f({ ex: [...cur.ex], rows: Object.fromEntries(Object.entries(cur.rows).map(([k, r]) => [k, r.map(x => ({ ...x }))])), rest: { ...cur.rest } }) };
  setPlans(next); write(PLANS, next);
}
export const seedPlan = (id: string, p: Plan) => changePlan(id, () => p);
// A finished workout keeps only its layout: the blocks in order, which set is in which, and their rest. That is what
// History and saving it as a workout need to tell a repeated exercise's blocks apart; the unticked rows go.
export function keepLayout(id: string, logged: ReadonlySet<string>) {
  changePlan(id, p => {
    const rows = Object.fromEntries(Object.entries(p.rows).map(([k, r]) => [k, r.filter(x => logged.has(x.id)).map(x => ({ id: x.id }))]).filter(([, r]) => r.length));
    return { ex: p.ex.filter(k => rows[k]), rows, rest: Object.fromEntries(Object.entries(p.rest).filter(([k]) => rows[k])) };
  });
}
// Keep only the plans of workouts that still exist, so the store doesn't grow past the log.
export function prunePlans(keep: (id: string) => boolean) {
  const cur = plans(), next = Object.fromEntries(Object.entries(cur).filter(([id]) => keep(id)));
  if (Object.keys(next).length !== Object.keys(cur).length) { setPlans(next); write(PLANS, next); }
}

// Your rest per exercise, in the log's settings, so a backup carries it. Times set before that were on this phone only:
// they still count, and go into the log with the next one you set.
const onPhone = read<Record<string, number>>(REST_DEFAULTS, {});
const lower = (r: Record<string, number>) => Object.fromEntries(Object.entries(r).map(([k, s]) => [k.trim().toLowerCase(), s]));
export const restDefaults = createMemo(() => ({ ...lower(onPhone), ...state.settings.rest }));
export function setRestDefault(exercise: string, secs: number) {
  saveSettings({ rest: { ...restDefaults(), [exercise.trim().toLowerCase()]: secs } }).then(() => { try { localStorage.removeItem(REST_DEFAULTS); } catch { /* it's in the log either way */ } }).catch(reportSaveError);
}

export function setBarDefault(exercise: string, kg: number) {
  saveSettings({ bar: { ...state.settings.bar, [exercise.trim().toLowerCase()]: kg } }).catch(reportSaveError);
}

// Which plates you made a weight with, by bar, so it's drawn as you loaded it. It only changes the picture, so it stays on this phone.
const LOADS = "jf.loads.v1", MOST = 300;
const [loads, setLoads] = createSignal<Record<string, number[]>>(read(LOADS, {}));
const isLoad = (v: unknown): v is number[] => Array.isArray(v) && v.length <= MAX_PLATES && v.every(p => (PLATES as readonly unknown[]).includes(p));
export const loadsOn = (bar: number): Load[] => Object.entries(loads()).flatMap(([k, plates]) => { const [b, kg] = k.split(":").map(Number); return b === bar && isLoad(plates) && loaded(plates, bar) === kg ? [{ kg, plates }] : []; });
export function keepLoad(bar: number, plates: number[]) {
  if (!isLoad(plates)) return;
  const side = [...plates].sort((a, b) => b - a), kg = loaded(side, bar), key = `${bar}:${kg}`, { [key]: _, ...rest } = loads(), usual = platesFor(kg, bar).side;
  // The usual plates need no remembering; the longest unused make way.
  const next = usual.join() === side.join() ? rest : Object.fromEntries([...Object.entries(rest), [key, side] as const].slice(-MOST));
  setLoads(next); write(LOADS, next);
}

export type Rest = { workoutId: string; exercise: string; until: number; total: number };
const [rest, setRestSig] = createSignal<Rest | undefined>(read<Rest | undefined>(REST, undefined));
export { rest };
let timer: ReturnType<typeof setTimeout> | undefined;
const arm = (r?: Rest) => {
  clearTimeout(timer);
  if (r && r.until > Date.now()) timer = setTimeout(() => { if (rest() !== r) return; setRest(undefined);
    // In the background, or asleep past the end, the phone's notification has already said so.
    if (document.hidden || Date.now() - r.until > 2000) return; haptic("confirm"); toast("Rest's up"); }, r.until - Date.now());
};
export function setRest(r?: Rest) { setRestSig(r); write(REST, r ?? null); arm(r); }
arm(rest());
export const nudgeRest = (sec: number) => { const r = rest(); if (r) setRest({ ...r, until: Math.max(Date.now() + 1000, r.until + sec * 1000), total: Math.max(1, r.total + sec) }); };
