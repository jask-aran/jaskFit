import { createContext, createEffect, createMemo, createSignal, onCleanup, untrack, useContext } from "solid-js";
import { state as live } from "../store/session";
import * as d from "../store/derived";
import type { GoalPeriod } from "../domain/types";

/* The log as a UI reads it: what's saved, and everything worked out from it. Read only; changes go through app/ actions
   and models.

   A page that isn't in view holds still: inside a held() page these give what it last saw, and it catches up when the
   phone is next idle, or at once when it's shown. So a save costs what the page you're on costs, not what every page
   you've visited does. */
const READ = {
  events: () => live.events, foods: () => live.foods, recipes: () => live.recipes, presets: () => live.presets,
  exercises: () => live.exercises, settings: () => live.settings, loaded: () => live.loaded,
  weightTrend: d.weightTrend, energyOn: d.energyOn, trendOn: d.trendOn, catalog: d.catalog, strength: d.strength,
  expenditure: d.expenditure, burnOn: d.burnOn, budgetDays: d.budgetDays, diary: d.diary,
};
type Read = typeof READ & { date?: () => string };
const keysOf = Object.keys(READ) as (keyof typeof READ)[];
// Pages catch up one at a time, each in an idle moment of its own, so together they never make one long one.
const waiting = new Set<() => void>();
const idle = (run: () => void) => { if (typeof requestIdleCallback === "function") requestIdleCallback(run, { timeout: 1500 }); else setTimeout(run, 50); };
const nextUp = () => { const [run] = waiting; if (!run) return; waiting.delete(run); run(); if (waiting.size) setTimeout(() => idle(nextUp), 16); };
function whenIdle(run: () => void) { if (!waiting.size) idle(nextUp); waiting.add(run); return () => { waiting.delete(run); }; }

/** What a page reads while it's in view, and what it last read while it isn't. */
export function held(inView: () => boolean, date?: () => string): Read {
  const [caught, catchUp] = createSignal(0), on = createMemo(inView);
  const kept = Object.fromEntries(keysOf.map(k => [k, createMemo((): unknown => on() ? READ[k]() : (caught(), untrack(READ[k] as () => unknown)))])) as unknown as Read;
  if (date) kept.date = createMemo(() => on() ? date() : (caught(), untrack(date)));
  createEffect(() => { if (on()) return; date?.(); for (const k of keysOf) READ[k](); onCleanup(whenIdle(() => catchUp(n => n + 1))); });
  return kept;
}
/** Set around a page to have everything in it read a held() log. */
export const HeldLog = createContext<Read>();

const at = <K extends keyof typeof READ>(k: K) => (useContext(HeldLog) ?? READ)[k];
export const state: typeof live = Object.freeze({
  get events() { return at("events")(); }, get foods() { return at("foods")(); }, get recipes() { return at("recipes")(); }, get presets() { return at("presets")(); },
  get exercises() { return at("exercises")(); }, get settings() { return at("settings")(); }, get loaded() { return at("loaded")(); },
});
export const weightTrend = () => at("weightTrend")(), energyOn = () => at("energyOn")(), trendOn = () => at("trendOn")(), catalog = () => at("catalog")(), strength = () => at("strength")(),
  expenditure = () => at("expenditure")(), burnOn = () => at("burnOn")(), budgetDays = () => at("budgetDays")(), diary = () => at("diary")();
// These two read the log themselves; the diary changes whenever any of it does.
const asOf = <T>(run: () => T) => { const page = useContext(HeldLog); if (!page) return run(); page.diary(); page.weightTrend(); return untrack(run); };
export const activeGoal = (day?: string) => asOf(() => d.activeGoal(day));
export const goalEnd = (g: GoalPeriod) => asOf(() => d.goalEnd(g));
export { storeStatus } from "../store/session";
export type { ExpenditureDay } from "../store/derived";
export { estimateWith } from "../store/derived";
