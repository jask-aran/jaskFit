// The event log is the source of truth. Days, weeks and months are derived from it (DayView, RangeView).
export type Macros = { kcal: number; p: number; c: number; f: number };

// A food is the atom. Its macros are per 100 g, per 100 ml, or per 1 serving (its base).
// Units say how much base one of them is: "serving (30 g)" = 30 on a g-base food, "pack" = 360.
export type Base = "g" | "ml" | "serving";
export type Unit = { label: string; amt: number };
export type FoodSource = "mine" | "label" | "web" | "estimate";
export type Food = { id: string; name: string; brand?: string; barcode?: string; base: Base; per: Macros; units: Unit[]; source: FoodSource; usedAt?: number };

// Every amount of anything (in a meal, a cook, a recipe) is an Entry. It points back at where it came from and keeps
// a snapshot of that source's macros, so editing a food later never rewrites history.
// Recipes are a g-base source (macros per 100 g of what the recipe makes), with "whole recipe" as a unit.
// Cooks are a g-base source (macros per 100 g of the cooked pot). Quick entries are estimates with no source.
export type Source = { kind: "food"; id: string } | { kind: "recipe"; id: string } | { kind: "cook"; id: string } | { kind: "quick" };
export type Entry = { id: string; name: string; src: Source; base: Base; per: Macros; amt: number; unit?: string };

// A recipe is a template with an expected yield. A cook is a time-tagged instance with the actual yield; the fridge
// holds what's left of it (yield minus what meals and discards took).
export type Recipe = { id: string; name: string; ingredients: Entry[]; yieldG?: number };
export type Meal = { id: string; kind: "meal"; at: number; items: Entry[] };
export type Cook = { id: string; kind: "cook"; at: number; name: string; recipeId?: string; ingredients: Entry[]; cookedG: number; done: boolean };
export type Discard = { id: string; kind: "discard"; at: number; cookId: string; g: number; reason: "threw" | "reconcile" };
export type WeighIn = { id: string; kind: "weigh"; at: number; kg: number; photos: string[] };
export type GoalPeriod = { id: string; kind: "goal"; at: number; from: string; mode: "byDate" | "byIntake"; targetKg?: number; targetDate?: string; kcal: number; split: { p: number; c: number; f: number } };
export type Event = Meal | Cook | Discard | WeighIn | GoalPeriod;

export type Activity = 1.2 | 1.375 | 1.55 | 1.725 | 1.9;
export type Settings = { sex: "m" | "f"; age: number; heightCm: number; activity: Activity; bodyFat?: number; unit: "kcal" | "kJ"; dayMode: "timeline" | "buckets"; onboarded: boolean };
export const DEFAULT_SETTINGS: Settings = { sex: "m", age: 30, heightCm: 178, activity: 1.375, unit: "kcal", dayMode: "timeline", onboarded: false };
