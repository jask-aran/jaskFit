import { dateKey } from "../domain/calendar";
import { readEvent, readFood, readRecipe } from "../domain/codec";
import { fromCook } from "../domain/entry";
import { cookRemaining, reconciliationEvents, type CookPlan, type Disposition } from "../domain/fridge";
import { identifier, sameJson } from "../domain/parse";
import type { Cook, Food, Recipe } from "../domain/types";
import { checkRevision, type Expected } from "./events";
import { prepareMealAddition } from "./meals";
import { transact } from "./session";

export async function putFood(food: Food, original?: Expected<Food>) {
  const next = readFood(food);
  const expected = original && original !== "absent" ? readFood(original) : original;
  await transact(current => {
    checkRevision(current.foods, next.id, expected, "food");
    const old = current.foods.find(f => f.id === next.id);
    if (next.barcode && old?.barcode !== next.barcode && current.foods.some(f => f.barcode === next.barcode)) {
      throw new Error("This barcode already belongs to a saved food");
    }
    return { changes: { foods: [next] }, result: undefined };
  });
}
// Recheck at the head of the write queue, in case sync or another scan
// saved a correction between a lookup and the decision to add it.
export async function saveScannedFood(food: Food) {
  const next = readFood(food);
  return transact(current => {
    const saved = current.foods.find(f => f.id === next.id || (!!next.barcode && f.barcode === next.barcode));
    return saved ? { changes: {}, result: saved } : { changes: { foods: [next] }, result: next };
  });
}
export async function deleteFood(id: string, original?: Food) {
  const key = identifier(id), expected = original && readFood(original);
  await transact(current => {
    checkRevision(current.foods, key, expected, "food");
    return { changes: { deleteFoods: [key] }, result: undefined };
  });
}
export async function putRecipe(recipe: Recipe, original?: Expected<Recipe>) {
  const next = readRecipe(recipe);
  const expected = original && original !== "absent" ? readRecipe(original) : original;
  await transact(current => {
    checkRevision(current.recipes, next.id, expected, "recipe");
    return { changes: { recipes: [next] }, result: undefined };
  });
}
export async function deleteRecipe(id: string, original?: Recipe) {
  const key = identifier(id), expected = original && readRecipe(original);
  await transact(current => {
    checkRevision(current.recipes, key, expected, "recipe");
    return { changes: { deleteRecipes: [key] }, result: undefined };
  });
}
export async function saveCook(input: CookPlan, original?: { cook?: Cook; recipe?: Recipe }) {
  const pot = readEvent(input.cook);
  if (pot.kind !== "cook") throw new Error("Expected a cook");
  const template = input.template && readRecipe(input.template);
  if (template && template.id !== pot.recipeId) throw new Error("The recipe does not match this cook");
  const cook = original?.cook && readEvent(original.cook);
  const previous = original?.recipe && readRecipe(original.recipe);
  const portion = input.portion;
  if (cook && portion) throw new Error("Log a portion separately when editing a saved cook");
  const item = portion && fromCook(pot, portion.grams, identifier(portion.itemId));
  const append = portion && item && prepareMealAddition(portion.at, [item], portion.mealId);
  return transact(current => {
    checkRevision(current.events, pot.id, cook ?? "absent", "cook");
    // The host may have acknowledged this exact template on a prior
    // attempt before the pot write failed. Reuse it on retry.
    if (template && !sameJson(current.recipes.find(r => r.id === template.id), template)) {
      checkRevision(current.recipes, template.id, previous ?? "absent", "recipe");
    }
    const meal = append?.(current.events);
    const events = meal ? [pot, meal] : [pot];
    return {
      changes: { events, recipes: template ? [template] : undefined, batchDay: dateKey(pot.at) },
      result: meal && item ? { meal, item } : undefined,
    };
  });
}

export async function reconcileCook(cook: Cook, left: number, actual: number, choice: Disposition, now = Date.now()) {
  const original = readEvent(cook);
  if (original.kind !== "cook") throw new Error("Expected a cook");
  const result = reconciliationEvents(original, left, actual, choice, now);
  const events = result.map(readEvent);
  return transact(current => {
    checkRevision(current.events, original.id, original, "cook");
    if (cookRemaining(original, current.events) !== left) {
      throw new Error("The amount left has changed. Weigh it again before saving.");
    }
    return { changes: { events, batchDay: dateKey(now) }, result };
  });
}
