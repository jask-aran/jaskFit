import { checkBarcodes, checkEventBatch } from "./identity";
import { isDateKey } from "./calendar";
import { identifier, keepUnknown, list, numberIn, positive, record, text, timestamp, uniqueIds } from "./parse";
import { type Activity, DEFAULT_SETTINGS, type Base, type Entry, type Event, type Food, type GoalPeriod,
  type BodyFatMethod, type CustomExercise, type Macros, type Preset, type PresetSet, type Recipe, type Settings, type Source, type Unit } from "./types";
import { readProfile, readProfileHistory } from "./profile";
import { readWorkout } from "./workout";
import { GROUPS, SPLITS, type Group, type Split, type Training } from "./program";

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
    per: readMacros(legacy ? v.per100 : v.per), units, ...(v.unconfirmed === true ? { unconfirmed: true as const } : {}),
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
  const goal: GoalPeriod = {
    id: identifier(v.id), kind: "goal", at: timestamp(v.at), from: v.from, kcal: positive(v.kcal, "goal budget"), split,
    baseline: baseline && { kg: positive(baseline.kg, "starting weight"), maintenance: positive(baseline.maintenance, "starting maintenance"),
      ...(baseline.strength === undefined ? {} : { strength: positive(baseline.strength, "starting strength") }),
      ...(baseline.activity === undefined ? {} : { activity: positive(baseline.activity, "starting activity") as Activity }),
      ...(baseline.bodyFat === undefined ? {} : { bodyFat: positive(baseline.bodyFat, "starting body fat") }) },
    ...readPeriod(v),
  };
  if (v.targetKg === undefined && v.targetDate === undefined) return goal;
  if (!isDateKey(v.targetDate) || v.targetDate <= v.from) throw new Error("Invalid goal target date");
  return { ...goal, targetKg: positive(v.targetKg, "target weight"), targetDate: v.targetDate };
}

const PHASES = ["lose", "maintain", "gain"] as const;
// The period fields of a goal. Each is optional; a value that doesn't fit is an error rather than silently dropped,
// so a bad import is refused before anything is written.
type PeriodFields = Pick<GoalPeriod, "phase" | "pacePct" | "path" | "strength" | "lifts" | "sessionsPerWeek" | "until" | "ended" | "revises" | "after">;
function readPeriod(v: Record<string, unknown>): PeriodFields {
  const out: PeriodFields = {};
  if (v.phase !== undefined) { if (!PHASES.includes(v.phase as never)) throw new Error("Invalid goal phase"); out.phase = v.phase as GoalPeriod["phase"]; }
  if (v.pacePct !== undefined) out.pacePct = numberIn(v.pacePct, "goal pace", -3, 3);
  if (v.path !== undefined) { if (v.path !== "percent" && v.path !== "linear") throw new Error("Invalid goal path"); out.path = v.path; }
  if (v.strength !== undefined) {
    const t = record(v.strength, "strength target");
    out.strength = t.kind === "hold" ? { kind: "hold", bandPct: numberIn(t.bandPct, "strength band", 0, 50) }
      : t.kind === "grow" ? { kind: "grow", pctPerMonth: numberIn(t.pctPerMonth, "strength rate", -20, 20) }
      : t.kind === "off" ? { kind: "off" } : (() => { throw new Error("Invalid strength target"); })();
  }
  if (v.lifts !== undefined) out.lifts = list(v.lifts, "lift targets").map(x => {
    const l = record(x, "lift target");
    return { exercise: text(l.exercise, "lift exercise"), kg: numberIn(l.kg, "lift weight", 0, 1000), reps: numberIn(l.reps, "lift reps", 1, 100),
      ...(l.by === undefined ? {} : { by: dateKey(l.by, "lift date") }) };
  });
  if (v.sessionsPerWeek !== undefined) out.sessionsPerWeek = numberIn(v.sessionsPerWeek, "sessions a week", 0, 14);
  for (const k of ["until", "ended"] as const) if (v[k] !== undefined) out[k] = dateKey(v[k], "goal " + k);
  for (const k of ["revises", "after"] as const) if (v[k] !== undefined) out[k] = identifier(v[k]);
  return out;
}
const dateKey = (v: unknown, field: string) => { if (!isDateKey(v)) throw new Error("Invalid " + field); return v; };

