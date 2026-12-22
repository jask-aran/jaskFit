import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { barcodeKey } from "../domain/barcode";
import { readProducts, productFood, type Products } from "../domain/products";
import { uid } from "../domain/id";
import { dateKey } from "../domain/calendar";
import { UPDATE_URL } from "../machines/update";
import type { Food } from "../domain/types";
import { canSend } from "./catalog";
import { offLookup } from "./off";

// Barcode foods everyone has added, kept on the phone: one file, asked about once a day and downloaded only when it has
// changed, so a scan looks here without a network. The server side is worker/catalog.
const CACHE = "jf.products", KEY = "https://jaskfit.local/products.json", CHECKED = "jf.products.checked";
const available = () => typeof caches !== "undefined";
let loaded: Promise<Products | undefined> | undefined;

async function load(): Promise<Products | undefined> {
  if (!available()) return undefined;
  const r = await (await caches.open(CACHE)).match(KEY);
  return r ? readProducts(await r.json()) : undefined;
}
const current = () => loaded ??= load().catch(() => undefined);

export async function refreshProducts() {
  if (!available() || !canSend()) return;
  const today = dateKey(Date.now());
  try {
    if (localStorage.getItem(CHECKED) === today) return;
    const m = await fetch(UPDATE_URL + "/foods.json", { cache: "no-store", signal: AbortSignal.timeout(10000) });
    // No list yet is an answer too: ask again tomorrow.
    if (m.status === 404) return localStorage.setItem(CHECKED, today);
    if (!m.ok) return;
    const { version, url } = await m.json() as { version?: unknown; url?: unknown };
    if (typeof version !== "number" || typeof url !== "string" || !/^foods\/\d+\.json$/.test(url)) return;
    if (version > ((await current())?.version ?? 0)) {
      const r = await fetch(`${UPDATE_URL}/${url}`, { signal: AbortSignal.timeout(60000) }); if (!r.ok) return;
      // Kept only once it has all arrived and reads as a list.
      const text = await r.text(), next = readProducts(JSON.parse(text));
      if (!next) return;
      await (await caches.open(CACHE)).put(KEY, new Response(text, { headers: { "content-type": "application/json" } }));
      loaded = Promise.resolve(next);
    }
    localStorage.setItem(CHECKED, today);
  } catch { /* offline: tried again on the next launch or resume */ }
}
/** What's known about a barcode: the shared list on the phone, then Open Food Facts. */
export async function lookupProduct(code: string, signal?: AbortSignal): Promise<Food | null> {
  const key = barcodeKey(code), row = key && (await current())?.foods.get(key);
  return row ? productFood(row, code, uid()) : offLookup(code, uid(), signal);
}
export function startProducts() {
  void refreshProducts();
  if (Capacitor.isNativePlatform()) void App.addListener("resume", () => void refreshProducts());
}
