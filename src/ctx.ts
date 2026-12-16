import { createActor } from "xstate";
import { createSignal } from "solid-js";
import { appMachine, type AppEvent, type Sheet } from "./machines/app";
import { state } from "./store/store";
import { dateKey, fmtE, mealTotal, KJ } from "./domain/calc";
import type { Meal } from "./domain/types";

export const app = createActor(appMachine).start();
const [snap, setSnap] = createSignal(app.getSnapshot());
app.subscribe((s) => setSnap(s));
// Expose the actor for the screenshot loop (fixtures drive states directly).
(window as any).__app = app;

export const send = (e: AppEvent) => app.send(e);
export const view = () => (snap().value as any).view as "day" | "week" | "month" | "fridge" | "recipes" | "trends" | "settings";
export const date = () => snap().context.date;
export const sheets = () => snap().context.sheets;
export const open = (sheet: Sheet) => send({ type: "OPEN", sheet });
export const replace = (sheet: Sheet) => send({ type: "REPLACE", sheet });
export const back = () => send({ type: "BACK" });
export const close = () => send({ type: "CLOSE" });
// Return to the open meal or cook editor, however many pickers sit on top of it.
export const backToEditor = () => { while (sheets().length && !["meal", "cook", "recipe"].includes(sheets()[sheets().length - 1].name)) back(); };
// Today, kept current: checked every minute and when the app comes back. If you were looking at today when the date
// rolls over, you move with it.
const [todayKey, setToday] = createSignal(dateKey(Date.now()));
const tick = () => { const t = dateKey(Date.now()), was = todayKey(); if (t === was) return; setToday(t); if (date() === was) send({ type: "DATE", date: t }); };
setInterval(tick, 60_000); document.addEventListener("visibilitychange", tick);
export const today = todayKey;
export const E = (kcal: number) => fmtE(kcal, state.settings.unit);
export const unit = () => state.settings.unit;
// Energy in the display unit, as a number (for inputs, ticks and per-gram figures); fromU reads one back to kcal.
// Everything stored is kcal; only these and E() know about kJ.
export const toU = (kcal: number) => state.settings.unit === "kJ" ? kcal * KJ : kcal;
export const fromU = (v: number) => state.settings.unit === "kJ" ? v / KJ : v;
export const mealKcal = (m: Meal) => mealTotal(m).kcal;
// Time to log at: now if viewing today, else the viewed day at the current clock time.
export const logTime = () => { const now = new Date(); if (date() === dateKey(now)) return now.getTime(); const d = new Date(date() + "T12:00"); d.setHours(now.getHours(), now.getMinutes()); return d.getTime(); };
