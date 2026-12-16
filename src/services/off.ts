// Barcode lookup on Open Food Facts: macros per 100 g (or 100 ml), the serving size and the pack size become units.
import type { Food, Unit } from "../domain/types";

const num = (x: unknown) => { const n = typeof x === "string" ? parseFloat(x) : typeof x === "number" ? x : NaN; return Number.isFinite(n) ? n : undefined; };
const r1 = (x: number) => Math.round(x * 10) / 10;

export async function offLookup(code: string, id: string): Promise<Food | null> {
  const fields = "product_name,brands,nutriments,serving_size,serving_quantity,serving_quantity_unit,product_quantity,product_quantity_unit,quantity";
  const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${fields}`, { headers: { Accept: "application/json" } });
  if (!res.ok) return null;
  const j = await res.json(); const p = j?.product; if (j?.status !== 1 || !p) return null;
  const n = p.nutriments ?? {};
  const kcal100 = num(n["energy-kcal_100g"]) ?? (num(n["energy_100g"]) !== undefined ? num(n["energy_100g"])! / 4.184 : undefined);
  const kcalS = num(n["energy-kcal_serving"]) ?? (num(n["energy_serving"]) !== undefined ? num(n["energy_serving"])! / 4.184 : undefined);
  const name = (p.product_name || "").trim() || `Product ${code}`;
  const brand = (p.brands || "").split(",")[0]?.trim() || undefined;
  const sq = num(p.serving_quantity); const pq = num(p.product_quantity);
  const ml = /^(ml|cl|l)$/i.test((p.product_quantity_unit || p.serving_quantity_unit || "").trim());
  const base = ml ? "ml" : "g";
  if (kcal100 !== undefined) {
    const units: Unit[] = [];
    if (sq) units.push({ label: `serving (${r1(sq)} ${base})`, amt: sq });
    if (pq && pq !== sq) units.push({ label: sq ? `pack (${r1(pq / sq)} serv)` : `pack (${r1(pq)} ${base})`, amt: pq });
    return { id, name, brand, barcode: code, base, per: { kcal: kcal100, p: num(n.proteins_100g) ?? 0, c: num(n.carbohydrates_100g) ?? 0, f: num(n.fat_100g) ?? 0 }, units, source: "web" };
  }
  // Only per-serving numbers: the food's base is the serving.
  if (kcalS !== undefined) {
    const units: Unit[] = pq && sq ? [{ label: `pack (${r1(pq / sq)} serv)`, amt: pq / sq }] : [];
    return { id, name, brand, barcode: code, base: "serving", per: { kcal: kcalS, p: num(n.proteins_serving) ?? 0, c: num(n.carbohydrates_serving) ?? 0, f: num(n.fat_serving) ?? 0 }, units, source: "web" };
  }
  return null;
}
