import { createStore } from "solid-js/store";
import type { Entry, Meal } from "../domain/types";

// A draft needn't have an id yet. Its time determines the meal band.
type MealDraft = Pick<Meal, "at" | "items"> & { id?: string };
export const [meal, setMeal] = createStore<MealDraft>({ at: Date.now(), items: [] });
export const resetMeal = (value: MealDraft) => setMeal({ id: undefined, ...value });
export const addItem = (entry: Entry) => setMeal("items", items => [...items, entry]);
