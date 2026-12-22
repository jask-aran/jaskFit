import { withExtras, type Published } from "./catalog";
import { sameName, type Equip, type Part } from "./exercises";
import type { CustomExercise, Event, Preset } from "./types";

// Exercises that exist only as a name in a workout or a saved workout: not in the library, the published catalog or your
// own list. The name is all there is, so its body part and equipment are read from it where they can be.
const PREFIX = "typed:";
/** Made here from a typed name, so its body part and equipment are a guess to check in review. */
export const isTyped = (id: string) => id.startsWith(PREFIX);
const EQUIP: [RegExp, Equip][] = [[/\bbarbell|\bbb\b|ez[- ]bar|t-bar/i, "barbell"], [/dumbbell|\bdb\b/i, "dumbbell"], [/kettlebell|\bkb\b/i, "kettlebell"], [/cable|rope|pulldown|pushdown/i, "cable"],
  [/machine|smith|leg press|pec deck|hack squat|plate[- ]loaded/i, "machine"], [/body ?weight|push-?up|pull-?up|chin-?up|\bdips?\b|plank|crunch|sit-?up/i, "body"]];
const PART: [RegExp, Part][] = [[/\brun|treadmill|bike|cycl|rowing machine|elliptical|stair|\bwalk|swim|skipping|cardio/i, "cardio"], [/plank|crunch|sit-?up|\bab\b|\babs\b|core|twist|leg raise|knee raise/i, "core"],
  [/squat|leg|lunge|calf|hamstring|quad|glute|hip thrust|deadlift|adduct|abduct|step-?up/i, "legs"], [/bench|chest|fly|flye|pec|push-?up|\bdips?\b/i, "chest"],
  [/lateral raise|shoulder|overhead|\bohp\b|military|arnold|delt|front raise|upright row/i, "shoulders"], [/curl|tricep|bicep|skull|pushdown|forearm|wrist/i, "arms"], [/row|pulldown|pull-?up|chin-?up|\blat\b|\blats\b|shrug|back|pullover|face pull/i, "back"]];
const first = <T>(rules: [RegExp, T][], name: string) => rules.find(([re]) => re.test(name))?.[1];

export function typedExercises(events: readonly Event[], presets: readonly Preset[], own: readonly CustomExercise[], published?: Published): CustomExercise[] {
  const known = withExtras(published, own), out: CustomExercise[] = [];
  const see = (raw: string, cardio: boolean, at: number) => {
    const name = raw.trim().replace(/\s+/g, " ");
    // The catalog answers for any name; one it had to make up is what we're after.
    if (!name || name.length > 80 || own.some(e => sameName(e.name, name)) || known.movements.some(m => m.variants.some(v => sameName(v.name, name))) || known.variant(name).variant.source === "official" || out.some(e => sameName(e.name, name))) return;
    out.push({ id: PREFIX + name.toLowerCase(), name, part: cardio ? "cardio" : first(PART, name) ?? "other", equip: first(EQUIP, name) ?? "other", ...(cardio ? { cardio: true as const } : {}), createdAt: at });
  };
  for (const e of events) if (e.kind === "workout") for (const s of e.sets) see(s.exercise, s.kind === "cardio", e.at);
  for (const p of presets) for (const x of p.exercises) see(x.name, x.sets.some(s => s.min !== undefined || s.km !== undefined), Date.now());
  return out;
}
