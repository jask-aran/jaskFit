import type { Food } from "../domain/types";
import type { Label } from "../domain/label";
import { canSend, CATALOG_URL, install, retrying } from "./catalog";
import { BUNDLE } from "./updates";

// Label photos sent to the catalog Worker while the reading is being tuned: the photo, what the phone made of it, and
// then the food as saved, which is the right answer. Settings, Data has the switch. With it off nothing is sent, so the
// model can't be asked either. What can't go now waits in the Cache API, so a shop without reception loses nothing.
const CACHE = "jf.scans", AT = "https://jaskfit.local/scan/", OFF = "jf.scans.off", MOST = 200;
export const labelsOn = () => { try { return localStorage.getItem(OFF) !== "1"; } catch { return false; } };
/** Someone new isn't sending photos until they say so. Call before the store starts, while no log means a new phone. */
export const askFirst = () => { try { if (localStorage.getItem(OFF) === null && localStorage.getItem("cal.v1") === null) localStorage.setItem(OFF, "1"); } catch { /* nothing's kept, and nothing's sent */ } };
export const setLabelsOn = (on: boolean) => { try { if (on) { localStorage.setItem(OFF, "0"); void flush(); } else { localStorage.setItem(OFF, "1"); void globalThis.caches?.delete(CACHE); } } catch { /* stays as it was */ } };
export const sendsLabels = () => canSend() && labelsOn() && typeof caches !== "undefined";

type Meta = { id: string; barcode?: string; words?: unknown; near?: unknown; phone?: Label; sure?: boolean; ask?: boolean; final?: Omit<Food, "id"> };
function form(meta: Meta, photo?: Blob) {
  const f = new FormData(); f.set("meta", JSON.stringify({ ...meta, install: install(), app: BUNDLE })); if (photo) f.set("photo", photo, "label.jpg"); return f;
}
const post = (body: FormData, ms: number) => fetch(CATALOG_URL + "/v1/labels", { method: "POST", body, signal: AbortSignal.timeout(ms) });

const flush = retrying(async () => {
  if (!sendsLabels()) return;
  const cache = await caches.open(CACHE);
  for (const key of await cache.keys()) {
    const kept = await cache.match(key); if (!kept) continue;
    const r = await post(await kept.formData(), 60000);
    // Anything but "later" is final: it was taken, or never will be.
    if (r.status === 429 || r.status >= 500) throw new Error("Catalog server said " + r.status);
    await cache.delete(key);
  }
});
async function queue(part: string, body: FormData) {
  try {
    const cache = await caches.open(CACHE), keys = await cache.keys();
    for (const old of keys.slice(0, Math.max(0, keys.length + 1 - MOST))) await cache.delete(old);
    await cache.put(AT + part, new Response(body));
  } catch { return; /* no room: this one isn't sent */ }
  void flush();
}
/** Sends a photo to be kept, in its own time. */
export function keepScan(meta: Meta, photo: Blob) { if (sendsLabels()) void queue(meta.id, form(meta, photo)); }
/** Has the model read a photo; undefined when it can't be reached or found nothing. */
export async function askLabel(meta: Meta, photo: Blob, ms: number): Promise<Label | undefined> {
  if (!sendsLabels()) return undefined;
  try {
    const r = await post(form({ ...meta, ask: true }, photo), ms); if (r.status !== 202) throw new Error("Catalog server said " + r.status);
    return (await r.json() as { label: Label | null }).label ?? undefined;
  } catch { return undefined; }
}
/** The food as saved from a scan: what the label really said. */
export function scanSaved(scan: string | undefined, { id: _, ...food }: Food) { if (scan && sendsLabels()) void queue(scan + "/saved", form({ id: scan, barcode: food.barcode, final: food })); }
export function startLabelScans() { void flush(); }
