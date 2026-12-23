import { atHour, dateKey, daysBetween, isDateKey } from "./calendar";
import { fromCook, oneItemMeal } from "./entry";
import { uid } from "./id";
import type { MealAt } from "./meals";
import type { Cook, Discard, Event, Meal, Recipe } from "./types";

// A portion is an instruction to append at commit time. It never contains
// a stale copy of the rest of the meal or a second set of nutrition data.
export type CookPlan = {
  cook: Cook;
  template?: Recipe;
  portion?: { at: MealAt; grams: number; mealId: string; itemId: string };
};

// Accumulate fractional grams without rounding away a small remaining portion
// or permitting overdrafts of up to half a gram.
export const grams = (g: number) => Math.round(g * 1e6) / 1e6;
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

// Pots finished in the last day, the latest first: still there to look at, or to put something back into.
export function finished(events: Event[], now = Date.now()) {
  const taken = consumed(events), ended = new Map<string, number>(), today = dateKey(now), end = (id: string, at: number) => ended.set(id, Math.max(ended.get(id) ?? 0, at));
  for (const e of events) { if (e.kind === "discard") end(e.cookId, e.at); if (e.kind === "meal") for (const i of e.items) if (i.src.kind === "cook") end(i.src.id, e.at); }
  return events.filter((e): e is Cook => e.kind === "cook" && e.cookedG > 0 && e.done !== false && grams(e.cookedG - (taken.get(e.id) ?? 0)) <= 0)
    .map(cook => ({ cook, left: 0, ageDays: daysBetween(dateKey(cook.at), today), at: ended.get(cook.id) ?? cook.at }))
    .filter(x => x.at > now - 864e5).sort((a, b) => b.at - a.at);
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

export type Disposition =
  | { kind: "ate"; day: string }
  | { kind: "threw" }
  | { kind: "split"; day: string; eaten?: number };

// Compute both the preview and the stored records from this one allocation.
// Blank "Some of each" is an unfinished decision, never a full discard.
export function allocation(left: number, actual: number | undefined, choice: Disposition) {
  const none = { gone: 0, eaten: 0, discarded: 0 };
  if (!Number.isFinite(left) || left <= 0 || actual === undefined || !Number.isFinite(actual) || actual < 0) {
    return { ...none, phase: "weigh" as const };
  }
  const gone = grams(left - actual);
  if (gone <= 0) return { ...none, phase: gone < 0 ? "excess" as const : "unchanged" as const };
  if (choice.kind === "split" && (choice.eaten === undefined || !Number.isFinite(choice.eaten) ||
      grams(choice.eaten) <= 0 || grams(choice.eaten) >= gone)) {
    return { ...none, gone, phase: "split" as const };
  }
  const eaten = choice.kind === "ate" ? gone : choice.kind === "split" ? grams(choice.eaten ?? 0) : 0;
  return { phase: "ready" as const, gone, eaten, discarded: grams(gone - eaten) };
}

export function reconciliationEvents(cook: Cook, left: number, actual: number, choice: Disposition, now: number) {
  const amount = allocation(left, actual, choice);
  if (amount.phase !== "ready") throw new Error("Incomplete fridge adjustment");
  const made: (Meal | Discard)[] = [];
  if (choice.kind !== "threw") {
    const today = dateKey(now);
    if (!isDateKey(choice.day) || choice.day < dateKey(cook.at) || choice.day > today) {
      throw new Error("The meal date must be between the cook and today");
    }
    // An earlier day's default lunch time can precede an evening cook.
    const at = choice.day === today ? now : Math.max(cook.at, atHour(choice.day, 12.5));
    made.push(oneItemMeal(at, fromCook(cook, amount.eaten)));
  }
  if (amount.discarded > 0) made.push({ id: uid(), kind: "discard", at: now, cookId: cook.id, g: amount.discarded });
  return made;
}
