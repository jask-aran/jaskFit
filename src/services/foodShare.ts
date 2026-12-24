import { barcodeKey } from "../domain/barcode";
import type { Food } from "../domain/types";
import { state } from "../store/store";
import { canSend, retrying, submit } from "./catalog";
import { offKnows } from "./off";

// Foods you type in are sent to jaskFit. One with a barcode is shared, so the next person's scan finds it; one without is
// kept and shown to nobody else. What's sent: the food (barcode, name, brand, figures, serving sizes) and the random
// install id. Correcting one sends your newer version.
const OUTBOX = "jf.foods.outbox", LOOKED = "jf.foods.looked";
const read = (): Record<string, Food> => { try { return JSON.parse(localStorage.getItem(OUTBOX) ?? "{}"); } catch { return {}; } };
const write = (o: Record<string, Food>) => { try { localStorage.setItem(OUTBOX, JSON.stringify(o)); } catch { /* full: this one stays yours alone */ } };

const send = retrying(async () => {
  const waiting = Object.values(read()); if (!waiting.length) return;
  const done = await submit("foods", waiting.map(({ unconfirmed: _, ...f }) => f)), now = read();
  // One corrected while it was being sent goes again.
  for (const f of waiting) if (done.has(f.id) && JSON.stringify(now[f.id]) === JSON.stringify(f)) delete now[f.id];
  write(now);
});
/** Yours to send: not one of the built-in foods, and if it has a barcode, one that can be right. */
export const sendable = (f: Food) => !f.id.startsWith("gen-") && (!f.barcode || !!barcodeKey(f.barcode));
export function shareFood(food: Food) {
  if (!canSend() || !sendable(food)) return;
  write({ ...read(), [food.id]: food }); void send();
}
/** Saving a food as it was isn't an opinion about it; new figures, name or serving are, and so is saving one only one
    person had vouched for. */
export const corrected = (was: Food | undefined, now: Food) => !was || !!was.unconfirmed || was.barcode !== now.barcode || JSON.stringify([was.name, was.brand, was.base, was.per, was.units]) !== JSON.stringify([now.name, now.brand, now.base, now.per, now.units]);

// Once: foods from before they were sent. With a barcode, Which were typed and which came from Open Food Facts wasn't
// noted, so the ones it doesn't know are taken to be typed. Any it can't answer for are asked about next launch. Without
// one there's nothing to ask: they were all typed.
async function shareOlder() {
  if (!canSend()) return;
  let looked: Set<string>; try { looked = new Set(JSON.parse(localStorage.getItem(LOOKED) ?? "[]")); } catch { looked = new Set(); }
  for (const f of state.foods) {
    if (looked.has(f.id) || !sendable(f)) continue;
    const known = f.barcode ? await offKnows(f.barcode) : false; if (known === undefined) return;
    if (!known) shareFood(f);
    looked.add(f.id); try { localStorage.setItem(LOOKED, JSON.stringify([...looked])); } catch { return; }
    if (f.barcode) await new Promise(r => setTimeout(r, 1500));
  }
}
export function startFoodShare() { void send(); void shareOlder().catch(() => {}); }
