import { catalog, state } from "../log";
import { createMemo } from "solid-js";
import { sameName } from "../../domain/exercises";
import { workouts } from "../../domain/workout";
import { byDay, prsIn, sessions } from "../../domain/progress";

export function movementPageModel(p: { exercise: string }) {
  const m = () => catalog().variant(p.exercise).movement;
  // A typed name nobody lists has itself as its only variant.
  const variants = createMemo(() => { const v = catalog().variant(p.exercise).variant, all = m().variants; return all.some(x => sameName(x.name, v.name)) ? all : [...all, v]; });
  const rows = createMemo(() => { const since = Date.now() - 30 * 864e5, recent = workouts(state.events).filter(w => w.status === "completed" && w.at >= since);
    return variants().map(v => {
      const list = byDay(sessions(state.events, v.name)), last = list.at(-1), pts = list.map(s => s.e1rm ?? s.km ?? s.most).filter((x): x is number => x !== undefined);
      return { v, n: list.length, last: last && (last.top ?? last.sets.at(-1)), pts, best: pts.length ? Math.max(...pts) : undefined, pr: list.length > 1 && recent.some(w => prsIn(state.events, w).some(x => sameName(x.exercise, v.name))) };
    }); });
  const total = () => rows().reduce((n, r) => n + r.n, 0);
  return { m, rows, total };
}
