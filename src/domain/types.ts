import type { Training } from "./program";
// The whole model. Three stores, all plain JSON:
//   foods    the things you eat, each with its macros per 100 g, per 100 ml or per serving
//   recipes  templates: ingredients and what they usually make
//   events   meals, cooks, discards, weigh-ins, intake confirmations, goal periods and workouts
// Days, weeks, the fridge and every total are worked out from these (domain/calc.ts); nothing derived is stored.
export type Macros = { kcal: number; p: number; c: number; f: number };

// A food's macros are quoted per its base: 100 g, 100 ml, or 1 serving. Units name other amounts of that base:
// "slice" = 30 on a g food, "pack" = 4 on a serving food.
export type Base = "g" | "ml" | "serving";
export type Unit = { label: string; amt: number };
export type Food = { id: string; name: string; brand?: string; barcode?: string; base: Base; per: Macros; units: Unit[];
  // From the shared barcode list, and only one person has said so yet. Gone once you save it as your own.
  unconfirmed?: true };

// An Entry is any amount of anything, wherever it appears: a food item in a meal, an ingredient in a cook or recipe.
// It says where it came from and keeps a copy of that source's macros, so editing a food later never rewrites history.
//   food    an amount of one of your foods
//   recipe  a dish: a portion of a recipe, given as grams of what the recipe makes (shown as a % of it)
//   cook    a dish from the fridge: grams of a cook's pot
//   quick   an estimate with no source
export type Source = { kind: "food"; id: string } | { kind: "recipe"; id: string } | { kind: "cook"; id: string } | { kind: "quick" };
// amt is always in the base unit. A named unit stores the conversion
// actually used at entry time. Old entries may have just the label.
export type Entry = {
  id: string; name: string; src: Source; base: Base; per: Macros;
  amt: number; unit?: string; unitAmt?: number;
};

// serves: how many servings the recipe makes, so a dish can be "1 serving" as well as a % of it.
export type Recipe = { id: string; name: string; ingredients: Entry[]; yieldG?: number; serves?: number };

// Events. A cook is a real pot: raw ingredients and what it weighed cooked. What's left of it is the fridge: its pot
// weight less what meals took from it and what was thrown out (Discard).
export type Meal = { id: string; kind: "meal"; at: number; items: Entry[] };
// done exists only for unfinished cooks from the original log format.
// serves splits the pot into portions (a portion is cookedG / serves).
export type Cook = { id: string; kind: "cook"; at: number; name: string; recipeId?: string; ingredients: Entry[]; cookedG: number; serves?: number; done?: false };
export type Discard = { id: string; kind: "discard"; at: number; cookId: string; g: number };
// context says when you stepped on: "wake" is after waking and the bathroom, before food or drink, the reading the
// expenditure model trusts most. Readings saved before contexts existed count as wake.
export type WeighContext = "wake" | "day" | "bed";
export type WeighIn = { id: string; kind: "weigh"; at: number; kg: number; photos: string[]; context?: WeighContext };
// A goal runs from its day until the next one starts: a daily budget and how it splits into macros (percent of energy).
// With a target weight (and date) it was set as "weight by date"; without one, as "set my intake".
// A goal period has three linked parts: body (weight or intake), strength and training. Every field after baseline
// is optional, so goals saved before periods existed still read, and an older app still opens a newer log.
export type Phase = "lose" | "maintain" | "gain";
export type StrengthTarget =
  | { kind: "hold"; bandPct: number }       // index stays within 100 ± bandPct of its start
  | { kind: "grow"; pctPerMonth: number }   // index follows 100 × (1 + pct/100) ^ months
  | { kind: "off" };
