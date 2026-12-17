import { checkBarcodes, checkEventBatch } from "./identity";
import { isDateKey } from "./calendar";
import { identifier, list, numberIn, positive, record, text, timestamp, uniqueIds } from "./parse";
import { DEFAULT_SETTINGS, type Base, type Entry, type Event, type Food, type GoalPeriod,
  type Macros, type Preset, type PresetSet, type Recipe, type Settings, type Source, type Unit } from "./types";
import { readProfile, readProfileHistory } from "./profile";
import { readWorkout } from "./workout";

const optionalText = (v: unknown, field: string) => v === undefined || v === "" ? undefined : text(v, field);
const optionalId = (v: unknown) => v === undefined ? undefined : identifier(v);
const optionalQuantity = (v: unknown, field: string) => v === undefined ? undefined : positive(v, field);

function base(v: unknown): Base {
  if (v === "g" || v === "ml" || v === "serving") return v;
  throw new Error("Invalid food base");
}
function nutrients(v: Record<string, unknown>) {
  return { p: numberIn(v.p, "protein"), c: numberIn(v.c, "carbs"), f: numberIn(v.f, "fat") };
}
export function readMacros(value: unknown): Macros {
  const v = record(value, "macros");
  return { kcal: numberIn(v.kcal, "energy"), ...nutrients(v) };
}

function readUnit(value: unknown): Unit {
  const v = record(value, "unit");
  return { label: text(v.label, "unit label"), amt: positive(v.amt ?? v.g, "unit amount") };
}
export function readFood(value: unknown): Food {
  const v = record(value, "food");
  const legacy = v.base === undefined && v.per100 !== undefined;
  const units = list(legacy ? v.servings ?? [] : v.units, "units").map(readUnit);
  return {
    id: identifier(v.id), name: text(v.name, "food name"), brand: optionalText(v.brand, "brand"),
    barcode: optionalText(v.barcode, "barcode"), base: legacy ? "g" : base(v.base),
    per: readMacros(legacy ? v.per100 : v.per), units,
  };
}

function readSource(value: unknown): Source {
  const src = record(value, "entry source");
  const kind = src.kind ?? src.type;
  if (kind === "quick") return { kind };
  if (kind === "food" || kind === "cook" || kind === "recipe") return { kind, id: identifier(src.id) };
  throw new Error("Invalid entry source");
}
export function readEntry(value: unknown, legacyId?: string): Entry {
  const v = record(value, "entry");
  const legacy = v.src === undefined && v.per100 !== undefined;
  const fallback = v.foodId ? { kind: "food", id: v.foodId } : { kind: "quick" };
  const src = readSource(legacy ? v.ref ?? fallback : v.src);
  const b = legacy ? "g" : base(v.base);
  if ((src.kind === "cook" || src.kind === "recipe") && b !== "g") throw new Error("Dish amounts must be grams");
  const label = legacy ? v.serving === "100 g" || v.serving === "portion" ? undefined : v.serving : v.unit;
  const unit = optionalText(label, "entry unit");
  const unitAmt = optionalQuantity(v.unitAmt, "entry unit amount");
  if (unitAmt !== undefined && (!unit || unit === b)) throw new Error("Expected a named entry unit");
  return {
    id: identifier(legacy ? v.id ?? legacyId : v.id), name: text(v.name, "entry name"), src, base: b,
    per: readMacros(legacy ? v.per100 : v.per), amt: positive(legacy ? v.g : v.amt, "entry amount"),
    unit, unitAmt,
  };
}
function entries(value: unknown, parent: string) {
  return uniqueIds(list(value, "entries").map((item, i) => readEntry(item, parent + "-" + i)), "entry");
}
export function readRecipe(value: unknown): Recipe {
  const v = record(value, "recipe"), id = identifier(v.id);
  return {
    id, name: text(v.name, "recipe name"), ingredients: entries(v.ingredients, id),
    yieldG: optionalQuantity(v.yieldG ?? v.lastCookedG, "recipe yield"),
    serves: optionalQuantity(v.serves, "servings"),
  };
}

export function readGoal(value: unknown): GoalPeriod {
  const v = record(value, "goal");
  if (v.kind !== "goal" || !isDateKey(v.from)) throw new Error("Invalid goal start");
  const split = nutrients(record(v.split, "macro split"));
  if (Math.abs(split.p + split.c + split.f - 100) > 1e-6) throw new Error("Macro percentages must sum to 100");
  const baseline = v.baseline === undefined ? undefined : record(v.baseline, "goal baseline");
  const goal = {
    id: identifier(v.id), kind: "goal", at: timestamp(v.at), from: v.from, kcal: positive(v.kcal, "goal budget"), split,
    baseline: baseline && { kg: positive(baseline.kg, "starting weight"), maintenance: positive(baseline.maintenance, "starting maintenance") },
  } satisfies GoalPeriod;
  if (v.targetKg === undefined && v.targetDate === undefined) return goal;
  if (!isDateKey(v.targetDate) || v.targetDate <= v.from) throw new Error("Invalid goal target date");
  return { ...goal, targetKg: positive(v.targetKg, "target weight"), targetDate: v.targetDate };
}

