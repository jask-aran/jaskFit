import { LIBRARY, sameName, type Equip, type ExerciseDef, type Part } from "./exercises";

// Exercises as movements with variants, at the level lifters think in: incline bench press is its own movement, and
// barbell, dumbbell or Smith are its variants. Sets still carry the exercise name (older apps read it), and a name is
// a variant: "Incline bench press, dumbbell" is movement "Incline bench press", variant "Dumbbell". Names the library
// doesn't know (typed in a workout) are custom movements with one variant, so their history still works.
export type Pattern = "push" | "pull" | "legs" | "hinge" | "core" | "carry" | "cardio";
export type Tracks = "load" | "bodyweight" | "assisted" | "reps" | "time" | "distance";
export type Variant = { id: string; name: string; label: string; equipment: Equip; tracks: Tracks; unilateral?: true; source: "official" | "custom" };
export type Movement = { id: string; name: string; region: Part; pattern?: Pattern; variants: Variant[]; source: "official" | "custom" };
export type Catalog = { movements: Movement[]; variant: (name: string) => { movement: Movement; variant: Variant } };

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const split = (name: string) => { const i = name.lastIndexOf(", "); return i < 0 ? { base: name, label: "" } : { base: name.slice(0, i), label: name.slice(i + 2) }; };

// The movement pattern from the name, then the body part. Order matters: "leg curl" is legs before "curl" is pull.
const RULES: [RegExp, Pattern][] = [
  [/deadlift|hip thrust|back extension|good morning|kettlebell swing/i, "hinge"],
  [/squat|leg press|lunge|leg extension|leg curl|calf|abduction|adduction|step-up/i, "legs"],
  [/carry/i, "carry"],
  [/row|pull-up|chin-up|pulldown|pullover|shrug|curl|face pull|reverse fly/i, "pull"],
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

export function buildCatalog(library: readonly ExerciseDef[] = LIBRARY): Catalog {
  const movements = new Map<string, Movement>();
  const byName = new Map<string, { movement: Movement; variant: Variant }>();
  const key = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
  for (const def of library) {
    const { base, label } = split(def.name);
    const id = slug(base);
    const m = movements.get(id) ?? { id, name: base, region: def.part, pattern: patternOf(def.name, def.part), variants: [], source: "official" as const };
    const v: Variant = { id: `${id}.${slug(label || def.equip)}`, name: def.name, label: label || equipName(def.equip), equipment: def.equip,
      tracks: tracksOf(def), ...(/one-arm|single arm|single-arm|bulgarian/i.test(def.name) ? { unilateral: true as const } : {}), source: "official" };
    m.variants.push(v); movements.set(id, m); byName.set(key(def.name), { movement: m, variant: v });
  }
  const custom = new Map<string, { movement: Movement; variant: Variant }>();
  return {
    movements: [...movements.values()],
    variant(name: string) {
      const hit = byName.get(key(name)) ?? custom.get(key(name));
      if (hit) return hit;
      // A typed name: its own custom movement, unless its base matches an official movement (a new variant of it).
      const { base, label } = split(name.trim());
      const official = label ? movements.get(slug(base)) : undefined;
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
export const sameMovement = (a: string, b: string) => sameName(a, b) || CATALOG.variant(a).movement.id === CATALOG.variant(b).movement.id;
