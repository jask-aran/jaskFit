import { readRecipe } from "../domain/codec";
import type { CookDraft } from "../machines/cook";

// Cooks still going, kept on this phone until they're finished: a pot takes an hour, and the app may be shut meanwhile.
const KEY = "jaskfit.stove";
export type Going = { id: string; draft: CookDraft };

export function readStove(): Going[] {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(all) ? all.flatMap((x: Going) => {
      // Anything unreadable is left out, and the rest still opens.
      try { const d = x.draft, r = readRecipe({ id: x.id, name: d.name || "Cook", ingredients: d.ingredients, yieldG: d.cookedG, serves: d.serves });
        return r.ingredients.length && Number.isFinite(d.at) ? [{ id: r.id, draft: { ...d, name: String(d.name ?? ""), ingredients: r.ingredients, cookedG: r.yieldG, serves: r.serves } }] : []; } catch { return []; }
    }) : [];
  } catch { return []; }
}
export function writeStove(all: Going[]) { try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* full: it lasts as long as the app is open */ } }
