// The only place amounts become macros. Everything (meals, cooks, recipes, days) sums entries through `macrosOf`.
import type { Base, Cook, Entry, Food, Macros, Recipe, Unit } from "./types";

const zero = (): Macros => ({ kcal: 0, p: 0, c: 0, f: 0 });
const scale = (m: Macros, k: number): Macros => ({ kcal: m.kcal * k, p: m.p * k, c: m.c * k, f: m.f * k });
const add = (a: Macros, b: Macros): Macros => ({ kcal: a.kcal + b.kcal, p: a.p + b.p, c: a.c + b.c, f: a.f + b.f });
const id = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

// How much base the macros are quoted for: 100 g, 100 ml, or 1 serving.
export const perAmt = (b: Base) => b === "serving" ? 1 : 100;
export const baseLabel = (b: Base) => b === "serving" ? "serving" : b;
export const perLabel = (b: Base) => b === "serving" ? "serving" : `100 ${b}`;

export const macrosOf = (e: Pick<Entry, "per" | "base" | "amt">): Macros => scale(e.per, (e.amt || 0) / perAmt(e.base));
export const sumOf = (es: Pick<Entry, "per" | "base" | "amt">[]) => es.reduce((s, e) => add(s, macrosOf(e)), zero());

// The units an amount of a food can be given in: its base first, then its own units.
export const unitsOf = (base: Base, units: Unit[] = []): Unit[] => [{ label: baseLabel(base), amt: 1 }, ...units.filter((u) => u.amt > 0 && u.label)];

// The units for an entry, resolved from its source (a food's own units; cooks and quick items are grams).
export const entryUnits = (e: Entry, foods: Food[], recipes: Recipe[] = []): Unit[] => {
  const id = (e.src as { id?: string }).id;
  if (e.src.kind === "recipe") { const r = recipes.find((x) => x.id === id); return unitsOf(e.base, r ? recipeUnits(r) : []); }
  const f = e.src.kind === "food" ? foods.find((x) => x.id === id) : undefined;
  return unitsOf(e.base, f?.units ?? []);
};
// An entry read back as "2 × serving (30 g)" or "150 g".
export const qtyOf = (e: Entry, units: Unit[]) => { const u = units.find((x) => x.label === e.unit) ?? units[0]; return { n: Math.round((e.amt / u.amt) * 100) / 100, unit: u }; };
export const fmtQty = (e: Entry, units: Unit[]) => { const q = qtyOf(e, units); if (q.unit.label === DISH_PCT) return `${Math.round(q.n)}% of recipe`; return q.unit.amt === 1 && q.unit.label === baseLabel(e.base) ? `${Math.round(q.n)} ${q.unit.label}` : `${q.n} × ${q.unit.label}`; };

// Constructors: the only ways an entry is made.
export const fromFood = (f: Food, n?: number, unit?: Unit): Entry => {
  const u = unit ?? f.units.find((x) => x.amt > 0) ?? { label: baseLabel(f.base), amt: 1 };
  const isBase = u.label === baseLabel(f.base);
  const count = n ?? (isBase ? (f.base === "serving" ? 1 : 100) : 1);
  return { id: id(), name: f.name, src: { kind: "food", id: f.id }, base: f.base, per: { ...f.per }, amt: count * u.amt, unit: isBase ? undefined : u.label };
};
// A dish: a portion of a recipe (or of a cook, from the fridge) eaten as one group in a meal. A recipe's dish is
// given as a percentage of the recipe; its macros are per 100 g of what the recipe makes. It goes in as 100%.
export const DISH_PCT = "% of recipe";
export const recipeYield = (r: Recipe) => r.yieldG || rawG(r.ingredients) || 100;
export const SERVING = "serving";
export const recipeUnits = (r: Recipe): Unit[] => [{ label: DISH_PCT, amt: recipeYield(r) / 100 }, ...(r.serves ? [{ label: SERVING, amt: recipeYield(r) / r.serves }] : [])];
export const isDish = (e: Entry) => e.src.kind === "recipe" || e.src.kind === "cook";
// A recipe goes in as one serving when it says how many it serves, else as the whole of it (100%).
export const fromRecipe = (r: Recipe): Entry => ({ id: id(), name: r.name, src: { kind: "recipe", id: r.id }, base: "g", per: cookPer100({ ingredients: r.ingredients, cookedG: recipeYield(r) }), amt: r.serves ? recipeYield(r) / r.serves : recipeYield(r), unit: r.serves ? SERVING : DISH_PCT });
export const fromCook = (c: Cook, g: number): Entry => ({ id: id(), name: c.name, src: { kind: "cook", id: c.id }, base: "g", per: cookPer100(c), amt: g });
// Quick add: an estimate with no source, e.g. a restaurant meal. One serving of exactly the macros given.
export const quickAdd = (name: string, m: Macros): Entry => ({ id: id(), name: name || "Quick add", src: { kind: "quick" }, base: "serving", per: { ...m }, amt: 1 });
export const quick = (name: string, per100g: Macros, g: number): Entry => ({ id: id(), name, src: { kind: "quick" }, base: "g", per: { ...per100g }, amt: g });
export const withQty = (e: Entry, n: number, u: Unit): Entry => ({ ...e, amt: n * u.amt, unit: u.label === baseLabel(e.base) ? undefined : u.label });
export const copy = (e: Entry): Entry => ({ ...e, id: id(), src: { ...e.src }, per: { ...e.per } });

// A cook's raw ingredients over its cooked weight give macros per 100 g of what's in the pot.
// Grams of ingredients given in servings can't be known, so raw weight only counts g and ml entries.
export const rawG = (es: Entry[]) => es.reduce((s, e) => s + (e.base === "serving" ? 0 : e.amt || 0), 0);
export const cookPer100 = (c: { ingredients: Entry[]; cookedG?: number }): Macros => scale(sumOf(c.ingredients), 100 / (c.cookedG || rawG(c.ingredients) || 1));

// Old data (before entries): foods had per100 + servings, items had g + per100 + ref.
export const migrateFood = (f: any): Food => f.base ? f : ({ id: f.id, name: f.name, brand: f.brand, barcode: f.barcode, base: "g", per: f.per100 ?? zero(), units: (f.servings ?? []).filter((s: any) => s.g > 0).map((s: any) => ({ label: s.label, amt: s.g })), source: f.source ?? "mine", usedAt: f.usedAt });
export const migrateEntry = (i: any): Entry => i.src ? i : ({ id: i.id ?? id(), name: i.name, src: i.ref ? { kind: i.ref.type, id: i.ref.id } : i.foodId ? { kind: "food", id: i.foodId } : { kind: "quick" }, base: "g", per: i.per100 ?? zero(), amt: i.g ?? 0, unit: i.serving && i.serving !== "100 g" && i.serving !== "portion" ? i.serving : undefined });
export const migrateEvent = (e: any) => {
  if (e.kind === "meal") return { id: e.id, kind: "meal", at: e.at, items: (e.items ?? [{ id: e.id + "-0", name: e.name, g: e.g, per100: e.per100, ref: e.ref, serving: e.serving }]).map(migrateEntry) };
  if (e.kind === "cook") return { ...e, ingredients: (e.ingredients ?? []).map(migrateEntry) };
  return e;
};
export const migrateRecipe = (r: any) => ({ id: r.id, name: r.name, ingredients: (r.ingredients ?? []).map(migrateEntry), yieldG: r.yieldG ?? r.lastCookedG, serves: r.serves });
