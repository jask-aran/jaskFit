import { macrosOf } from "./entry";
import type { Entry } from "./types";

// What an unnamed recipe is called: its two ingredients with the most energy, each up to its first comma.
export function nameOf(ingredients: Entry[]): string {
  const names = [...new Set(ingredients.map(e => ({ n: e.name.split(",")[0].trim(), k: macrosOf(e).kcal })).sort((a, b) => b.k - a.k).map(x => x.n))].slice(0, 2);
  return names.map((n, i) => i ? n.charAt(0).toLowerCase() + n.slice(1) : n).join(" and ");
}
