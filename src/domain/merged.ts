import type { Published } from "./catalog";
import type { CustomExercise, Event, Preset } from "./types";
import { sameName } from "./exercises";
import { blockName } from "./training";

// Names you typed that review has since found to be an official exercise. The log keeps what you typed; everything reads
// it under the official name, so history, records and trends are one exercise's.
export type Merged = { event: <E extends Event>(e: E) => E; preset: (p: Preset) => Preset; own: (e: CustomExercise) => boolean };
export function merged(published: Published | undefined): Merged {
  const to = new Map((published?.exercises ?? []).flatMap(e => (e.replaces ?? []).filter(r => !sameName(r, e.name)).map(r => [key(r), e.name] as const)));
  const name = (n: string) => to.get(key(n)), done = new WeakMap<object, unknown>();
  // The same object for the same row, and the very row when nothing in it changes: what's drawn from it needn't redo.
  const once = <T extends object>(x: T, make: () => T): T => { let y = done.get(x) as T | undefined; if (!y) { y = make(); done.set(x, y); done.set(y, y); } return y; };
  return {
    event: e => e.kind !== "workout" || !to.size || !e.sets.some(s => name(s.exercise)) && !e.blocks?.some(b => name(blockName(b.key))) ? e : once(e, () => {
      const keys = new Set(e.blocks?.map(b => b.key).filter(k => !name(blockName(k))));
      const blocks = e.blocks?.map(b => {
        const n = name(blockName(b.key)); if (!n) return b;
        // Both were in this workout: a second block of the same exercise, as if it had been added twice.
        let k = n; for (let i = 2; keys.has(k); i++) k = `${n} #${i}`;
        keys.add(k); return { ...b, key: k };
      });
      return { ...e, sets: e.sets.map(s => { const n = name(s.exercise); return n ? { ...s, exercise: n } : s; }), ...(blocks ? { blocks } : {}) };
    }),
    preset: p => !p.exercises.some(x => name(x.name)) ? p : once(p, () => ({ ...p, exercises: p.exercises.map(x => { const n = name(x.name); return n ? { ...x, name: n } : x; }) })),
    own: e => !name(e.name),
  };
}
const key = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
