import { createActor } from "xstate";
import { createSignal } from "solid-js";
import { appMachine, type AppEvent, type Sheet, type View } from "./machines/app";
import { state } from "./store/store";
import { dateKey, fmtE, mealTotal, KJ } from "./domain/calc";
import type { Meal } from "./domain/types";

export const app = createActor(appMachine).start();
const [snap, setSnap] = createSignal(app.getSnapshot());
app.subscribe((s) => setSnap(s));
// Expose the actor for the screenshot loop (fixtures drive states directly).
declare global { interface Window { __app: typeof app } }
window.__app = app;

export const send = (e: AppEvent) => app.send(e);
export const view = (): View => snap().value.view;
export const date = () => snap().context.date;
export const sheets = () => snap().context.sheets;
export const open = (sheet: Sheet) => send({ type: "OPEN", sheet });
export const replace = (sheet: Sheet) => send({ type: "REPLACE", sheet });
export const back = () => send({ type: "BACK" });
export const close = () => send({ type: "CLOSE" });
export const backToEditor = () => send({ type: "BACK_TO_EDITOR" });
export const today = () => snap().context.today;

// Async callbacks may outlive a leaving sheet. Compare the actual sheet
// object so a result cannot land in a subsequently opened editor.
export function currentSheet() {
  const owner = sheets().at(-1);
  return () => !!owner && sheets().at(-1) === owner;
}

let midnight: ReturnType<typeof setTimeout>;
function syncDay() {
  const now = new Date();
  const key = dateKey(now);
  if (key !== today()) send({ type: "TODAY", date: key });
  const next = new Date(now);
  next.setHours(24, 0, 0, 25);
  clearTimeout(midnight);
  midnight = setTimeout(syncDay, next.getTime() - now.getTime());
}
syncDay();
document.addEventListener("visibilitychange", syncDay);
if (import.meta.hot) import.meta.hot.dispose(() => {
  clearTimeout(midnight);
  document.removeEventListener("visibilitychange", syncDay);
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
export const logTime = () => { const now = new Date(); if (date() === dateKey(now)) return now.getTime(); const d = new Date(date() + "T12:00"); d.setHours(now.getHours(), now.getMinutes()); return d.getTime(); };
