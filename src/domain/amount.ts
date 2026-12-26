// How much: the units an entry can be given in, and what each weighs.
// Pure; the How much screen and the add buttons read it.
import { byWeight, DISH_PCT, SERVING, baseLabel, entryUnits, fromCook, macrosOf, normalAmount, perAmt, recipeYield, weighed, withUnit } from "./entry";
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
    return [...(p ? [{ label: PORTION, amt: p }] : []), ...(left > 0 ? [{ label: ALL, amt: left }] : []), ...(p && e.unit && e.unit !== "g" && !weighed(c.ingredients, c.cookedG) ? [] : [{ label: "g", amt: 1 }])];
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
// What a number pad's key does to what's typed so far: six characters at most, one point, no leading zeros.
export function typeKey(typed: string, k: string) {
  if (k === "⌫") return typed.slice(0, -1);
  if (k === ".") return !typed.includes(".") && typed.length < 6 ? (typed || "0") + "." : typed;
  return /^\d$/.test(k) ? (typed + k).replace(/^0+(?=\d)/, "").slice(0, 6) : typed;
}
export const fmt = (n: number) => Math.round(n).toLocaleString("en-AU");
// Abbreviations (tbsp, tsp, oz, fl oz) and labels with a qualifier never take an s.
const plural = (w: string, n: number) => n === 1 || /s$|^%$|^g$|^ml$|,|\(|^(tbsp|tsp|oz|fl oz|lb)\b/.test(w) ? w : `${w}s`;
// An amount as a row shows it: "250 g", "2 medium", "1 serving", "1.5 portion".
export function amountText(e: Entry, lib: Lib) {
  const units = unitChoices(e, lib, e.amt), u = currentUnit(e, units), n = round2(e.amt / u.amt);
  if (u.label === DISH_PCT) return `${n}%`;
  if (u.label === ALL) return ALL;
  return u.amt === 1 && e.base !== "serving" || byWeight(e, e.amt / u.amt) ? `${fmt(e.amt)} ${e.base}` : `${n} ${plural(u.label, n)}`;
}

/** The same for a narrow column: the count without what its label adds ("3.2 servings", "2 cups"), and what that weighs
    when it says so ("240 g"). */
export function amountShort(e: Entry, lib: Lib): { amount: string; weighs: string | null } {
  const full = amountText(e, lib), u = currentUnit(e, unitChoices(e, lib, e.amt)), short = u.label.split(/[,(]/)[0].trim();
  if (!short || u.label === ALL || u.label === DISH_PCT || u.amt === 1 && e.base !== "serving" || byWeight(e, e.amt / u.amt)) return { amount: full, weighs: null };
  const n = round2(e.amt / u.amt), each = /\((\d+(?:\.\d+)?) ?(g|ml)\)/.exec(u.label);
  return { amount: `${n} ${plural(short, n)}`, weighs: e.base !== "serving" ? `${fmt(e.amt)} ${e.base}` : each ? `${fmt(Number(each[1]) * n)} ${each[2]}` : null };
}

// A pot goes in as one portion when it has portions, else what you last had of it, else a quarter; never more than is left.
export function potEntry(c: Cook, lib: Lib): Entry {
  const left = cookRemaining(c, lib.events), p = portionG(c, lib.recipes);
  if (p) return { ...fromCook(c, Math.min(left, p)), ...(p <= left ? { unit: PORTION, unitAmt: p } : {}) };
  let last: number | undefined;
  for (const ev of lib.events) if (ev.kind === "meal") for (const it of ev.items) if (it.src.kind === "cook" && it.src.id === c.id) last = it.amt;
  return fromCook(c, Math.min(left, Math.max(1, Math.round(last ?? c.cookedG / 4))));
}

/** What a whole one of a bought food comes in, for when its barcode didn't say what it weighs. */
export const PACKS = ["can", "pack", "jar", "bottle"] as const;
const WHOLE = new RegExp(`^(${PACKS.join("|")}|packet|tub|tin|carton|box|bag|container|.* (${PACKS.join("|")}))\\b`, "i");
/** Whether a food is one that comes in a pack, and nobody has said how much is in it. */
export const packUnknown = (f: Food) => f.base !== "serving" && !!(f.barcode || f.brand) && !f.units.some(u => WHOLE.test(u.label));

/** What was taken from a pot, in its portions where it has them: "all of it" reads as "3 portions", not its grams. */
export function takenText(e: Entry, lib: Lib) {
  const c = e.src.kind === "cook" ? lib.events.find(x => x.kind === "cook" && x.id === (e.src as { id: string }).id) : undefined, g = c?.kind === "cook" ? portionG(c, lib.recipes) : undefined;
  if (!g || e.unit) return amountText(e, lib);
  const n = Math.round(e.amt / g * 100) / 100; return Math.abs(n * g - e.amt) < 1 ? `${n} portion${n === 1 ? "" : "s"}` : amountText(e, lib);
}
