import { uid } from "../domain/id";
import { grams, type CookPlan } from "../domain/fridge";
import type { MealAt } from "../domain/meals";
import { cloneEntry } from "../domain/entry";
import type { Cook, Recipe } from "../domain/types";

// A picker edits the draft belonging to the editor below it. All entry
// points initialise it here, including a direct open from the sheet stack.
export type Start =
  | { kind: "blank"; serves?: number }
  | { kind: "recipe"; recipe: Recipe; eatNowG?: number }
  | { kind: "cook"; cook: Cook };
type Draft = Pick<Cook, "at" | "name" | "recipeId" | "ingredients"> & {
  id?: string; cookedG?: number; serves?: number; saveRecipe: boolean; eatNowG?: number;
};

export function makeDraft(source: Start): Draft {
  switch (source.kind) {
    case "blank": return { at: Date.now(), name: "", ingredients: [], saveRecipe: true, serves: source.serves };
    case "recipe": {
      const r = source.recipe;
      return {
        at: Date.now(), name: r.name, recipeId: r.id, ingredients: r.ingredients.map(cloneEntry),
        cookedG: r.yieldG, serves: r.serves, eatNowG: source.eatNowG, saveRecipe: false,
      };
    }
    case "cook": {
      const { id, at, name, recipeId, cookedG, serves, ingredients } = source.cook;
      return { id, at, name, recipeId, cookedG, serves, ingredients: ingredients.map(cloneEntry), saveRecipe: false };
    }
  }
}

export function canFinishCook(draft: Draft, taken = 0) {
  const { cookedG, ingredients, eatNowG = 0 } = draft;
  return !!draft.name.trim() && ingredients.length > 0 &&
    ingredients.every(i => Number.isFinite(i.amt) && i.amt > 0) &&
    cookedG !== undefined && Number.isFinite(cookedG) && cookedG > 0 &&
    Number.isFinite(eatNowG) && eatNowG >= 0 && grams(cookedG - taken - eatNowG) >= 0;
}

// An editor owns its ids. Retrying a partial hosted save never allocates
// another recipe, pot, meal or portion.
export function createCookPlan() {
  const potId = uid(), templateId = uid(), mealId = uid(), portionId = uid();
  return (draft: Draft, source?: Recipe, at?: MealAt): CookPlan => {
    if (!canFinishCook(draft) || !draft.cookedG) throw new Error("Incomplete cook");
    const recipeId = draft.recipeId ?? (draft.saveRecipe ? templateId : undefined);
    const cook: Cook = {
      id: draft.id ?? potId, at: draft.at, kind: "cook", name: draft.name.trim(),
      recipeId, ingredients: draft.ingredients.map(cloneEntry), cookedG: draft.cookedG,
      ...(draft.serves ? { serves: draft.serves } : {}),
    };
    const template: Recipe | undefined = draft.saveRecipe && recipeId ? {
      ...source, id: recipeId, name: cook.name, ingredients: cook.ingredients.map(cloneEntry), yieldG: cook.cookedG,
      ...(draft.serves ? { serves: draft.serves } : {}),
    } : undefined;
    if (!draft.eatNowG) return { cook, template };
    if (draft.id || !at) throw new Error("Choose a meal for this portion");
    return { cook, template, portion: { at: { ...at }, grams: draft.eatNowG, mealId, itemId: portionId } };
  };
}
