// The meal being written survives pushing pickers (scan, search, kitchen, quick add) on top of it.
import { createStore } from "solid-js/store";
import type { MealItem, ItemRef, Macros } from "../domain/types";
import { uid } from "../domain/calc";
export type MealDraft = { id?: string; at: number; when: string; name: string; items: MealItem[] };
export const [meal, setMeal] = createStore<MealDraft>({ at: Date.now(), when: "Now", name: "", items: [] });
export const resetMeal = (d: Partial<MealDraft> = {}) => setMeal({ id: undefined, at: Date.now(), when: "Now", name: "", items: [], ...d });
export const addItem = (it: { name: string; g: number; per100: Macros; ref?: ItemRef; serving?: string }) => setMeal("items", (l) => [...l, { id: uid(), ...it }]);
