import { createSignal } from "solid-js";
import { haptic } from "@/components/ui/haptics";
import { emptyPlan, type Plan } from "../domain/training";
import { toast } from "../ui/kit";

// The unticked rows of each workout, and the rest timer, live on this device beside the log (domain/training.ts says
// why). They are scaffolding for the set you're about to do: losing them loses nothing that was logged.
const PLANS = "jf.plan.v1", REST = "jf.rest.v1";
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
// Keep only the plans of workouts that still exist and aren't finished, so the store doesn't grow.
export function prunePlans(keep: (id: string) => boolean) {
  const cur = plans(), next = Object.fromEntries(Object.entries(cur).filter(([id]) => keep(id)));
  if (Object.keys(next).length !== Object.keys(cur).length) { setPlans(next); write(PLANS, next); }
}

export type Rest = { workoutId: string; exercise: string; until: number; total: number };
const [rest, setRestSig] = createSignal<Rest | undefined>(read<Rest | undefined>(REST, undefined));
export { rest };
let timer: ReturnType<typeof setTimeout> | undefined;
const arm = (r?: Rest) => {
  clearTimeout(timer);
  if (r && r.until > Date.now()) timer = setTimeout(() => { if (rest() === r) { setRest(undefined); haptic("confirm"); toast("Rest's up"); } }, r.until - Date.now());
};
export function setRest(r?: Rest) { setRestSig(r); write(REST, r ?? null); arm(r); }
arm(rest());
export const nudgeRest = (sec: number) => { const r = rest(); if (r) setRest({ ...r, until: Math.max(Date.now() + 1000, r.until + sec * 1000), total: Math.max(1, r.total + sec) }); };
