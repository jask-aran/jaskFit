import { LIBRARY, sameName, type Equip, type ExerciseDef, type Part } from "./exercises";

// Exercises as movements with variants, at the level lifters think in: incline bench press is its own movement, and
// barbell, dumbbell or Smith are its variants. Sets still carry the exercise name (older apps read it), and a name is
// a variant: "Incline bench press, dumbbell" is movement "Incline bench press", variant "Dumbbell". Names the library
// doesn't know (typed in a workout) are custom movements with one variant, so their history still works.
export type Pattern = "push" | "pull" | "legs" | "hinge" | "core" | "carry" | "cardio";
export type Tracks = "load" | "bodyweight" | "assisted" | "reps" | "time" | "distance";
export type Variant = { id: string; name: string; label: string; equipment: Equip; gear?: string; grip?: string; tracks: Tracks; unilateral?: true; source: "official" | "custom" };
export type Movement = { id: string; name: string; region: Part; pattern?: Pattern; variants: Variant[]; muscles?: string[]; source: "official" | "custom" };
// The muscles a movement works, the main one first, from its name; then its body part. The first rule that matches wins.
const MUSCLE_RULES: [RegExp, string[]][] = [
  [/straight-arm/i, ["Lats"]], [/reverse pec/i, ["Rear delts", "Upper back"]], [/adduction/i, ["Adductors"]], [/glute bridge|kickback/i, ["Glutes", "Hamstrings"]], [/step-up/i, ["Quads", "Glutes"]], [/side plank/i, ["Obliques", "Abs"]],
  [/arnold/i, ["Front delts", "Side delts", "Triceps"]], [/front raise/i, ["Front delts"]],
  [/incline.*(press|bench)/i, ["Upper chest", "Front delts", "Triceps"]], [/close-grip bench/i, ["Triceps", "Chest", "Front delts"]],
  [/bench press|chest press|push-up|decline/i, ["Chest", "Front delts", "Triceps"]], [/^dip/i, ["Chest", "Triceps", "Front delts"]], [/chest fly|crossover|pec deck/i, ["Chest"]],
  [/pulldown|pull-up/i, ["Lats", "Upper back", "Biceps"]], [/chin-up/i, ["Lats", "Biceps"]], [/pullover/i, ["Lats"]],
  [/upright row/i, ["Side delts", "Traps"]], [/face pull|reverse fly/i, ["Rear delts", "Upper back"]], [/rowing machine/i, []], [/row/i, ["Upper back", "Lats", "Biceps"]], [/shrug/i, ["Traps"]],
  [/romanian/i, ["Hamstrings", "Glutes", "Lower back"]], [/deadlift/i, ["Glutes", "Hamstrings", "Lower back"]], [/back extension/i, ["Lower back", "Glutes"]], [/hip thrust|kettlebell swing/i, ["Glutes", "Hamstrings"]],
  [/leg extension/i, ["Quads"]], [/leg curl/i, ["Hamstrings"]], [/calf/i, ["Calves"]], [/abduction/i, ["Glutes"]], [/squat|leg press|lunge/i, ["Quads", "Glutes"]],
  [/lateral raise/i, ["Side delts"]], [/overhead press|shoulder press/i, ["Front delts", "Side delts", "Triceps"]], [/triceps|skull|pushdown/i, ["Triceps"]],
  [/hammer curl/i, ["Biceps", "Forearms"]], [/curl/i, ["Biceps"]], [/carry/i, ["Forearms", "Traps"]], [/twist/i, ["Obliques", "Abs"]],
];
const PART_MUSCLES: Partial<Record<Part, string[]>> = { chest: ["Chest"], back: ["Upper back"], legs: ["Quads"], shoulders: ["Side delts"], arms: ["Biceps"], core: ["Abs"] };
export const musclesOf = (m: Pick<Movement, "name" | "region" | "muscles">): string[] => m.muscles ?? MUSCLE_RULES.find(([re]) => re.test(m.name))?.[1] ?? PART_MUSCLES[m.region] ?? [];
// What to pick from for each body part.
export const MUSCLES: Partial<Record<Part, string[]>> = { chest: ["Chest", "Upper chest", "Front delts", "Triceps"], back: ["Lats", "Upper back", "Rear delts", "Biceps", "Traps", "Lower back", "Forearms"],
  legs: ["Quads", "Hamstrings", "Glutes", "Calves"], shoulders: ["Front delts", "Side delts", "Rear delts", "Triceps"], arms: ["Biceps", "Triceps", "Forearms"], core: ["Abs", "Obliques", "Lower back"] };
export type Catalog = { movements: Movement[]; variant: (name: string) => { movement: Movement; variant: Variant } };

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const split = (name: string) => { const i = name.lastIndexOf(", "); return i < 0 ? { base: name, label: "" } : { base: name.slice(0, i), label: name.slice(i + 2) }; };

// The movement pattern from the name, then the body part. Order matters: "leg curl" is legs before "curl" is pull.
const RULES: [RegExp, Pattern][] = [
  [/deadlift|hip thrust|glute bridge|kickback|back extension|good morning|kettlebell swing/i, "hinge"],
  [/squat|leg press|lunge|leg extension|leg curl|calf|abduction|adduction|step-up/i, "legs"],
  [/carry/i, "carry"],
  [/row|pull-up|chin-up|pulldown|pullover|shrug|curl|face pull|reverse fly|reverse pec/i, "pull"],
  [/press|bench|fly|crossover|pec deck|push-up|dip|raise|triceps|skull|pushdown|extension/i, "push"],
];
export function patternOf(name: string, part: Part): Pattern | undefined {
  if (part === "cardio") return "cardio";
  if (part === "core") return "core";
  return RULES.find(([re]) => re.test(name))?.[1];
}
export function tracksOf(def: Pick<ExerciseDef, "name" | "equip" | "cardio" | "part">): Tracks {
  if (def.cardio) return "distance";
  if (/assisted/i.test(def.name)) return "assisted";
  if (/seconds/i.test(def.name)) return "time";
  if (def.equip === "body") return /weighted/i.test(def.name) || def.part !== "core" ? "bodyweight" : "reps";
  return "load";
}

