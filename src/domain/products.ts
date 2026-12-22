import type { Base, Food, Unit } from "./types";
import { tidy } from "./label";

// The shared barcode list, as the catalog Worker writes it: [barcode, name, brand, base, kcal, p, c, f, units, confirmed].
export type ProductRow = [string, string, string | null, Base, number, number, number, number, Unit[], 0 | 1];
export type Products = { version: number; foods: Map<string, ProductRow> };

const amount = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0;
const okRow = (r: unknown): r is ProductRow => Array.isArray(r) && r.length >= 10 && typeof r[0] === "string" && typeof r[1] === "string" && !!r[1].trim() && (r[2] === null || typeof r[2] === "string") &&
  (r[3] === "g" || r[3] === "ml" || r[3] === "serving") && r.slice(4, 8).every(amount) && Array.isArray(r[8]);
/** One bad row is left out; it never costs the rest. */
export function readProducts(v: unknown): Products | undefined {
  const x = v as { version?: unknown; foods?: unknown } | null;
  if (!x || typeof x !== "object" || typeof x.version !== "number" || !Array.isArray(x.foods)) return undefined;
  return { version: x.version, foods: new Map(x.foods.filter(okRow).map(r => [r[0], r])) };
}
export function productFood(r: ProductRow, barcode: string, id: string): Food {
  const units = r[8].flatMap(u => u && typeof u.label === "string" && u.label.trim() && amount(u.amt) && u.amt > 0 ? [{ label: u.label, amt: u.amt }] : []);
  return { id, name: r[1], brand: r[2] ?? undefined, barcode, base: r[3], per: { kcal: Math.round(r[4]), p: tidy(r[5]), c: tidy(r[6]), f: tidy(r[7]) }, units, ...(r[9] ? {} : { unconfirmed: true as const }) };
}
