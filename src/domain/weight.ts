import { dateKey, daysBetween } from "./calendar";
import type { Event, WeighIn } from "./types";

export const weighIns = (events: Event[]) => events
  .filter((e): e is WeighIn => e.kind === "weigh" && Number.isFinite(e.kg) && e.kg > 0 && Number.isFinite(e.at))
  .sort((a, b) => a.at - b.at);

// Latest actual measurement on or before the chosen civil date. Editors
// must never substitute the smoothed trend for a reading.
export function lastWeighIn(events: Event[], through: string) {
  let last: WeighIn | undefined;
  for (const e of events) {
    if (e.kind === "weigh" && (!last || e.at >= last.at) && dateKey(e.at) <= through) last = e;
  }
  return last;
}

// Match the weigh-in that Day and the editor show. Multiple measurements or
// corrections on a single date must never count as independent days.
// A morning reading (after waking and the bathroom, or saved before contexts existed) is the day's weight; a day
// or bed reading stands in only on a day without one.
const morning = (w: WeighIn) => w.context === undefined || w.context === "wake";
export function dailyWeights(ws: WeighIn[]) {
  const byDay = new Map<string, WeighIn>();
  for (const w of ws) {
    const key = dateKey(w.at);
    const prior = byDay.get(key);
    if (!prior || (morning(w) && !morning(prior)) || (morning(w) === morning(prior) && prior.at <= w.at)) byDay.set(key, w);
  }
  return [...byDay.values()].sort((a, b) => a.at - b.at);
}

// Holt smoothing for display and the formula. Reset the extrapolated rate
// after a long break rather than projecting an old trajectory indefinitely.
// Until there are enough readings for the smoothing to mean anything, the level is their plain average (gain 1/n), so
// the first reading doesn't anchor it: 85 then 84 is 84.5, not 84.9. After ten readings the daily gain of 0.1 rules.
export function trend(ws: WeighIn[]) {
  let level = 0, rate = 0, n = 0, last: string | undefined;
  return dailyWeights(ws).map(({ at, kg }) => {
    const date = dateKey(at);
    const dt = last ? daysBetween(last, date) : 0;
    if (dt === 0 || dt > 28) {
      level = kg;
      rate = 0;
      n = 1;
    } else {
      n++;
      const predicted = level + rate * dt;
      const next = predicted + Math.max(1 - 0.9 ** dt, 1 / n) * (kg - predicted);
      rate += (1 - 0.97 ** dt) * ((next - level) / dt - rate);
      level = next;
    }
    last = date;
    return { at, date, kg, trend: level };
  });
}

export const currentKg = (events: Event[], through = dateKey(Date.now())) =>
  trend(weighIns(events).filter(w => dateKey(w.at) <= through)).at(-1)?.trend;