// A published catalog (exercises.json, from the review in chat) can add names and say which custom names it replaces,
// so old sets resolve to the official variant without rewriting any workout.
export type Published = { version: number; exercises: (ExerciseDef & { replaces?: string[] })[] };
export function readPublished(value: unknown): Published | undefined {
  if (!value || typeof value !== "object") return undefined;
  const v = value as Record<string, unknown>;
  if (typeof v.version !== "number" || !Array.isArray(v.exercises)) return undefined;
  const parts = ["chest", "back", "legs", "shoulders", "arms", "core", "cardio", "other"], equips = ["barbell", "dumbbell", "machine", "cable", "body", "kettlebell", "other"];
  const exercises = v.exercises.flatMap(x => {
    const e = x as Record<string, unknown>;
    if (typeof e.name !== "string" || !e.name.trim() || !parts.includes(e.part as string) || !equips.includes(e.equip as string)) return [];
    return [{ name: e.name.trim(), part: e.part as Part, equip: e.equip as Equip, ...(e.cardio === true ? { cardio: true as const } : {}),
      ...(Array.isArray(e.replaces) ? { replaces: e.replaces.filter((r): r is string => typeof r === "string") } : {}) }];
  });
  return { version: v.version, exercises };
}
type Extra = { tracks?: Tracks; unilateral?: true; muscles?: string[]; gear?: string; grip?: string };
type Def = ExerciseDef & Extra & { replaces?: string[]; mine?: true };
export function buildCatalog(library: readonly Def[] = LIBRARY): Catalog {
  const movements = new Map<string, Movement>();
  const byName = new Map<string, { movement: Movement; variant: Variant }>();
  const key = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
  for (const def of library) {
    const { base, label } = split(def.name);
    const id = slug(base);
    const m = movements.get(id) ?? { id, name: base, region: def.part, pattern: patternOf(def.name, def.part), variants: [], ...(def.muscles?.length ? { muscles: def.muscles } : {}), source: def.mine ? "custom" as const : "official" as const };
    const v: Variant = { id: `${id}.${slug(label || def.equip)}`, name: def.name, label: label || def.gear || equipName(def.equip), equipment: def.equip, ...(def.gear ? { gear: def.gear } : {}), ...(def.grip ? { grip: def.grip } : {}),
      tracks: def.tracks ?? tracksOf(def), ...(def.unilateral || /one-arm|single arm|single-arm|bulgarian/i.test(def.name) ? { unilateral: true as const } : {}), source: def.mine ? "custom" : "official" };
    m.variants.push(v); movements.set(id, m); byName.set(key(def.name), { movement: m, variant: v });
    for (const old of def.replaces ?? []) if (!byName.has(key(old))) byName.set(key(old), { movement: m, variant: v });
  }
  const custom = new Map<string, { movement: Movement; variant: Variant }>();
  return {
    movements: [...movements.values()],
    variant(name: string) {
      const hit = byName.get(key(name)) ?? custom.get(key(name));
      if (hit) return hit;
      // A typed name: its own custom movement, unless its base matches an official movement (a variant of it).
      const { base, label } = split(name.trim());
      const official = movements.get(slug(base));
      const movement: Movement = official ?? { id: "custom." + slug(name), name: base, region: "other", pattern: patternOf(name, "other"), variants: [], source: "custom" };
      const variant: Variant = { id: movement.id + "." + slug(label || "custom"), name, label: label || "Custom", equipment: "other",
        tracks: /assisted/i.test(name) ? "assisted" : "load", source: "custom" };
      const out = { movement, variant };
      custom.set(key(name), out);
      return out;
    },
  };
}
const equipName = (e: Equip) => ({ barbell: "Barbell", dumbbell: "Dumbbell", machine: "Machine", cable: "Cable", body: "Bodyweight", kettlebell: "Kettlebell", other: "Other" })[e];
export const CATALOG = buildCatalog();
// The library, then what the published catalog adds, then your own exercises: the first name wins.
export function withExtras(published: Published | undefined, custom: readonly (ExerciseDef & Extra)[]) {
  // An official exercise can also be published again, to say which typed names it stands for.
  const low = (s: string) => s.trim().toLowerCase(), says = new Map((published?.exercises ?? []).map(e => [low(e.name), e.replaces]));
  const seen = new Set(LIBRARY.map(e => low(e.name))), all: Def[] = LIBRARY.map(e => says.get(low(e.name)) ? { ...e, replaces: says.get(low(e.name)) } : e);
  const mine = custom.map(e => ({ name: e.name, part: e.part, equip: e.equip, ...(e.cardio ? { cardio: true as const } : {}), ...(e.tracks ? { tracks: e.tracks } : {}), ...(e.unilateral ? { unilateral: e.unilateral } : {}), ...(e.muscles ? { muscles: e.muscles } : {}), ...(e.gear ? { gear: e.gear } : {}), ...(e.grip ? { grip: e.grip } : {}), mine: true as const }));
  for (const e of [...(published?.exercises ?? []), ...mine]) { const k = e.name.trim().toLowerCase(); if (!seen.has(k)) { seen.add(k); all.push(e); } }
  return buildCatalog(all);
}
export const sameMovement = (a: string, b: string) => sameName(a, b) || CATALOG.variant(a).movement.id === CATALOG.variant(b).movement.id;
