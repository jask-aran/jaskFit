// The whole app's navigation: the day being viewed, and at most one sheet over it.
import { createSignal } from "solid-js";
import { dateKey, addDays, uid } from "./domain/calc";
import type { Entry, Food, Meal } from "./domain/types";

export type Sheet =
  | { name: "scan" }
  | { name: "add" }
  | { name: "newFood"; barcode?: string }
  | { name: "amount"; food: Food }                     // adding a food
  | { name: "amount"; entry: Entry; meal: Meal };      // editing a logged item

export const today = () => dateKey(Date.now());
export const [day, setDay] = createSignal(today());
export const shiftDay = (n: number) => setDay((d) => addDays(d, n));
export const [sheet, setSheet] = createSignal<Sheet | null>(null);
export const close = () => setSheet(null);

// Time to log at: now on today, else the viewed day at the current clock time.
export const logTime = () => {
  const now = new Date(); if (day() === dateKey(now)) return now.getTime();
  const [y, m, d] = day().split("-").map(Number); return new Date(y, m - 1, d, now.getHours(), now.getMinutes()).getTime();
};
export { uid };
