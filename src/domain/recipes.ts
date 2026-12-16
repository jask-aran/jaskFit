import { positive } from "./parse";
import { cookPer100, recipeUnits, recipeYield } from "./entry";
import type { Entry, Food, Macros, Recipe } from "./types";

function parentsOf(recipes: Recipe[]) {
  const parents = new Map<string, Set<string>>();
  for (const r of recipes) for (const { src } of r.ingredients) {
    if (src.kind !== "recipe") continue;
    const ids = parents.get(src.id) ?? new Set<string>();
    ids.add(r.id);
    parents.set(src.id, ids);
  }
  return parents;
}

// Neither the open recipe nor a recipe that depends on it can become an ingredient.
export function excludedRecipes(recipes: Recipe[], editing?: string) {
  const excluded = new Set<string>();
  if (!editing) return excluded;
  const parents = parentsOf(recipes);
  excluded.add(editing);
  for (const id of excluded) for (const parent of parents.get(id) ?? []) excluded.add(parent);
  return excluded;
}

type SourceValues = Pick<Food, "base" | "name" | "per" | "units">;
const same = (a: Macros, b: Macros) => a.kcal === b.kcal && a.p === b.p && a.c === b.c && a.f === b.f;

// Resolve each template once, after ALL of its ingredients. A missing source or
// changed base keeps the original snapshot, just like a meal or a real cook.
export function resolveRecipes(recipes: Recipe[], foods: Food[]): Recipe[] {
  const byId = new Map(recipes.map(r => [r.id, r]));
  const foodById = new Map(foods.map(f => [f.id, f]));
  const values = new Map<string, SourceValues>();
  const parents = parentsOf(recipes);
  const waiting = new Map(recipes.map(r => [r.id, 0]));
  for (const [child, ids] of parents) if (byId.has(child)) {
    for (const id of ids) waiting.set(id, (waiting.get(id) ?? 0) + 1);
  }

  const refresh = (e: Entry) => {
    const { src } = e;
    const source = src.kind === "food" ? foodById.get(src.id) : src.kind === "recipe" ? values.get(src.id) : undefined;
    if (!source || source.base !== e.base) return e;
    // Named portions in a template track the *count* the author chose.
    // Base amounts and legacy entries without a conversion keep their mass.
    const unit = e.unitAmt && source.units.find(u => u.label === e.unit);
    const unitAmt = unit ? unit.amt : e.unitAmt;
    if (source.name === e.name && same(source.per, e.per) && unitAmt === e.unitAmt) return e;
    const amt = unitAmt && e.unitAmt && unitAmt !== e.unitAmt
      ? positive(e.amt / e.unitAmt * unitAmt, "ingredient amount") : e.amt;
    return { ...e, amt, unitAmt, name: source.name, per: { ...source.per } };
  };
  const ready = recipes.filter(r => waiting.get(r.id) === 0);
  const result: Recipe[] = [];
  for (const r of ready) {
    const ingredients = r.ingredients.map(refresh);
    const next = ingredients.some((e, i) => e !== r.ingredients[i]) ? { ...r, ingredients } : r;
    result.push(next);
    values.set(r.id, { base: "g", name: r.name, units: recipeUnits(next), per: cookPer100({ ingredients, cookedG: recipeYield(next) }) });
    for (const id of parents.get(r.id) ?? []) {
      const count = (waiting.get(id) ?? 0) - 1;
      waiting.set(id, count);
      const parent = byId.get(id);
      if (count === 0 && parent) ready.push(parent);
    }
  }
  if (result.length !== recipes.length) throw new Error("Recipe cycle. A recipe cannot contain itself.");
  return result;
}
