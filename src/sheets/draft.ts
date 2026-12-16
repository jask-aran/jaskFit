import { createStore, reconcile } from "solid-js/store";
import { copy } from "../domain/entry";
import type { Cook, Recipe } from "../domain/types";

// A picker edits the draft belonging to the editor below it. All entry
// points initialise it here, including a direct open from the sheet stack.
type Start =
  | { kind: "blank" }
  | { kind: "recipe"; recipe: Recipe; eatNowG?: number }
  | { kind: "cook"; cook: Cook };
type Draft = Pick<Cook, "at" | "name" | "recipeId" | "ingredients"> & {
  id?: string; cookedG?: number; saveRecipe: boolean; eatNowG?: number;
};

export function makeDraft(source: Start): Draft {
  switch (source.kind) {
    case "blank": return { at: Date.now(), name: "", ingredients: [], saveRecipe: true };
    case "recipe": {
      const r = source.recipe;
      return {
        at: Date.now(), name: r.name, recipeId: r.id, ingredients: r.ingredients.map(copy),
        cookedG: r.yieldG, eatNowG: source.eatNowG, saveRecipe: false,
      };
    }
    case "cook": {
      const { id, at, name, recipeId, cookedG, ingredients } = source.cook;
      return { id, at, name, recipeId, cookedG, ingredients: ingredients.map(copy), saveRecipe: false };
    }
  }
}
export const [draft, setDraft] = createStore(makeDraft({ kind: "blank" }));
export const resetDraft = (source: Start = { kind: "blank" }) => setDraft(reconcile(makeDraft(source)));
