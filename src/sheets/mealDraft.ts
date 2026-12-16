// The meal being written survives pushing pickers (scan, search, fridge) on top of it.
import { createStore } from "solid-js/store";
import type { Entry } from "../domain/types";
export type MealDraft = { id?: string; at: number; when: string; items: Entry[] };
export const [meal, setMeal] = createStore<MealDraft>({ at: Date.now(), when: "Now", items: [] });
export const resetMeal = (d: Partial<MealDraft> = {}) => setMeal({ id: undefined, at: Date.now(), when: "Now", items: [], ...d });
export const addItem = (e: Entry) => setMeal("items", (l) => [...l, e]);
