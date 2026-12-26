// The only place amounts become macros. Everything (meals, cooks, recipes, days) sums entries through `macrosOf`.
import type { Base, Cook, Entry, Food, Macros, Meal, Recipe, Unit } from "./types";

import { uid } from "./id";
import { PORTION_KCAL } from "./portion";

export const zero = (): Macros => ({ kcal: 0, p: 0, c: 0, f: 0 });
export const scale = (m: Macros, k: number): Macros => ({ kcal: m.kcal * k, p: m.p * k, c: m.c * k, f: m.f * k });
export const add = (a: Macros, b: Macros): Macros => ({ kcal: a.kcal + b.kcal, p: a.p + b.p, c: a.c + b.c, f: a.f + b.f });

// How much base the macros are quoted for: 100 g, 100 ml, or 1 serving.
export const perAmt = (b: Base) => b === "serving" ? 1 : 100;
export const baseLabel = (b: Base) => b === "serving" ? "serving" : b;
export const perLabel = (b: Base) => b === "serving" ? "serving" : `100 ${b}`;

export const macrosOf = (e: Pick<Entry, "per" | "base" | "amt">): Macros => scale(e.per, (e.amt || 0) / perAmt(e.base));
export const sumOf = (es: Pick<Entry, "per" | "base" | "amt">[]) => es.reduce((s, e) => add(s, macrosOf(e)), zero());

// The units an amount of a food can be given in: its base first, then its own units.
export function unitsOf(base: Base, units: Unit[] = []): Unit[] {
  const result: Unit[] = [{ label: baseLabel(base), amt: 1 }];
  for (const unit of units) if (unit.amt > 0 && unit.label && !result.some(other => other.label === unit.label)) {
    result.push(unit);
  }
  return result;
}

// Keep the selected conversion even if its source is corrected or deleted.
// Older entries without a conversion continue to resolve against the library.
export function entryUnits(e: Entry, foods: Food[], recipes: Recipe[] = []): Unit[] {
  const { src } = e;
  let available: Unit[] = [];
  if (src.kind === "recipe") {
    const r = recipes.find(x => x.id === src.id);
    if (r) available = recipeUnits(r);
  } else if (src.kind === "food") {
    const f = foods.find(x => x.id === src.id);
    if (f?.base === e.base) available = f.units;
  }
  const units = unitsOf(e.base, available);
  // A dish nobody weighed can be split by servings, but 100 g of it could be anything: cooking changes what it weighs.
  // One already in grams keeps them.
  if (src.kind === "recipe" && e.unit && e.unit !== baseLabel(e.base)) { const r = recipes.find(x => x.id === src.id); if (r && !weighed(r.ingredients, r.yieldG)) units.shift(); }
  if (e.unit && e.unitAmt && e.unit !== baseLabel(e.base)) {
    const i = units.findIndex(u => u.label === e.unit);
    units[i === -1 ? units.length : i] = { label: e.unit, amt: e.unitAmt };
  }
  return units;
}
export function qtyOf(e: Entry, units: Unit[]) {
  const unit = units.find(u => u.label === e.unit) ?? units[0];
  const value = e.amt / unit.amt;
  const rounded = Math.round(value * 100) / 100;
  return { n: rounded || (value > 0 ? Number(value.toPrecision(2)) : 0), unit };
}
// A count worth saying: whole ones, halves, quarters and thirds. "0.21 medium" isn't; that's read by weight instead.
const countable = (n: number) => [4, 3].some(k => Math.abs(n * k - Math.round(n * k)) < 0.02 * k);
export const byWeight = (e: Entry, n: number) => e.base !== "serving" && !countable(n);
export function fmtQty(e: Entry, units: Unit[]) {
  const { n, unit } = qtyOf(e, units);
  if (unit.label === DISH_PCT) return `${n}% of recipe`;
  if (unit.label !== baseLabel(e.base) && byWeight(e, e.amt / unit.amt)) return `${Math.round(e.amt)} ${e.base}`;
  return unit.label === baseLabel(e.base) ? `${n} ${unit.label}` : `${n} × ${unit.label}`;
}

export function withUnit(e: Entry, u: Unit): Entry {
  return u.label === baseLabel(e.base)
    ? { ...e, unit: undefined, unitAmt: undefined }
    : { ...e, unit: u.label, unitAmt: u.amt };
}

