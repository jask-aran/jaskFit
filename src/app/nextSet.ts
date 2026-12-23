import { blockName, exerciseOrder, loggedIds, rowsFor, type Plan } from "../domain/training";
import { twoPart } from "./names";
import type { Workout as WorkoutT } from "../domain/types";

/** The first set not ticked yet, in the workout's order: what the rest strip and the workout bar say is next. */
export function nextSet(x: WorkoutT | undefined, plan: Plan) {
  if (!x) return undefined;
  const done = loggedIds(x);
  for (const key of exerciseOrder(x, plan)) {
    let work = 0; const rows = rowsFor(x, plan, key);
    for (const row of rows) { if (!row.warm) work++; if (!done.has(row.id)) return { exercise: blockName(key), row, at: rows.indexOf(row), move: twoPart(blockName(key)).move, set: row.warm ? "W" : String(work), of: rows.filter(r => !r.warm).length }; }
  }
  return undefined;
}
