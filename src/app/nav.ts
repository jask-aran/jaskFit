import { HeldLog } from "./log";
import { createActor } from "xstate";
import { createMemo, createRoot, createSignal, useContext } from "solid-js";
import { appMachine, type AppEvent, type Sheet, type View } from "../machines/app";
import { state } from "../store/store";
import { atHour, dateKey, fmtE, mealTotal, KJ } from "../domain/calc";
import type { Meal } from "../domain/types";

export const app = createActor(appMachine).start();
const [snap, setSnap] = createSignal(app.getSnapshot());
app.subscribe((s) => setSnap(s));
// Expose the actor for the screenshot loop (fixtures drive states directly).
declare global { interface Window { __app: typeof app } }
if (typeof window !== "undefined") window.__app = app;

let beforeSettings: View = "day";
export const send = (e: AppEvent) => {
  if (e.type === "VIEW" && e.view === "settings" && app.getSnapshot().value.view !== "settings") {
    beforeSettings = app.getSnapshot().value.view;
  }
  app.send(e);
};
export const backFromSettings = () => send({ type: "VIEW", view: beforeSettings });
// One memo each: the snapshot is new after every event, and a reader of the day has no business re-running because a
// screen opened (every hidden tab reads the day).
const { view, dayInView, sheets, today } = createRoot(() => ({
  view: createMemo((): View => snap().value.view),
  dayInView: createMemo(() => snap().context.date),
  sheets: createMemo(() => snap().context.sheets),
  today: createMemo(() => snap().context.today),
}));
export { view, dayInView, sheets, today };
/** What an ingredient goes into, when it has no name yet. */
export const building = () => sheets().filter(s => s.name === "cook" || s.name === "recipe").at(-1)?.name === "cook" ? "the pot" : "the recipe";
/** The day in view, or for a page that's hidden the day it last showed (log.ts). */
export const date = () => (useContext(HeldLog)?.date ?? dayInView)();
export const open = (sheet: Sheet) => send({ type: "OPEN", sheet });
export const replace = (sheet: Sheet) => send({ type: "REPLACE", sheet });
export const back = () => send({ type: "BACK" });
export const close = () => send({ type: "CLOSE" });
export const backToEditor = () => send({ type: "BACK_TO_EDITOR" });

let midnight: ReturnType<typeof setTimeout>;
function syncDay() {
  const now = new Date();
  const key = dateKey(now);
  if (key !== today()) send({ type: "TODAY", date: key });
  const next = new Date(now);
  next.setHours(24, 0, 0, 25);
  clearTimeout(midnight);
  midnight = setTimeout(syncDay, next.getTime() - now.getTime());
  // Nothing to wait up for outside a page.
  (midnight as { unref?: () => void }).unref?.();
}
syncDay();
const page = typeof document === "undefined" ? undefined : document;
page?.addEventListener("visibilitychange", syncDay);
if (import.meta.hot) import.meta.hot.dispose(() => {
  clearTimeout(midnight);
  page?.removeEventListener("visibilitychange", syncDay);
  app.stop();
});

export const E = (kcal: number) => fmtE(kcal, state.settings.unit);
export const unit = () => state.settings.unit;
// Energy in the display unit, as a number (for inputs, ticks and per-gram figures); fromU reads one back to kcal.
// Everything stored is kcal; only these and E() know about kJ.
export const toU = (kcal: number) => state.settings.unit === "kJ" ? kcal * KJ : kcal;
export const fromU = (v: number) => state.settings.unit === "kJ" ? v / KJ : v;
export const mealKcal = (m: Meal) => mealTotal(m).kcal;
// Time to log at: now if viewing today, else the viewed day at the current clock time.
export function logTime() {
  const now = new Date();
  return date() === dateKey(now) ? now.getTime() : atHour(date(), now.getHours() + now.getMinutes() / 60);
}
