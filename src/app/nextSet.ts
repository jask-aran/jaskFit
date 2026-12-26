import { catalog, state } from "./log";
import { blockName, exerciseOrder, fill, fmtPair, loggedIds, previousFor, rowsFor, setFromRow, type Plan } from "../domain/training";
import { twoPart } from "./names";
import type { Workout as WorkoutT } from "../domain/types";

/** The set to do next, as the marked row, the foot, the workout bar and the phone's notification have it: the next one down
    from the set ticked last, so exercises can be done in any order. With that exercise done it's the first left after it, then
    before it. load: the row's own figures, or last time's; "" when there isn't enough to tick it. */
export function nextSet(x: WorkoutT | undefined, plan: Plan) {
  if (!x) return undefined;
  const done = loggedIds(x), blocks = exerciseOrder(x, plan).map(key => ({ key, rows: rowsFor(x, plan, key) }));
  const last = x.sets.reduce<{ id: string; doneAt?: number } | undefined>((a, s) => (s.doneAt ?? 0) >= (a?.doneAt ?? 0) ? s : a, undefined)?.id;
  const from = Math.max(0, blocks.findIndex(b => b.rows.some(r => r.id === last))), after = (blocks[from]?.rows.findIndex(r => r.id === last) ?? -1) + 1;
  for (const { key, rows } of [...blocks.slice(from), ...blocks.slice(0, from)]) {
    const start = key === blocks[from].key ? after : 0, row = rows.slice(start).find(r => !done.has(r.id)) ?? rows.find(r => !done.has(r.id)); if (!row) continue;
    const at = rows.indexOf(row), exercise = blockName(key), { tracks } = catalog().variant(exercise).variant, set = setFromRow(fill(row, previousFor(state.events, exercise, x.at)?.[at]), exercise, tracks === "distance", tracks);
    return { block: key, exercise, row, at, move: twoPart(exercise).move, set: row.warm ? "W" : String(rows.slice(0, at + 1).filter(r => !r.warm).length), of: rows.filter(r => !r.warm).length, load: typeof set === "string" ? "" : fmtPair(set, tracks) };
  }
  return undefined;
}
