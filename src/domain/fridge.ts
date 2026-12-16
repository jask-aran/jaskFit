import { dateKey, daysBetween } from "./calendar";
import type { Cook, Event, Meal } from "./types";

// Accumulate fractional grams without rounding away a small remaining portion
// or permitting overdrafts of up to half a gram.
const grams = (g: number) => Math.round(g * 1e6) / 1e6;
function consumed(events: Event[]) {
  const taken = new Map<string, number>();
  const take = (id: string, g: number) => taken.set(id, (taken.get(id) ?? 0) + g);
  for (const e of events) {
    if (e.kind === "discard") take(e.cookId, e.g);
    if (e.kind === "meal") for (const item of e.items) if (item.src.kind === "cook") take(item.src.id, item.amt);
  }
  return taken;
}
export const cookBalance = (cook: Cook, events: Event[]) => grams(cook.cookedG - (consumed(events).get(cook.id) ?? 0));
export const cookRemaining = (cook: Cook, events: Event[]) => Math.max(0, cookBalance(cook, events));

export function fridge(events: Event[], now = Date.now()) {
  const taken = consumed(events);
  const today = dateKey(now);
  return events.filter((e): e is Cook => e.kind === "cook" && e.cookedG > 0 && e.done !== false)
    .map(cook => ({ cook, left: grams(cook.cookedG - (taken.get(cook.id) ?? 0)), ageDays: daysBetween(dateKey(cook.at), today) }))
    .filter(item => item.left > 0)
    .sort((a, b) => b.cook.at - a.cook.at);
}

// Swap a draft for its saved version so editing doesn't charge the pot twice.
export const withMeal = (events: Event[], m: { id?: string; at: number; items: Meal["items"] }): Event[] =>
  [...events.filter(e => e.id !== m.id), { id: m.id ?? "open-meal", kind: "meal", at: m.at, items: m.items }];

// Every path to the event store uses the same rule, including Log again,
// adjusting the cooked weight, and undoing a previous fridge action.
export function checkInventory(before: Event[], next: Event[], restoring = false) {
  const pots = (events: Event[]) => new Map(events.filter((e): e is Cook => e.kind === "cook").map(c => [c.id, c]));
  const oldPots = pots(before), newPots = pots(next), oldTaken = consumed(before);
  for (const [id, taken] of consumed(next)) {
    const pot = newPots.get(id);
    const previous = oldTaken.get(id) ?? 0;
    if (!pot) {
      // Deleted cooks leave historical meal snapshots in a backup.
      if (!restoring && grams(taken - previous) > 0) throw new Error("This cook is no longer in the fridge");
      continue;
    }
    const old = oldPots.get(id);
    const deficit = grams(taken - (pot.done === false ? 0 : pot.cookedG));
    const priorDeficit = old ? grams(previous - old.cookedG) : 0;
    if (deficit > Math.max(0, priorDeficit)) throw new Error("More " + pot.name + " than is left");
  }
}
