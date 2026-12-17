// How much: the units an entry can be given in, what each weighs and gives, and the facts shown under it.
// Pure; the How much screen and the add buttons read it.
import { DISH_PCT, SERVING, baseLabel, entryUnits, fromCook, macrosOf, normalAmount, perAmt, recipeYield, withUnit } from "./entry";
import { cookRemaining } from "./fridge";
import type { Cook, Entry, Event, Food, Recipe, Unit } from "./types";

export const PORTION = "portion", ALL = "all of it";
type Lib = { foods: Food[]; recipes: Recipe[]; events: Event[] };

const cookOf = (e: Entry, lib: Lib) => e.src.kind === "cook" ? lib.events.find((x): x is Cook => x.kind === "cook" && x.id === (e.src as { id: string }).id) : undefined;
// A pot splits into portions by how many it serves: its own count, else its recipe's.
export function potServes(c: Cook, recipes: Recipe[]) { return c.serves ?? recipes.find(r => r.id === c.recipeId)?.serves; }
export const portionG = (c: Cook, recipes: Recipe[]) => { const n = potServes(c, recipes); return n ? c.cookedG / n : undefined; };

// Base first for foods (g, ml or serving), then the food's own units. A pot: portion, all of what's left, then g.
// own: grams of this pot the entry already holds in a saved meal (editing it), which count as still available.
export function unitChoices(e: Entry, lib: Lib, own = 0): Unit[] {
  const c = cookOf(e, lib);
  if (c) {
    const p = portionG(c, lib.recipes), left = cookRemaining(c, lib.events) + own;
    return [...(p ? [{ label: PORTION, amt: p }] : []), ...(left > 0 ? [{ label: ALL, amt: left }] : []), { label: "g", amt: 1 }];
  }
  return entryUnits(e, lib.foods, lib.recipes);
}
export const unitLabel = (u: Unit) => u.label === DISH_PCT ? "%" : u.label;
export const currentUnit = (e: Entry, units: Unit[]) => units.find(u => u.label === (e.unit ?? baseLabel(e.base))) ?? units.find(u => u.amt === 1) ?? units[0];
export const setUnit = (e: Entry, u: Unit): Entry => u.label === "g" && e.base === "g" ? { ...e, unit: undefined, unitAmt: undefined } : withUnit(e, u);
export const round2 = (n: number) => Math.round(n * 100) / 100;

// What a step of −/+ is in a unit: 10 g or ml, one serving, half of any other unit.
// The −/+ step: a tenth of the food's normal amount in grams (1 g for oil, 10 g for rice), one serving, or half a unit.
export const stepOf = (e: Entry, u: Unit, units: Unit[] = []) => u.label === ALL ? 1 : u.amt === 1 && e.base !== "serving" ? normalAmount(e.per.kcal / perAmt(e.base), units.filter(x => x.amt !== 1)) / 10 : u.label === baseLabel(e.base) ? 1 : 0.5;

// "220 g" under a count, or the count under grams ("1.5 pots"): the other way of reading the same amount.
export function otherReading(e: Entry, units: Unit[]): string {
  const u = currentUnit(e, units);
  if (e.base === "serving") return u.amt === 1 ? "" : `${round2(e.amt)} serving${e.amt === 1 ? "" : "s"}`;
  if (u.amt !== 1) return `${fmt(e.amt)} ${e.base}`;
  const alt = units.find(x => x.amt !== 1 && x.label !== ALL && x.label !== DISH_PCT);
  if (!alt) return "";
  const n = round2(e.amt / alt.amt);
  return `${n} ${plural(alt.label, n)}`;
}
export const fmt = (n: number) => Math.round(n).toLocaleString("en-AU");
// Abbreviations (tbsp, tsp, oz, fl oz) and labels with a qualifier never take an s.
const plural = (w: string, n: number) => n === 1 || /s$|^%$|^g$|^ml$|,|\(|^(tbsp|tsp|oz|fl oz|lb)\b/.test(w) ? w : `${w}s`;
// An amount as a row shows it: "250 g", "2 medium", "1 serving", "1.5 portion".
export function amountText(e: Entry, lib: Lib) {
  const units = unitChoices(e, lib, e.amt), u = currentUnit(e, units), n = round2(e.amt / u.amt);
  if (u.label === DISH_PCT) return `${n}%`;
  if (u.label === ALL) return ALL;
  return u.amt === 1 && e.base !== "serving" ? `${fmt(e.amt)} ${e.base}` : `${n} ${plural(u.label, n)}`;
}

// The facts under How much, each as name, grams and energy (kcal): what a unit weighs and gives, and per 100 g.
export function facts(e: Entry, lib: Lib, own = 0): { k: string; g: number | undefined; kcal: number }[] {
  const per1 = (g: number) => macrosOf({ ...e, amt: g }).kcal;
  const rows: { k: string; g: number | undefined; kcal: number }[] = [];
  const c = cookOf(e, lib);
  if (c) {
    const p = portionG(c, lib.recipes), left = cookRemaining(c, lib.events) + own;
    if (p) rows.push({ k: `1 ${PORTION}`, g: p, kcal: per1(p) });
    rows.push({ k: "Left in the pot", g: left, kcal: per1(left) });
  } else if (e.src.kind === "recipe") {
    const r = lib.recipes.find(x => x.id === (e.src as { id: string }).id);
    if (r) {
      const y = recipeYield(r);
      if (r.serves) rows.push({ k: `1 ${SERVING}`, g: y / r.serves, kcal: per1(y / r.serves) });
      rows.push({ k: "Whole recipe", g: y, kcal: per1(y) });
    }
  } else {
    for (const u of entryUnits(e, lib.foods, lib.recipes).filter(u => u.label !== baseLabel(e.base)).slice(0, 2))
      rows.push({ k: `1 ${u.label}`, g: e.base === "serving" ? undefined : u.amt, kcal: per1(u.amt) });
    if (e.base === "serving") rows.push({ k: "1 serving", g: undefined, kcal: e.per.kcal });
  }
  if (e.base !== "serving") {
    const g = c || e.src.kind === "recipe" ? 100 : normalAmount(e.per.kcal / perAmt(e.base), entryUnits(e, lib.foods, lib.recipes).filter(u => u.label !== baseLabel(e.base)));
    rows.push({ k: `Per ${g} ${e.base}`, g, kcal: e.per.kcal * g / perAmt(e.base) });
  }
  return rows;
}

// A pot goes in as one portion when it has portions, else what you last had of it, else a quarter; never more than is left.
export function potEntry(c: Cook, lib: Lib): Entry {
  const left = cookRemaining(c, lib.events), p = portionG(c, lib.recipes);
  if (p) return { ...fromCook(c, Math.min(left, p)), ...(p <= left ? { unit: PORTION, unitAmt: p } : {}) };
  let last: number | undefined;
  for (const ev of lib.events) if (ev.kind === "meal") for (const it of ev.items) if (it.src.kind === "cook" && it.src.id === c.id) last = it.amt;
  return fromCook(c, Math.min(left, Math.max(1, Math.round(last ?? c.cookedG / 4))));
}