// Constructors: the only ways an entry is made.
// The amount a food is shown and added in, in grams (or ml): the round number of grams (1, 10 or 100) nearest a typical
// portion's energy (PORTION_KCAL, measured from the food data). Oil comes out at 10 g, a sushi roll or a banana at 100 g.
// A food with no energy (salt, water) goes by its own named portions instead, a pack aside.
export function normalAmount(kcalPerUnit: number, units: Unit[] = []): number {
  const logs = units.filter(u => u.amt > 0 && !/^pack\b/i.test(u.label)).map(u => Math.log10(u.amt));
  const log = kcalPerUnit > 0 ? Math.log10(PORTION_KCAL / kcalPerUnit) : logs.length ? logs.reduce((a, b) => a + b, 0) / logs.length : 2;
  return 10 ** Math.min(2, Math.max(0, Math.round(log)));
}
// A food goes in by weight wherever it has one: its normal amount in grams (or ml). A food counted in servings goes in
// as one serving.
export const fromFood = (f: Food, n?: number, unit?: Unit): Entry => {
  const [base] = unitsOf(f.base, f.units);
  // A food with a known serving starts at one serving; otherwise at its usual amount in its base unit.
  const u = unit ?? f.units.find(x => /^serving\b/i.test(x.label)) ?? base;
  const isBase = u.label === baseLabel(f.base);
  const count = n ?? (isBase ? (f.base === "serving" ? 1 : normalAmount(f.per.kcal / perAmt(f.base), f.units)) : 1);
  return withUnit({ id: uid(), name: f.name, src: { kind: "food", id: f.id }, base: f.base, per: { ...f.per }, amt: count * u.amt }, u);
};
// A dish: a portion of a recipe (or of a cook, from the fridge) eaten as one group in a meal. A recipe's dish is
// given as a percentage of the recipe; its macros are per 100 g of what the recipe makes. It goes in as 100%.
export const DISH_PCT = "% of recipe";
export const recipeYield = (r: Recipe) => r.yieldG || rawG(r.ingredients) || 100;
export const SERVING = "serving";
export const recipeUnits = (r: Recipe): Unit[] => [{ label: DISH_PCT, amt: recipeYield(r) / 100 }, ...(r.serves ? [{ label: SERVING, amt: recipeYield(r) / r.serves }] : [])];
export const isDish = (e: Entry) => e.src.kind === "recipe" || e.src.kind === "cook";
// A recipe goes in as one serving when it says how many it serves, else as the whole of it (100%).
export function fromRecipe(r: Recipe): Entry {
  const cookedG = recipeYield(r);
  const unit = recipeUnits(r)[r.serves ? 1 : 0];
  return withUnit({
    id: uid(), name: r.name, src: { kind: "recipe", id: r.id }, base: "g",
    per: cookPer100({ ingredients: r.ingredients, cookedG }), amt: r.serves ? unit.amt : cookedG,
  }, unit);
}
export const fromCook = (c: Cook, g: number, id = uid()): Entry => ({ id, name: c.name, src: { kind: "cook", id: c.id }, base: "g", per: cookPer100(c), amt: g });
// Quick add: an estimate with no source, e.g. a restaurant meal. One serving of exactly the macros given.
export const quickAdd = (name: string, m: Macros): Entry => ({ id: uid(), name: name || "Quick add", src: { kind: "quick" }, base: "serving", per: { ...m }, amt: 1 });
export const quick = (name: string, per100g: Macros, g: number): Entry => ({ id: uid(), name, src: { kind: "quick" }, base: "g", per: { ...per100g }, amt: g });
export const withQty = (e: Entry, n: number, u: Unit): Entry => withUnit({ ...e, amt: n * u.amt }, u);
// Editing an entry preserves its identity. Adding another occurrence
// within a list needs a distinct id.
export const cloneEntry = (e: Entry): Entry => ({ ...e, src: { ...e.src }, per: { ...e.per } });
export const copy = (e: Entry): Entry => ({ ...cloneEntry(e), id: uid() });

export const oneItemMeal = (at: number, it: Entry): Meal => ({ id: uid(), kind: "meal", at, items: [it] });

// A cook's raw ingredients over its cooked weight give macros per 100 g of what's in the pot.
// Grams of ingredients given in servings can't be known, so raw weight only counts g and ml entries.
export const rawG = (es: Entry[]) => es.reduce((s, e) => s + (e.base === "serving" ? 0 : e.amt || 0), 0);
/** Whether a cooked weight is one somebody took: none, or just the raw ingredients added up, isn't. */
export const weighed = (ingredients: Entry[], g?: number) => !!g && Math.round(g) !== Math.round(rawG(ingredients));
export const cookPer100 = (c: { ingredients: Entry[]; cookedG?: number }): Macros => scale(sumOf(c.ingredients), 100 / (c.cookedG || rawG(c.ingredients) || 1));

// Backwards-compatible decoders for callers of the original entry API.
export { readEntry as migrateEntry, readFood as migrateFood, readRecipe as migrateRecipe, readEvent as migrateEvent } from "./codec";
