import { createSignal } from "solid-js";
import { BANDS, parseKey } from "../domain/calc";
import { putFood } from "../store/store";
import { logTime, date, backToEditor, replace } from "../ctx";
import { addItem, resetMeal } from "./mealDraft";
import { setDraft } from "./draft";
import { toast } from "../ui/kit";
import type { Food, Macros } from "../domain/types";
import type { Target } from "../machines/app";

// Bucket choice gives the meal that band's time on the viewed day; "Now" keeps the clock time.
export const timeFor = (choice: string) => { if (choice === "Now") return logTime(); const b = BANDS.find((x) => x.name === choice)!; const d = parseKey(date()); d.setHours(Math.floor(b.at), (b.at % 1) * 60); return d.getTime(); };

// Which builder has its inline item picker open.
export const [picking, setPicking] = createSignal<"meal" | "cook" | null>(null);

// Text typed in the Plus menu, handed to the picker so it opens already searching.
export const [pickQuery, setPickQuery] = createSignal("");

export type Loose = { name: string; g: number; per100: Macros };

// One way in: a picked food lands straight in the list being built, at its usual serving. Grams are edited in the list.
// From Plus ("log") the meal editor opens holding that one item.
export function pickItems(items: (Loose & { food?: Food })[], target: Target) {
  setPicking(null);
  // Adding to your foods (Kitchen): save what was found and open it, so you can check the numbers.
  if (target === "library") { const f = items[0]?.food; if (f) { putFood(f); replace({ name: "food", foodId: f.id }); toast(`Saved ${f.name} to your foods`); } return; }
  for (const it of items) if (it.food) putFood({ ...it.food, usedAt: Date.now() });
  if (target === "cook") { setDraft("ingredients", (l) => [...l, ...items.map((it) => ({ name: it.name, g: it.g, per100: it.per100, foodId: it.food?.id }))]); toast(items.length === 1 ? `Added ${items[0].name}` : `Added ${items.length} items`); backToEditor(); return; }
  const mi = items.map((it) => ({ name: it.name, g: it.g, per100: it.per100, ...(it.food ? { ref: { type: "food" as const, id: it.food.id }, serving: it.food.servings.find((s) => s.g === it.g)?.label } : {}) }));
  if (target === "meal") { mi.forEach(addItem); backToEditor(); return; }
  resetMeal({ at: logTime() }); mi.forEach(addItem); replace({ name: "meal", keep: true });
}
export const pickFood = (food: Food, target: Target) => pickItems([{ name: food.name, g: food.servings[0]?.g ?? 100, per100: food.per100, food }], target);
