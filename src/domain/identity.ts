import { dateKey } from "./calendar";
import type { Event, Food } from "./types";

// These two records have a second identity in addition to their id.
// Measurements, meals and workouts may repeat within a day.
export function daySlot(e: Event) {
  if (e.kind === "goal") return "goal:" + e.from;
  if (e.kind === "intakeStatus") return "intake:" + dateKey(e.at);
}

export function checkEventBatch(incoming: Event[]) {
  const claimed = new Set<string>();
  for (const e of incoming) {
    const slot = daySlot(e);
    if (slot) {
      if (claimed.has(slot)) throw new Error("Duplicate daily decision for " + slot);
      claimed.add(slot);
    }
    if (e.kind === "meal" && !e.items.length) throw new Error("A saved meal needs at least one item");
    if (e.kind === "cook" && e.done !== false && !e.ingredients.length) throw new Error("A finished cook needs ingredients");
  }
  return incoming;
}

// Reject new barcode conflicts, including a collision with a record
// outside a partial backup. An old conflict may be repaired one food at
// a time and must never block an unrelated edit.
export function checkBarcodes(foods: Food[], existing: Food[] = []) {
  const owners = new Map<string, string>();
  let old: Map<string, string | undefined> | undefined;
  for (const f of foods) {
    if (!f.barcode) continue;
    const prior = owners.get(f.barcode);
    if (prior && prior !== f.id) {
      old ??= new Map(existing.map(v => [v.id, v.barcode]));
      if (old.get(prior) !== f.barcode || old.get(f.id) !== f.barcode) {
        throw new Error("This barcode already belongs to a saved food");
      }
    }
    owners.set(f.barcode, f.id);
  }
  return foods;
}
