import { musclesOf, type Catalog } from "./catalog";
import { addDays, dateKey } from "./calendar";
import { isHard } from "./strength";
import type { Event } from "./types";

// A training week from a strength goal (Training goal board): how many hard sets each muscle needs, a split for the
// days you train, and workouts whose sets add up to it. Pure: the Training page shows it, and saving makes presets.
export const GROUPS = ["Chest", "Back", "Quads", "Hamstrings", "Glutes", "Shoulders", "Biceps", "Triceps"] as const;
export type Group = typeof GROUPS[number];
export const SPLITS = { full: "Full body", upper: "Upper / lower", ppl: "Push / pull / legs" } as const;
export type Split = keyof typeof SPLITS;
export type Training = { days: number[]; split?: Split; focus: Group[]; rate: number };
export type Planned = { name: string; days: number[]; exercises: { name: string; sets: number }[] };
export type SetTarget = { group: Group; lo: number; hi: number; focus?: true };

const GROUP_OF: Record<string, Group> = { Chest: "Chest", "Upper chest": "Chest", Lats: "Back", "Upper back": "Back", Traps: "Back", Quads: "Quads", Hamstrings: "Hamstrings", Glutes: "Glutes",
  "Front delts": "Shoulders", "Side delts": "Shoulders", "Rear delts": "Shoulders", Biceps: "Biceps", Triceps: "Triceps" };
// What one set of an exercise counts for: a whole set for its main muscle, half for the others it works.
export function worked(name: string, cat: Catalog) {
  const out = new Map<Group, number>();
  musclesOf(cat.variant(name).movement).forEach((m, i) => { const g = GROUP_OF[m]; if (g) out.set(g, Math.max(out.get(g) ?? 0, i ? 0.5 : 1)); });
  return out;
}
export function setsPerWeek(events: readonly Event[], through: string, cat: Catalog, weeks = 4) {
  const from = addDays(through, 1 - weeks * 7), out = new Map<Group, number>();
  for (const e of events) if (e.kind === "workout" && e.status === "completed" && dateKey(e.at) >= from && dateKey(e.at) <= through)
    for (const s of e.sets) if (isHard(s)) for (const [g, n] of worked(s.exercise, cat)) out.set(g, (out.get(g) ?? 0) + n / weeks);
  return out;
}
// Hard sets a week for each muscle. A rule of thumb, not a measurement: about 6 to 10 keeps what you have, each 1% a
// month of strength asks for one more, and a focus muscle gets four more.
export const HOLD_SETS = 6, FOCUS_SETS = 4, SPREAD = 4;
export const setTargets = (rate: number, focus: readonly Group[]): SetTarget[] => GROUPS.map(group => {
  const lo = Math.round(HOLD_SETS + Math.min(6, Math.max(0, rate))) + (focus.includes(group) ? FOCUS_SETS : 0); return { group, lo, hi: lo + SPREAD, ...(focus.includes(group) ? { focus: true as const } : {}) }; });

export const suggestSplit = (days: number): Split => days <= 3 ? "full" : days === 4 ? "upper" : "ppl";
// Each place in a workout: the movements that fill it, and what to use when you haven't been doing one.
const SLOT = {
  bench: [/^(bench press|chest press|decline)/i, "Bench press, barbell"], incline: [/^incline/i, "Incline bench press, dumbbell"], ohp: [/^(overhead|shoulder) press/i, "Shoulder press, dumbbell"],
  raise: [/^lateral raise/i, "Lateral raise, dumbbell"], rear: [/^(face pull|reverse fly)/i, "Face pull, cable"], row: [/^(?!upright|rowing).*\brow\b/i, "Bent-over row, barbell"], pull: [/pulldown|pull-up|chin-up/i, "Lat pulldown, cable"],
  curl: [/^(bicep|hammer|preacher) curl/i, "Bicep curl, dumbbell"], tri: [/triceps|skull|close-grip/i, "Triceps pushdown, cable"], squat: [/squat/i, "Back squat, barbell"], hinge: [/^romanian/i, "Romanian deadlift, barbell"],
  press: [/^leg press|lunge/i, "Leg press"], thrust: [/^hip thrust/i, "Hip thrust, barbell"], ham: [/leg curl/i, "Seated leg curl"], calf: [/calf/i, "Standing calf raise"],
} as const satisfies Record<string, readonly [RegExp, string]>;
type Slot = keyof typeof SLOT;
const DAYS: Record<Split, [string, Slot[]][]> = {
  full: [["Full body A", ["squat", "bench", "row", "raise", "curl"]], ["Full body B", ["hinge", "ohp", "pull", "ham", "tri"]], ["Full body C", ["press", "incline", "row", "thrust", "curl"]]],
  upper: [["Upper A", ["bench", "row", "ohp", "pull", "curl", "tri"]], ["Lower A", ["squat", "hinge", "ham", "calf"]], ["Upper B", ["incline", "pull", "raise", "row", "tri", "curl"]], ["Lower B", ["press", "thrust", "ham", "calf"]]],
  ppl: [["Push", ["bench", "ohp", "incline", "raise", "tri"]], ["Pull", ["pull", "row", "rear", "curl"]], ["Legs", ["squat", "hinge", "press", "ham", "calf"]]],
};
// The workouts in the order they fall in the week. With more days than workouts they come round again.
export function weekOf(days: readonly number[], split: Split): { name: string; days: number[]; slots: Slot[] }[] {
  const kinds = DAYS[split], out = new Map<string, { name: string; days: number[]; slots: Slot[] }>();
  [...days].sort((a, b) => a - b).forEach((d, i) => { const [name, slots] = kinds[i % kinds.length], w = out.get(name) ?? { name, days: [], slots }; w.days.push(d); out.set(name, w); });
  return [...out.values()];
}
// A focus muscle gets a lift of its own wherever it's already trained (for glutes, squats and hinges count), so its sets don't come with other muscles' too.
const EXTRA: Record<Group, readonly [RegExp, string]> = { Chest: [/fly|crossover|pec deck/i, "Cable crossover"], Back: [/^pullover|^seated row|^row$/i, "Seated row, cable"], Quads: [/^leg extension/i, "Leg extension"], Hamstrings: [/leg curl/i, "Lying leg curl"],
  Glutes: [/abduction/i, "Hip abduction, machine"], Shoulders: [/^lateral raise/i, "Lateral raise, cable"], Biceps: [/^(hammer|preacher) curl/i, "Hammer curl, dumbbell"], Triceps: [/^overhead triceps|skull/i, "Overhead triceps extension, cable"] };
