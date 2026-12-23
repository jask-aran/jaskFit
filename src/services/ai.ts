// Hosted vision responses are untrusted JSON. Validate them before saving
// a barcode or letting an estimate influence the food log.
import { readMacros } from "../domain/codec";
import { list, positive, record, text } from "../domain/parse";
import { method } from "./host";
import type { Macros } from "../domain/types";
import type { Label } from "../domain/label";
type Serving = { label: string; g: number };

export type FoodGuess = { name: string; brand?: string; per100: Macros; servings: Serving[]; note?: string };
export type ScanRead =
  | { kind: "label"; food: FoodGuess }
  | { kind: "product"; food: FoodGuess; libraryId?: string }
  // Read on the phone: the label's own figures, and whether they agree with each other.
  | { kind: "figures"; label: Label; sure: boolean; pack?: { amt: number; unit: "g" | "ml" }; scan?: string; photo?: Blob }
  | { kind: "meal"; items: { name: string; g: number; per100: Macros }[] }
  | { kind: "unknown"; note: string; scan?: string; seen?: boolean };

let samplePromise: Promise<unknown> | undefined;
function getSample() {
  if (!window.claude?.use) return Promise.resolve(null);
  return samplePromise ??= window.claude.use("sample").catch(error => {
    samplePromise = undefined;
    throw error;
  });
}
export const aiAvailable = async () => !!(await getSample());

function readGuess(value: unknown): FoodGuess {
  const v = record(value, "food estimate");
  const servings = list(v.servings ?? [], "servings").map(row => {
    const s = record(row, "serving");
    return { label: text(s.label, "serving label"), g: positive(s.g, "serving size") };
  });
  const brand = typeof v.brand === "string" ? v.brand.trim() || undefined : undefined;
  return { name: text(v.name, "food name"), brand, per100: readMacros(v.per100), servings };
}
export function scanResult(value: unknown): ScanRead {
  const v = record(value, "photo response");
  const kind = v.kind;
  switch (kind) {
    case "label": return { kind, food: readGuess(v.food) };
    case "product": return { kind, food: readGuess(v.food), libraryId: typeof v.libraryId === "string" ? v.libraryId : undefined };
    case "meal": {
      const items = list(v.items, "meal estimate").map(row => {
        const item = record(row, "meal item");
        return { name: text(item.name, "meal item name"), g: positive(item.g, "grams"), per100: readMacros(item.per100) };
      });
      if (!items.length) throw new Error("No items found in photo");
      return { kind, items };
    }
    case "unknown": return { kind, note: typeof v.note === "string" ? v.note : "" };
    default: throw new Error("Unrecognised photo response");
  }
}

const MACROS = `"per100": {"kcal": number, "p": number, "c": number, "f": number}  (per 100 g or 100 ml; p=protein g, c=carbohydrate g, f=fat g; if the label gives kJ only, kcal = kJ / 4.184)`;
const SERV = `"servings": [{"label": string, "g": number}]  (pack serving sizes printed or typical, e.g. {"label":"1 bar","g":68}; may be empty)`;

async function ask(prompt: string, opts: Record<string, unknown> = {}): Promise<unknown> {
  const sample = await getSample();
  if (!sample) throw Object.assign(new Error("Claude isn't available in this view"), { code: "not_granted" });
  return method(sample, "json")(prompt, { modelTier: "default", ...opts });
}

export async function readPhoto(image: Blob, library: { id: string; name: string }[]): Promise<ScanRead> {
  const lib = library.slice(0, 150).map((f) => `${f.id}: ${f.name}`).join("\n") || "(empty)";
  return scanResult(await ask(`You read photos for a calorie tracker. Decide what the photo shows and answer with JSON only.
- A nutrition information panel → {"kind":"label","food":{"name": product name if visible else "Labelled food", "brand"?: string, ${MACROS}, ${SERV}}}. Read the per-100 g column exactly.
- A packaged product (front of pack) → {"kind":"product","food":{"name","brand"?, ${MACROS} (best known values for this product), ${SERV}, "note": "estimated"}, "libraryId"?: id from the user's foods below if it is clearly the same product}.
- A plate or bowl of food → {"kind":"meal","items":[{"name": string, "g": estimated grams on the plate, ${MACROS}}]}.
- Otherwise {"kind":"unknown","note": short reason}.
User's saved foods (id: name):
${lib}`, { images: [image] }));
}

export async function lookupBarcode(code: string): Promise<FoodGuess | null> {
  const r = record(await ask(`Find the food product with barcode ${code} (EAN/UPC), for example on Open Food Facts or the maker's site. Answer JSON only:
{"found": true, "name": string, "brand"?: string, ${MACROS}, ${SERV}} or {"found": false}. Only answer found when the barcode itself matches a product page.`, { webSearch: true }), "barcode response");
  return r.found === true ? readGuess(r) : null;
}
