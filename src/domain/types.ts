// The event log is the source of truth. Days, weeks and months are derived from it (DayView, RangeView).
export type Macros = { kcal: number; p: number; c: number; f: number }; // per 100 g
export type Serving = { label: string; g: number };
export type FoodSource = "mine" | "label" | "web" | "estimate";
export type Food = { id: string; name: string; brand?: string; barcode?: string; per100: Macros; servings: Serving[]; source: FoodSource; usedAt?: number };
export type Ingredient = { name: string; g: number; per100: Macros; foodId?: string };
export type Recipe = { id: string; name: string; ingredients: Ingredient[]; lastCookedG?: number };

// A food item is the atomic unit: a named amount with its own macros, from your foods, a cook in the fridge, or quick-added.
export type ItemRef = { type: "food" | "cook"; id: string };
export type MealItem = { id: string; name: string; g: number; per100: Macros; ref?: ItemRef; serving?: string };
// A meal is a timed list of items. `name` is optional (defaults to the band, e.g. "Lunch").
export type Meal = { id: string; kind: "meal"; at: number; name?: string; items: MealItem[] };
export type Cook = { id: string; kind: "cook"; at: number; name: string; recipeId?: string; ingredients: Ingredient[]; cookedG: number; done: boolean };
export type Discard = { id: string; kind: "discard"; at: number; cookId: string; g: number; reason: "threw" | "reconcile" };
export type WeighIn = { id: string; kind: "weigh"; at: number; kg: number; photos: string[] };
export type GoalPeriod = { id: string; kind: "goal"; at: number; from: string; mode: "byDate" | "byIntake"; targetKg?: number; targetDate?: string; kcal: number; split: { p: number; c: number; f: number } };
export type Event = Meal | Cook | Discard | WeighIn | GoalPeriod;

export type Activity = 1.2 | 1.375 | 1.55 | 1.725 | 1.9;
export type Settings = { sex: "m" | "f"; age: number; heightCm: number; activity: Activity; bodyFat?: number; unit: "kcal" | "kJ"; dayMode: "timeline" | "buckets"; onboarded: boolean };
export const DEFAULT_SETTINGS: Settings = { sex: "m", age: 30, heightCm: 178, activity: 1.375, unit: "kcal", dayMode: "timeline", onboarded: false };