// Fill each place with the lift you've done most of that kind over the last 8 weeks.
export function pickLifts(slots: readonly Slot[], events: readonly Event[], through: string, cat: Catalog, focus: readonly Group[] = []) {
  const from = addDays(through, -55), done = new Map<string, number>();
  for (const e of events) if (e.kind === "workout" && e.status === "completed" && dateKey(e.at) >= from && dateKey(e.at) <= through) for (const s of e.sets) if (isHard(s)) { const n = cat.variant(s.exercise).variant.name; done.set(n, (done.get(n) ?? 0) + 1); }
  const yours = [...done].sort((a, b) => b[1] - a[1]).map(([n]) => n), out: string[] = [];
  const fill = ([re, fallback]: readonly [RegExp, string]) => { const name = yours.find(n => re.test(cat.variant(n).movement.name) && !out.includes(n)) ?? fallback; if (!out.includes(name)) out.push(name); };
  for (const slot of slots) fill(SLOT[slot]);
  for (const g of focus) if (out.some(n => (worked(n, cat).get(g) ?? 0) >= (g === "Glutes" ? 0.5 : 1))) fill(EXTRA[g]);
  return out;
}
export function weekSets(week: readonly Planned[], cat: Catalog) {
  const out = new Map<Group, number>();
  for (const w of week) for (const x of w.exercises) for (const [g, n] of worked(x.name, cat)) out.set(g, (out.get(g) ?? 0) + n * x.sets * w.days.length);
  return out;
}
// Lifts the plan picked itself, less any that only push a muscle past its range: with everything at two sets, drop the one
// that helps most while no muscle falls under its target for it. `keep` are workouts whose lifts you chose.
export function trim(week: readonly { name: string; days: number[]; lifts: string[] }[], targets: readonly SetTarget[], cat: Catalog, keep: (workout: string) => boolean = () => false) {
  const out = week.map(w => ({ ...w, lifts: [...w.lifts] }));
  const sums = weekSets(out.map(w => ({ name: w.name, days: w.days, exercises: w.lifts.map(name => ({ name, sets: 2 })) })), cat);
  for (;;) {
    let best: { w: typeof out[number]; name: string; gain: number } | undefined;
    for (const w of out) if (!keep(w.name) && w.lifts.length > 3) for (const name of w.lifts) {
      const adds = worked(name, cat); let gain = 0, short = false;
      for (const t of targets) { const a = (adds.get(t.group) ?? 0) * 2 * w.days.length, n = sums.get(t.group) ?? 0; if (!a) continue; gain += Math.max(0, n - t.hi) - Math.max(0, n - a - t.hi); short ||= n - a < t.lo; }
      if (!short && gain > (best?.gain ?? 0)) best = { w, name, gain };
    }
    if (!best) return out;
    const { w, name } = best; w.lifts = w.lifts.filter(n => n !== name);
    for (const [g, n] of worked(name, cat)) sums.set(g, sums.get(g)! - n * 2 * w.days.length);
  }
}
// Give every lift two sets, then add one at a time where it closes the most of what's missing without pushing another
// muscle over its range. `fixed` are the counts you set by hand, which stay.
export const MAX_SETS = 5, MAX_SESSION = 24;
export function balance(week: readonly { name: string; days: number[]; lifts: string[] }[], targets: readonly SetTarget[], cat: Catalog, fixed: (workout: string, lift: string) => number | undefined = () => undefined): Planned[] {
  const out: Planned[] = week.map(w => ({ name: w.name, days: w.days, exercises: w.lifts.map(name => ({ name, sets: fixed(w.name, name) ?? 2 })) })), sums = weekSets(out, cat);
  const miss = (t: SetTarget, n: number) => (t.focus ? 2 : 1) * Math.max(0, (t.lo + t.hi) / 2 - n) + 1.5 * Math.max(0, n - t.hi);
  for (let step = 0; step < 200; step++) {
    let best: { w: Planned; i: number; gain: number } | undefined;
    for (const w of out) {
      if (w.exercises.reduce((n, x) => n + x.sets, 0) >= MAX_SESSION) continue;
      w.exercises.forEach((x, i) => {
        if (x.sets >= MAX_SETS || fixed(w.name, x.name) !== undefined) return;
        const adds = worked(x.name, cat), gain = targets.reduce((n, t) => { const a = adds.get(t.group); if (!a) return n; const now = sums.get(t.group) ?? 0; return n + miss(t, now) - miss(t, now + a * w.days.length); }, 0) / w.days.length - x.sets * 0.05;
        if (gain > 0.3 && (!best || gain > best.gain + 1e-9)) best = { w, i, gain };
      });
    }
    if (!best) break;
    const x = best.w.exercises[best.i]; x.sets++;
    for (const [g, n] of worked(x.name, cat)) sums.set(g, (sums.get(g) ?? 0) + n * best.w.days.length);
  }
  return out;
}
