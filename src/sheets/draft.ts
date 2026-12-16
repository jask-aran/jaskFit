// The cook (or recipe) being built survives pushing search/scan sheets on top of it.
import { createStore } from "solid-js/store";
import type { Entry } from "../domain/types";
export type Draft = { id?: string; at: number; name: string; recipeId?: string; ingredients: Entry[]; cookedG?: number; saveRecipe: boolean; eatNowG?: number };
export const [draft, setDraft] = createStore<Draft>({ at: Date.now(), name: "", ingredients: [], saveRecipe: true });
export const resetDraft = (d: Partial<Draft> = {}) => setDraft({ id: undefined, at: Date.now(), name: "", recipeId: undefined, ingredients: [], cookedG: undefined, saveRecipe: true, eatNowG: undefined, ...d });
