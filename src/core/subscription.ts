import { access, badge, busy, manageSubscription, pending, plans, restore, subscribe } from "../app/subscription";
import { diary, strength, weightTrend } from "../app/log";
import { today } from "../app/nav";
import { addDays } from "../domain/calc";
import { act, str } from "./contract";

const DAYS = 14;
const share = (n: number, of: number) => of ? Math.round(n / of * 1000) / 1000 : 0;
// A line's shape from 0 to 1, without its figures: those are what Pro is for.
const shape = (v: number[]) => { const lo = Math.min(...v), hi = Math.max(...v); return v.length > 1 ? v.map(n => hi > lo ? share(n - lo, hi - lo) : 0.5) : []; };
/** The shape of your own log, one for each thing Trends shows. Empty where there's nothing to draw yet. */
const shapes = () => { const days = diary().range(addDays(today(), 1 - DAYS), DAYS), most = Math.max(...days.map(d => d.total.kcal)), sum = (k: "p" | "c" | "f") => days.reduce((n, d) => n + d.total[k] * (k === "f" ? 9 : 4), 0), all = sum("p") + sum("c") + sum("f");
  return { weight: shape(weightTrend().slice(-30).map(w => w.trend)), eaten: most ? days.map(d => share(d.total.kcal, most)) : [], macros: all ? { p: share(sum("p"), all), c: share(sum("c"), all), f: share(sum("f"), all) } : null,
    strength: shape(strength().slice(-12).map(w => w.index)), logged: days.map(d => d.meals.length > 0) }; };

/** jaskFit Pro, the subscription with Trends in it: whether that's open and until when (ms), what it costs, and its actions. pending: paid for, but
    Google is still waiting on the money. preview: for the page that sells it, with the shapes of what's inside. */
export const subscription = (preview = false) => ({
  show: () => { const a = access(); return { is: a.is, until: "until" in a ? a.until : null, daysLeft: badge()?.days ?? null, plans: plans().map(p => ({ id: p.id, price: p.price, period: p.period })), pending: pending(), busy: busy(), shapes: preview ? shapes() : null }; },
  acts: { subscribe: act({ plan: str }, ({ plan }) => subscribe(plan)), restore: act(() => restore()), manage: act(() => manageSubscription()) },
});
