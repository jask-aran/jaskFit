// Vision + lookup adapter. In the artifact it uses the `sample` capability (Claude); on own infra swap in Gemini etc.
import type { Macros } from "../domain/types";
type Serving = { label: string; g: number };

export type FoodGuess = { name: string; brand?: string; per100: Macros; servings: Serving[]; note?: string };
export type ScanRead =
  | { kind: "label"; food: FoodGuess }
  | { kind: "product"; food: FoodGuess; libraryId?: string }
  | { kind: "meal"; items: { name: string; g: number; per100: Macros }[] }
  | { kind: "unknown"; note: string };

let samplePromise: Promise<any> | undefined;
const getSample = () => (samplePromise ??= window.claude?.use ? window.claude.use("sample") : Promise.resolve(null));
export const aiAvailable = async () => !!(await getSample());

const MACROS = `"per100": {"kcal": number, "p": number, "c": number, "f": number}  (per 100 g or 100 ml; p=protein g, c=carbohydrate g, f=fat g; if the label gives kJ only, kcal = kJ / 4.184)`;
const SERV = `"servings": [{"label": string, "g": number}]  (pack serving sizes printed or typical, e.g. {"label":"1 bar","g":68}; may be empty)`;

async function ask<T>(prompt: string, opts: Record<string, unknown> = {}): Promise<T> {
  const sample = await getSample();
  if (!sample) throw Object.assign(new Error("Claude isn't available in this view"), { code: "not_granted" });
  return await sample.json(prompt, { modelTier: "default", ...opts }) as T;
}

export async function readPhoto(image: Blob, library: { id: string; name: string }[]): Promise<ScanRead> {
  const lib = library.slice(0, 150).map((f) => `${f.id}: ${f.name}`).join("\n") || "(empty)";
  return ask<ScanRead>(`You read photos for a calorie tracker. Decide what the photo shows and answer with JSON only.
- A nutrition information panel → {"kind":"label","food":{"name": product name if visible else "Labelled food", "brand"?: string, ${MACROS}, ${SERV}}}. Read the per-100 g column exactly.
- A packaged product (front of pack) → {"kind":"product","food":{"name","brand"?, ${MACROS} (best known values for this product), ${SERV}, "note": "estimated"}, "libraryId"?: id from the user's foods below if it is clearly the same product}.
- A plate or bowl of food → {"kind":"meal","items":[{"name": string, "g": estimated grams on the plate, ${MACROS}}]}.
- Otherwise {"kind":"unknown","note": short reason}.
User's saved foods (id: name):
${lib}`, { images: [image] });
}

export async function lookupBarcode(code: string): Promise<FoodGuess | null> {
  const r = await ask<{ found: boolean } & Partial<FoodGuess>>(`Find the food product with barcode ${code} (EAN/UPC), for example on Open Food Facts or the maker's site. Answer JSON only:
{"found": true, "name": string, "brand"?: string, ${MACROS}, ${SERV}} or {"found": false}. Only answer found when the barcode itself matches a product page.`, { webSearch: true });
  return r.found && r.per100 && r.name ? { name: r.name, brand: r.brand, per100: r.per100, servings: r.servings ?? [] } : null;
}

export async function estimateText(text: string): Promise<{ name: string; g: number; per100: Macros }[]> {
  const r = await ask<{ items: { name: string; g: number; per100: Macros }[] }>(`Estimate the foods in: "${text.replace(/"/g, "'")}". Use typical portions when no amount is given. Answer JSON only: {"items":[{"name": string, "g": grams, ${MACROS}}]}`, { modelTier: "quick" });
  return r.items ?? [];
}
