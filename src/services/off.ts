import type { Food, Unit } from "../domain/types";
import { record } from "../domain/parse";
import { KJ } from "../domain/calc";

const num = (value: unknown) => {
  const n = typeof value === "string" && value.trim() ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : undefined;
};
const r1 = (x: number) => Math.round(x * 10) / 10;
const label = (value: unknown) => typeof value === "string" ? value.trim() : "";

export function offProduct(value: unknown, code: string, id: string): Food | null {
  const j = record(value, "product response");
  if (j.status !== 1 || !j.product) return null;
  const p = record(j.product, "product");
  const n = record(p.nutriments ?? {}, "nutrients");
  const macros = (suffix: "100g" | "serving") => {
    const kj = num(n["energy_" + suffix]);
    const kcal = num(n["energy-kcal_" + suffix]) ?? (kj === undefined ? undefined : kj / KJ);
    if (kcal === undefined) return;
    const nutrient = (name: string) => num(n[name + "_" + suffix]) ?? 0;
    // As a label prints them: many of theirs are a serving's figures divided out.
    return { kcal: Math.round(kcal), p: r1(nutrient("proteins")), c: r1(nutrient("carbohydrates")), f: r1(nutrient("fat")) };
  };
  const name = label(p.product_name) || "Product " + code;
  const brand = label(p.brands).split(",")[0].trim() || undefined;
  const sq = num(p.serving_quantity), pq = num(p.product_quantity);
  const base = /^(ml|cl|l)$/i.test(label(p.product_quantity_unit) || label(p.serving_quantity_unit)) ? "ml" : "g";
  const units: Unit[] = [];
  const per100 = macros("100g");
  if (per100) {
    if (sq) units.push({ label: `serving (${r1(sq)} ${base})`, amt: sq });
    if (pq && pq !== sq) units.push({ label: sq ? `pack (${r1(pq / sq)} serv)` : `pack (${r1(pq)} ${base})`, amt: pq });
    return { id, name, brand, barcode: code, base, per: per100, units };
  }
  const per = macros("serving");
  if (!per) return null;
  if (pq && sq && pq !== sq) units.push({ label: `pack (${r1(pq / sq)} serv)`, amt: pq / sq });
  return { id, name, brand, barcode: code, base: "serving", per, units };
}

export async function offLookup(code: string, id: string, signal?: AbortSignal): Promise<Food | null> {
  const fields = "product_name,brands,nutriments,serving_quantity,serving_quantity_unit,product_quantity,product_quantity_unit";
  const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${fields}`;
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const timeout = setTimeout(cancel, 10000);
  try {
    if (signal?.aborted) return null;
    signal?.addEventListener("abort", cancel, { once: true });
    const response = await fetch(url, { headers: { Accept: "application/json" }, signal: controller.signal });
    if (!response.ok) return null;
    return offProduct(await response.json(), code, id);
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", cancel);
  }
}

/** Whether Open Food Facts has this barcode; undefined when it couldn't say. */
export async function offKnows(code: string): Promise<boolean | undefined> {
  try {
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=code`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10000) });
    if (r.status === 404) return false;
    return r.ok ? (await r.json() as { status?: unknown }).status === 1 : undefined;
  } catch { return undefined; }
}