const EVENT_KEYS: Record<string, string> = {
  // A meal's first shape was one item with the meal's own id; those fields became the item.
  meal: "id kind at items per100 g foodId ref serving name src per base amt unit unitAmt", cook: "id kind at name recipeId ingredients cookedG serves done", discard: "id kind at cookId g",
  weigh: "id kind at kg photos context", intakeStatus: "id kind at status",
  goal: "id kind at from kcal split baseline targetKg targetDate phase pacePct path strength lifts sessionsPerWeek until ended revises after",
  workout: "id kind at name activeMs sets notes blocks status since pausedAt endedAt reportedKcal",
};
export function readEvent(value: unknown): Event {
  const v = record(value, "event");
  return keepUnknown(knownEvent(v), v, EVENT_KEYS[v.kind as string]);
}
function knownEvent(v: Record<string, unknown>): Event {
  const id = identifier(v.id), at = timestamp(v.at);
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
    case "weigh": {
      if (v.context !== undefined && v.context !== "wake" && v.context !== "day" && v.context !== "bed") throw new Error("Invalid weigh-in context");
      return { id, kind, at, kg: positive(v.kg, "weight"),
        photos: list(v.photos ?? [], "photos").map(p => text(p, "photo id")), ...(v.context === undefined ? {} : { context: v.context }) };
    }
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
  return keepUnknown({ ...readProfile(v), unit: v.unit, onboarded: v.onboarded, ...(profileHistory && { profileHistory }), ...(v.groupFoods === undefined ? {} : { groupFoods: v.groupFoods }),
    ...readBodySettings(v) }, v, SETTING_KEYS);
}
const SETTING_KEYS = "sex age heightCm activity bodyFat unit onboarded profileHistory groupFoods bodyFatSource waistCm bodyFatReadings wakeTime weighNudge notify rest training";
const METHODS = ["guide", "formula", "dexa", "scale", "tape"] as const;
const clock = (v: unknown, field: string) => { if (typeof v !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw new Error("Invalid " + field); return v; };
function readBodySettings(v: Record<string, unknown>): Partial<Settings> {
  const out: Partial<Settings> = {};
  if (v.bodyFatSource !== undefined) { if (!METHODS.includes(v.bodyFatSource as never)) throw new Error("Invalid body fat source"); out.bodyFatSource = v.bodyFatSource as Settings["bodyFatSource"]; }
  if (v.waistCm !== undefined) out.waistCm = numberIn(v.waistCm, "waist", 30, 250);
  if (v.bodyFatReadings !== undefined) out.bodyFatReadings = list(v.bodyFatReadings, "body fat readings").map(x => {
    const r = record(x, "body fat reading");
    if (!METHODS.includes(r.method as never)) throw new Error("Invalid body fat method");
    return { at: timestamp(r.at), pct: numberIn(r.pct, "body fat", 2, 70), method: r.method as BodyFatMethod };
  });
  if (v.wakeTime !== undefined) out.wakeTime = clock(v.wakeTime, "wake time");
  if (v.weighNudge !== undefined) {
    const n = record(v.weighNudge, "weigh-in nudge");
    if (typeof n.on !== "boolean") throw new Error("Invalid weigh-in nudge");
    out.weighNudge = { on: n.on, ...(n.time === undefined ? {} : { time: clock(n.time, "nudge time") }) };
  }
  if (v.notify !== undefined) {
    const n = record(v.notify, "notifications"), o: NonNullable<Settings["notify"]> = {};
    for (const k of ["meals", "workout", "budget"] as const) if (n[k] !== undefined) { if (typeof n[k] !== "boolean") throw new Error("Invalid notification setting"); o[k] = n[k] as boolean; }
    if (n.mealTimes !== undefined) { const t = record(n.mealTimes, "meal times"); o.mealTimes = {};
      for (const m of ["Breakfast", "Lunch", "Dinner"] as const) if (t[m] !== undefined) o.mealTimes[m] = clock(t[m], m.toLowerCase() + " time"); }
    out.notify = o;
  }
  if (v.training !== undefined) out.training = readTraining(v.training);
  if (v.rest !== undefined) out.rest = Object.fromEntries(Object.entries(record(v.rest, "rest times")).map(([k, s]) => [k, numberIn(s, "rest time", 0, 3600)]));
  if (v.bar !== undefined) out.bar = Object.fromEntries(Object.entries(record(v.bar, "bar weights")).map(([k, w]) => [k, numberIn(w, "bar weight", 0, 100)]));
  return out;
}

const weekdays = (v: unknown) => { const d = list(v, "training days").map(n => numberIn(n, "weekday", 0, 6)); if (d.some(n => !Number.isInteger(n)) || new Set(d).size !== d.length) throw new Error("Invalid training days"); return d.sort((a, b) => a - b); };
function readTraining(value: unknown): Training {
  const v = record(value, "training"); if (v.split !== undefined && !Object.hasOwn(SPLITS, v.split as string)) throw new Error("Invalid split");
  return keepUnknown({ days: weekdays(v.days), ...(v.split === undefined ? {} : { split: v.split as Split }), focus: list(v.focus ?? [], "focus").filter((g): g is Group => GROUPS.includes(g as Group)).slice(0, 2), rate: numberIn(v.rate ?? 0, "strength rate", -10, 10) }, v, "days split focus rate");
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
  return keepUnknown({
    id: identifier(v.id), name: text(v.name, "preset name"),
    exercises: list(v.exercises, "preset exercises").map((e) => {
      const x = record(e, "preset exercise"), rest = optionalNum(x.rest, "preset rest");
      return { name: text(x.name, "exercise name"), sets: list(x.sets, "preset sets").map(readPresetSet), ...(rest === undefined ? {} : { rest }) };
    }),
  ...(v.days === undefined ? {} : { days: weekdays(v.days) }), ...(v.plan === true ? { plan: true as const } : {}) }, v, "id name exercises days plan");
}

const PARTS_ = ["chest", "back", "legs", "shoulders", "arms", "core", "cardio", "other"] as const;
const TRACKS_ = ["load", "bodyweight", "assisted", "reps", "time", "distance"] as const;
const EQUIP_ = ["barbell", "dumbbell", "machine", "cable", "body", "kettlebell", "other"] as const;
export function readCustomExercise(value: unknown): CustomExercise {
  const v = record(value, "custom exercise");
  if (!PARTS_.includes(v.part as never) || !EQUIP_.includes(v.equip as never)) throw new Error("Invalid custom exercise");
  return keepUnknown({ id: identifier(v.id), name: text(v.name, "exercise name"), part: v.part as CustomExercise["part"], equip: v.equip as CustomExercise["equip"],
    ...(v.cardio === true ? { cardio: true as const } : {}), createdAt: timestamp(v.createdAt), ...(v.submittedAt === undefined ? {} : { submittedAt: timestamp(v.submittedAt) }),
    ...(TRACKS_.includes(v.tracks as never) ? { tracks: v.tracks as CustomExercise["tracks"] } : {}), ...(v.unilateral === true ? { unilateral: true as const } : {}),
    ...(typeof v.gear === "string" ? { gear: v.gear } : {}), ...(typeof v.grip === "string" ? { grip: v.grip } : {}),
    ...(Array.isArray(v.muscles) && v.muscles.length ? { muscles: v.muscles.filter((m): m is string => typeof m === "string") } : {}) }, v, "id name part equip cardio createdAt submittedAt tracks unilateral gear grip muscles");
}
// exercises is optional so older backups and older stores still read.
export type LogData = { settings: Settings; events: Event[]; foods: Food[]; recipes: Recipe[]; presets: Preset[]; exercises?: CustomExercise[] };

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
    exercises: v.exercises === undefined ? undefined : uniqueIds(list(v.exercises, "exercises").map(readCustomExercise), "exercise"),
  };
}