export function readEvent(value: unknown): Event {
  const v = record(value, "event"), id = identifier(v.id), at = timestamp(v.at);
  const kind = v.kind;
  switch (kind) {
    case "meal": {
      // The original single-item meal used the meal id as its only key.
      const raw = v.items === undefined && v.per100 !== undefined ? [{ ...v, id: id + "-0" }] : v.items;
      return { id, kind, at, items: entries(raw, id) };
    }
    case "cook": return {
      id, kind, at, name: text(v.name, "cook name"), recipeId: optionalId(v.recipeId),
      ingredients: entries(v.ingredients, id),
      cookedG: v.done === false ? numberIn(v.cookedG ?? 0, "pot weight") : positive(v.cookedG, "pot weight"),
      ...(v.serves === undefined ? {} : { serves: optionalQuantity(v.serves, "servings") }),
      ...(v.done === false ? { done: false as const } : {}),
    };
    case "discard": return { id, kind, at, cookId: identifier(v.cookId), g: positive(v.g, "discard amount") };
    case "weigh": return { id, kind, at, kg: positive(v.kg, "weight"),
      photos: list(v.photos ?? [], "photos").map(p => text(p, "photo id")) };
    case "goal": return readGoal(v);
    case "workout": return readWorkout(v);
    case "intakeStatus": {
      if (v.status !== "partial" && v.status !== "complete") throw new Error("Invalid intake status");
      return { id, kind, at, status: v.status };
    }
    default: throw new Error("Unknown event kind");
  }
}

export function readSettings(value: unknown, initial = DEFAULT_SETTINGS): Settings {
  const v = { ...initial, ...record(value, "settings") };
  if (v.unit !== "kcal" && v.unit !== "kJ") throw new Error("Invalid energy unit");
  if (typeof v.onboarded !== "boolean") throw new Error("Invalid onboarding state");
  const profileHistory = readProfileHistory(v.profileHistory);
  if (v.groupFoods !== undefined && typeof v.groupFoods !== "boolean") throw new Error("Invalid food grouping setting");
  return { ...readProfile(v), unit: v.unit, onboarded: v.onboarded, ...(profileHistory && { profileHistory }), ...(v.groupFoods === undefined ? {} : { groupFoods: v.groupFoods }) };
}

const optionalNum = (v: unknown, field: string) => v === undefined ? undefined : numberIn(v, field);
function readPresetSet(value: unknown): PresetSet {
  const v = record(value, "preset set"), out: PresetSet = {};
  for (const k of ["kg", "reps", "min", "km"] as const) { const n = optionalNum(v[k], "preset " + k); if (n !== undefined) out[k] = n; }
  if (v.warm === true) out.warm = true;
  return out;
}
export function readPreset(value: unknown): Preset {
  const v = record(value, "preset");
  return {
    id: identifier(v.id), name: text(v.name, "preset name"),
    exercises: list(v.exercises, "preset exercises").map((e) => {
      const x = record(e, "preset exercise"), rest = optionalNum(x.rest, "preset rest");
      return { name: text(x.name, "exercise name"), sets: list(x.sets, "preset sets").map(readPresetSet), ...(rest === undefined ? {} : { rest }) };
    }),
  };
}

export type LogData = { settings: Settings; events: Event[]; foods: Food[]; recipes: Recipe[]; presets: Preset[] };

// Parse every record before the caller can write anything. Older backups
// omitted the version and occasionally a store, so partial merges are valid.
export function readBackup(value: unknown, initial = DEFAULT_SETTINGS): Partial<LogData> {
  const v = record(value, "backup");
  if (v.version !== undefined && v.version !== 1) throw new Error("Unsupported backup version");
  if (!("events" in v || "foods" in v || "recipes" in v || "presets" in v || "settings" in v)) throw new Error("Not a jaskFit backup");
  return {
    settings: v.settings === undefined ? undefined : readSettings(v.settings, v.version === 1 ? DEFAULT_SETTINGS : initial),
    events: v.events === undefined ? undefined : checkEventBatch(uniqueIds(list(v.events, "events").map(readEvent), "event")),
    foods: v.foods === undefined ? undefined : checkBarcodes(uniqueIds(list(v.foods, "foods").map(readFood), "food")),
    recipes: v.recipes === undefined ? undefined : uniqueIds(list(v.recipes, "recipes").map(readRecipe), "recipe"),
    presets: v.presets === undefined ? undefined : uniqueIds(list(v.presets, "presets").map(readPreset), "preset"),
  };
}