export type LiftTarget = { exercise: string; kg: number; reps: number; by?: string };
export type GoalPeriod = {
  id: string; kind: "goal"; at: number; from: string; kcal: number; split: Omit<Macros, "kcal">;
  baseline?: { kg: number; maintenance: number; strength?: number; activity?: Activity; bodyFat?: number };
  phase?: Phase;
  pacePct?: number;             // % of body weight a week the period was planned at (negative loses)
  path?: "percent" | "linear";  // how the weight path is drawn; missing reads as linear (as saved before)
  strength?: StrengthTarget;    // missing: the default for the phase
  lifts?: LiftTarget[];
  sessionsPerWeek?: number;
  until?: string;               // end day for an intake goal
  ended?: string;               // day a goal was ended early by hand
  revises?: string;             // id of the goal this one changes
  after?: string;               // queued: starts the day after that goal ends
} & ({ targetKg: number; targetDate: string } | { targetKg?: never; targetDate?: never });
// An explicit day-level decision takes precedence over the inference made
// from meals. With no event the estimator infers coverage from the log.
export type IntakeStatus = { id: string; kind: "intakeStatus"; at: number; status: "complete" | "partial" };
// doneAt: when it was ticked. doneMs: what the workout's clock said then, which leaves out pauses.
export type ExerciseSet = { exercise: string; doneAt?: number; doneMs?: number } & (
  | { kind: "strength"; reps: number; loadKg: number; warmup?: boolean; rir?: number;
      // Optional details, all readable by older apps (they drop them): a drop or failure set, the side of a one-sided
      // lift, the assistance on an assisted lift, your trend weight for bodyweight lifts.
      type?: "drop" | "failure"; side?: "left" | "right"; assistKg?: number; bodyKg?: number }
  | { kind: "cardio"; durationSec: number; distanceM?: number }
);
export type WorkoutSet = ExerciseSet & { id: string };
// activeMs is time already banked. Only running sessions have a live clock.
// No background timer is required to survive a reload or an app suspension.
// The workout's layout: its blocks in order, which set is in which, and each block's rest. Saved in the log so another
// device (or a cleared phone) shows the same order and can tell a repeated exercise's blocks apart. Optional: older
// workouts and older apps go by the set order.
export type WorkoutBlock = { key: string; sets: string[]; rest?: number };
export type Workout = {
  id: string; kind: "workout"; at: number; name: string; sets: WorkoutSet[]; activeMs: number; notes?: string; blocks?: WorkoutBlock[];
} & (
  | { status: "running"; since: number }
  | { status: "paused"; pausedAt: number }
  | { status: "completed"; endedAt: number; reportedKcal?: number }
);
export type Event = Meal | Cook | Discard | WeighIn | GoalPeriod | IntakeStatus | Workout;
// A saved workout (a preset): its exercises in order, each with the numbers to fill its sets with. Starting one makes
// a new workout whose plan is these rows; nothing is logged until a set is ticked.
export type PresetSet = { kg?: number; reps?: number; warm?: boolean; min?: number; km?: number };
export type PresetExercise = { name: string; sets: PresetSet[]; rest?: number };
// days: the weekdays it's planned for (0 is Monday). plan: made by the Training page, which replaces it when you change
// the plan; workouts you saved yourself don't have it and are never touched.
export type Preset = { id: string; name: string; exercises: PresetExercise[]; days?: number[]; plan?: true };

// An exercise you added that the built-in list doesn't have. Saved in the log (root/exercises, beside presets), used
// at once, and sent for review to join the shared catalog (services/catalogSync.ts). submittedAt marks it sent.
export type CustomExercise = { id: string; name: string; part: "chest" | "back" | "legs" | "shoulders" | "arms" | "core" | "cardio" | "other";
  equip: "barbell" | "dumbbell" | "machine" | "cable" | "body" | "kettlebell" | "other"; cardio?: true; createdAt: number; submittedAt?: number;
  tracks?: "load" | "bodyweight" | "assisted" | "reps" | "time" | "distance"; unilateral?: true; muscles?: string[];
  // The exact equipment where `equip` is broader (Smith, Plate-loaded, Band), and the grip.
  gear?: string; grip?: string };

export type Activity = 1.2 | 1.375 | 1.55 | 1.725 | 1.9;
export type Profile = { sex: "m" | "f"; age: number; heightCm: number; activity: Activity; bodyFat?: number };
// How the starting body fat was found, which sets how sure the expenditure model is of it, and later readings.
export type BodyFatMethod = "guide" | "formula" | "dexa" | "scale" | "tape";
export type BodyFatReading = { at: number; pct: number; method: BodyFatMethod };
export type Settings = Profile & {
  unit: "kcal" | "kJ"; onboarded: boolean;
  // No longer used: search once folded near-identical foods. Kept so an older log still reads and writes back whole.
  groupFoods?: boolean;
  // Your rest for each exercise, in seconds, by its name in lower case.
  rest?: Record<string, number>;
  // The bar you load for each exercise, in kg, by its name in lower case; 0 for none.
  bar?: Record<string, number>;
  // Your training week (Training page): the days, split and focus the workouts were made from.
  training?: Training;
  // One previous profile per effective date, end-exclusive. No rows on a fresh install.
  profileHistory?: { before: string; profile: Profile }[];
  bodyFatSource?: BodyFatMethod;
  waistCm?: number;
  bodyFatReadings?: BodyFatReading[];
  wakeTime?: string;                              // "07:00", to guess a weigh-in's context and time the nudge
  weighNudge?: { on: boolean; time?: string };    // the morning weigh-in nudge (on unless switched off)
  // Notifications, each on unless switched off: meal-time nudges (at the start of each meal window you set, skipped
  // once that meal is logged), the live workout notification, and a notice when the budget changes.
  notify?: { meals?: boolean; mealTimes?: Partial<Record<"Breakfast" | "Lunch" | "Dinner", string>>; workout?: boolean; budget?: boolean };
};
export const DEFAULT_SETTINGS: Settings = { sex: "m", age: 30, heightCm: 178, activity: 1.375, unit: "kcal", onboarded: false };
