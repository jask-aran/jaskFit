// The built-in exercise list for the workout screens. An exercise is saved by its name (main's workout sets carry
// the name, not an id), so a name here is the key that ties a set to its history; don't rename one lightly.
// Cardio entries log time and distance; every other entry logs kg and reps.
export type Part = "chest" | "back" | "legs" | "shoulders" | "arms" | "core" | "cardio" | "other";
export type Equip = "barbell" | "dumbbell" | "machine" | "cable" | "body" | "kettlebell" | "other";
export type ExerciseDef = { name: string; part: Part; equip: Equip; cardio?: true };

const X = (name: string, part: Part, equip: Equip, cardio?: true): ExerciseDef => cardio ? { name, part, equip, cardio } : { name, part, equip };

export const LIBRARY: readonly ExerciseDef[] = [
  X("Bench press, barbell", "chest", "barbell"),
  X("Bench press, dumbbell", "chest", "dumbbell"),
  X("Incline bench press, barbell", "chest", "barbell"),
  X("Incline bench press, dumbbell", "chest", "dumbbell"),
  X("Incline bench press, Smith", "chest", "machine"),
  X("Bench press, Smith", "chest", "machine"),
  X("Incline chest press, machine", "chest", "machine"),
  X("Incline chest fly, dumbbell", "chest", "dumbbell"),
  X("Decline bench press, barbell", "chest", "barbell"),
  X("Chest press, machine", "chest", "machine"),
  X("Chest fly, dumbbell", "chest", "dumbbell"),
  X("Cable crossover", "chest", "cable"),
  X("Pec deck", "chest", "machine"),
  X("Push-up", "chest", "body"),
  X("Dip", "chest", "body"),
  X("Dip, assisted", "chest", "machine"),
  X("Deadlift, barbell", "back", "barbell"),
  X("Pull-up", "back", "body"),
  X("Pull-up, assisted", "back", "machine"),
  X("Pull-up, weighted", "back", "body"),
  X("Chin-up", "back", "body"),
  X("Lat pulldown, close grip", "back", "cable"),
  X("Lat pulldown, cable", "back", "cable"),
  X("Bent-over row, barbell", "back", "barbell"),
  X("One-arm row, dumbbell", "back", "dumbbell"),
  X("Seated row, cable", "back", "cable"),
  X("Row, machine", "back", "machine"),
  X("Chest-supported row, dumbbell", "back", "dumbbell"),
  X("Straight-arm pulldown, cable", "back", "cable"),
  X("Sumo deadlift, barbell", "back", "barbell"),
  X("T-bar row", "back", "barbell"),
  X("Pullover, dumbbell", "back", "dumbbell"),
  X("Back extension", "back", "body"),
  X("Shrug, dumbbell", "back", "dumbbell"),
  X("Back squat, barbell", "legs", "barbell"),
  X("Back squat, Smith", "legs", "machine"),
  X("Front squat, barbell", "legs", "barbell"),
  X("Goblet squat", "legs", "dumbbell"),
  X("Leg press", "legs", "machine"),
  X("Hack squat, machine", "legs", "machine"),
  X("Romanian deadlift, barbell", "legs", "barbell"),
  X("Romanian deadlift, dumbbell", "legs", "dumbbell"),
  X("Walking lunge, dumbbell", "legs", "dumbbell"),
  X("Step-up, dumbbell", "legs", "dumbbell"),
  X("Reverse lunge, dumbbell", "legs", "dumbbell"),
  X("Glute bridge", "legs", "body"),
  X("Cable kickback", "legs", "cable"),
  X("Hip adduction, machine", "legs", "machine"),
  X("Bulgarian split squat", "legs", "dumbbell"),
  X("Leg extension", "legs", "machine"),
  X("Lying leg curl", "legs", "machine"),
  X("Seated leg curl", "legs", "machine"),
  X("Hip thrust, barbell", "legs", "barbell"),
  X("Standing calf raise", "legs", "machine"),
  X("Seated calf raise", "legs", "machine"),
  X("Hip abduction, machine", "legs", "machine"),
  X("Overhead press, barbell", "shoulders", "barbell"),
  X("Shoulder press, dumbbell", "shoulders", "dumbbell"),
  X("Shoulder press, machine", "shoulders", "machine"),
  X("Arnold press, dumbbell", "shoulders", "dumbbell"),
  X("Front raise, dumbbell", "shoulders", "dumbbell"),
  X("Reverse pec deck", "shoulders", "machine"),
  X("Lateral raise, dumbbell", "shoulders", "dumbbell"),
  X("Lateral raise, cable", "shoulders", "cable"),
  X("Reverse fly, dumbbell", "shoulders", "dumbbell"),
  X("Face pull, cable", "shoulders", "cable"),
  X("Upright row, cable", "shoulders", "cable"),
  X("Bicep curl, barbell", "arms", "barbell"),
  X("Bicep curl, dumbbell", "arms", "dumbbell"),
  X("Hammer curl, dumbbell", "arms", "dumbbell"),
  X("Preacher curl", "arms", "machine"),
  X("Bicep curl, cable", "arms", "cable"),
  X("Bicep curl, EZ bar", "arms", "barbell"),
  X("Incline curl, dumbbell", "arms", "dumbbell"),
  X("Triceps pushdown, cable", "arms", "cable"),
  X("Triceps pushdown, rope", "arms", "cable"),
  X("Overhead triceps extension, cable", "arms", "cable"),
  X("Skull crusher, EZ bar", "arms", "barbell"),
  X("Close-grip bench press", "arms", "barbell"),
  X("Plank (seconds as reps)", "core", "body"),
  X("Cable crunch", "core", "cable"),
  X("Hanging leg raise", "core", "body"),
  X("Ab wheel rollout", "core", "body"),
  X("Russian twist", "core", "body"),
  X("Crunch", "core", "body"),
  X("Side plank (seconds as reps)", "core", "body"),
  X("Kettlebell swing", "other", "kettlebell"),
  X("Farmer's carry", "other", "dumbbell"),
  X("Rowing machine", "cardio", "machine", true),
  X("Exercise bike", "cardio", "machine", true),
  X("Treadmill", "cardio", "machine", true),
  X("Elliptical", "cardio", "machine", true),
];

export const PARTS: { v: Part; label: string }[] = [
  { v: "chest", label: "Chest" }, { v: "back", label: "Back" }, { v: "legs", label: "Legs" }, { v: "shoulders", label: "Shoulders" },
  { v: "arms", label: "Arms" }, { v: "core", label: "Core" }, { v: "cardio", label: "Cardio" }, { v: "other", label: "Other" },
];
const EQUIP: Record<Equip, string> = { barbell: "Barbell", dumbbell: "Dumbbell", machine: "Machine", cable: "Cable", body: "Bodyweight", kettlebell: "Kettlebell", other: "Other" };
export const EQUIPS = Object.keys(EQUIP) as Equip[];
export const partLabel = (p: Part) => PARTS.find(x => x.v === p)?.label ?? "Other";
export const equipLabel = (e: Equip) => EQUIP[e];
const key = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
export const sameName = (a: string, b: string) => key(a) === key(b);
export const findExercise = (name: string) => LIBRARY.find(e => sameName(e.name, name));
/** The file name of an exercise's figure (scripts/figures names them the same way). */
export const figureSlug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
