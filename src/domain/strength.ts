import { addDays, dateKey, dayNumber, weekStart } from "./calendar";
import { CATALOG, type Catalog, type Pattern } from "./catalog";
import type { Event, Workout, WorkoutSet } from "./types";

// The strength index: one line, 100 at the start of a goal, that doesn't care which exercises, how many sets or what
// rep range you used, because each lift is only compared with itself at matched reps (Calculations board).
type Hard = { lift: string; week: string; load: number; reps: number; sets: number };
export type StrengthWeek = { week: string; index: number; lo: number; hi: number; lifts: number; raw?: number };

const MAX_REPS = 20, CURVE_WEEKS = 8, NEAR = 4, CLAMP = 0.10, SMOOTH = 0.35, MIN_BAND = 0.006;
const key = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };

// The weight a set moved, by what the variant tracks: bodyweight lifts add your weight, assisted ones take the
// assistance off it, so less assistance scores higher. Lifts with no load to compare are left out.
export function effectiveLoad(s: Extract<WorkoutSet, { kind: "strength" }>, bodyKg: number | undefined, cat: Catalog = CATALOG) {
  const tracks = cat.variant(s.exercise).variant.tracks, body = s.bodyKg ?? bodyKg;
  if (tracks === "bodyweight") return body ? body + s.loadKg : undefined;
  if (tracks === "assisted") return body ? Math.max(1, body - (s.assistKg ?? s.loadKg)) : undefined;
  if (tracks !== "load") return undefined;
  return s.loadKg > 0 ? s.loadKg : undefined;
}
export const isHard = (s: WorkoutSet) => s.kind === "strength" && !s.warmup;

function hardSets(events: readonly Event[], bodyOn: (date: string) => number | undefined, cat: Catalog) {
  const out: Hard[] = [];
  for (const e of events) {
    if (e.kind !== "workout" || e.status !== "completed") continue;
    const date = dateKey(e.at), week = weekStart(date), body = bodyOn(date);
    for (const s of (e as Workout).sets) {
      if (s.kind !== "strength" || s.warmup || s.reps < 1 || s.reps > MAX_REPS) continue;
      const load = effectiveLoad(s, body, cat);
      if (load) out.push({ lift: key(s.exercise), week, load, reps: s.reps, sets: 1 });
    }
  }
  return out;
}

// Your own rep curve for a lift: ln(load) = a − b × reps over the sets nothing beat in the last 8 weeks, b held to
// 0.015…0.045. Too little to fit falls back to Epley's shape at those reps.
export function repSlope(sets: readonly { load: number; reps: number }[], atReps: number) {
  const front = sets.filter(s => !sets.some(o => o !== s && o.load >= s.load && o.reps >= s.reps && (o.load > s.load || o.reps > s.reps)));
  const reps = new Set(front.map(s => s.reps));
  if (front.length < 3 || reps.size < 2) return 1 / (30 + atReps);
  const n = front.length, mx = front.reduce((t, s) => t + s.reps, 0) / n, my = front.reduce((t, s) => t + Math.log(s.load), 0) / n;
  const sxy = front.reduce((t, s) => t + (s.reps - mx) * (Math.log(s.load) - my), 0), sxx = front.reduce((t, s) => t + (s.reps - mx) ** 2, 0);
  return Math.min(0.045, Math.max(0.015, -sxy / sxx));
}
export function scoreAt(sets: readonly { load: number; reps: number }[], r: number, b: number) {
  let best = 0;
  for (const s of sets) if (Math.abs(s.reps - r) <= NEAR) best = Math.max(best, s.load * Math.exp(-b * (r - s.reps)));
  return best;
}

// Weekly index, smoothed on the log like trend weight, rebased so the week holding `base` is 100.
export function strengthIndex(events: readonly Event[], bodyOn: (date: string) => number | undefined = () => undefined,
  base?: string, cat: Catalog = CATALOG): StrengthWeek[] {
  const sets = hardSets(events, bodyOn, cat);
  if (!sets.length) return [];
  const weeks = [...new Set(sets.map(s => s.week))].sort();
  const all: string[] = [];
  for (let w = weeks[0]; w <= weeks.at(-1)!; w = addDays(w, 7)) all.push(w);
  const byLift = new Map<string, Map<string, Hard[]>>();
  for (const s of sets) {
    const m = byLift.get(s.lift) ?? new Map<string, Hard[]>();
    (m.get(s.week) ?? m.set(s.week, []).get(s.week)!).push(s);
    byLift.set(s.lift, m);
  }
  const raw = new Map<string, number>();   // unsmoothed index per week, 1.0 = first week
  const out: { week: string; raw: number; spread: number; n: number }[] = [];
  let last = 1;
  for (const week of all) {
    const votes: number[] = [];
    const wn = dayNumber(week);
    for (const [, m] of byLift) {
      const now = m.get(week); if (!now) continue;
      const r = Math.round(median(now.map(s => s.reps)));
      const recent = [...m].filter(([w]) => dayNumber(w) < wn && wn - dayNumber(w) <= CURVE_WEEKS * 7).sort(([a], [b]) => a < b ? -1 : 1);
      const b = repSlope([...recent.flatMap(([, s]) => s), ...now], r);
      const score = scoreAt(now, r, b);
      const refs = recent.slice(-3).flatMap(([w, s]) => { const sc = scoreAt(s, r, b), idx = raw.get(w); return sc && idx ? [sc / idx] : []; });
      if (!score || !refs.length) continue;
      const vote = score / (refs.reduce((t, x) => t + x, 0) / refs.length);
      votes.push(Math.min(last * (1 + CLAMP), Math.max(last * (1 - CLAMP), vote)));
    }
    const v = votes.length ? median(votes) : last;
    const mad = votes.length ? median(votes.map(x => Math.abs(x - v))) : 0;
    let spread = Math.max(MIN_BAND, votes.length ? 1.4826 * mad / v / Math.sqrt(votes.length) : MIN_BAND);
    if (votes.length < 3) spread *= 2;
    raw.set(week, v); last = v;
    out.push({ week, raw: v, spread, n: votes.length });
  }
  // Exponential smoothing on the log, 0.35 a week, for the line and its band alike.
  let lv = Math.log(out[0].raw), sp = out[0].spread;
  const smooth = out.map(o => { lv += SMOOTH * (Math.log(o.raw) - lv); sp += SMOOTH * (o.spread - sp); return { ...o, lv, sp }; });
  const anchor = base ? smooth.filter(s => s.week <= weekStart(base)).at(-1) ?? smooth[0] : smooth[0];
  return smooth.map(s => {
    const index = 100 * Math.exp(s.lv - anchor.lv);
    return { week: s.week, index, lo: index * (1 - s.sp), hi: index * (1 + s.sp), lifts: s.n, raw: 100 * s.raw / Math.exp(anchor.lv) };
  });
}
export const perKg = (w: StrengthWeek, startKg: number, kgAtWeek: number) => w.index * startKg / kgAtWeek;

// Work per hard set by movement pattern: Σ(load × reps) ÷ hard sets over a window; the headline is the equal-weight
// mean of push, pull, legs and hinge so pull days don't swamp push days. The change compares like with like.
const GROUPS: Pattern[] = ["push", "pull", "legs", "hinge"];
export function workPerSet(events: readonly Event[], from: string, through: string, bodyOn: (d: string) => number | undefined = () => undefined, cat: Catalog = CATALOG) {
  const groups = new Map<Pattern, { work: number; sets: number }>(), lifts = new Map<string, { work: number; sets: number }>();
  for (const e of events) {
    if (e.kind !== "workout" || e.status !== "completed") continue;
    const date = dateKey(e.at); if (date < from || date > through) continue;
    for (const s of e.sets) {
      if (s.kind !== "strength" || s.warmup) continue;
      const load = effectiveLoad(s, bodyOn(date), cat); if (!load) continue;
      const g = cat.variant(s.exercise).movement.pattern;
      const l = lifts.get(key(s.exercise)) ?? { work: 0, sets: 0 }; l.work += load * s.reps; l.sets++; lifts.set(key(s.exercise), l);
      if (!g || !GROUPS.includes(g)) continue;
      const t = groups.get(g) ?? { work: 0, sets: 0 }; t.work += load * s.reps; t.sets++; groups.set(g, t);
    }
  }
  const by = Object.fromEntries(GROUPS.filter(g => groups.has(g)).map(g => [g, groups.get(g)!.work / groups.get(g)!.sets])) as Partial<Record<Pattern, number>>;
  const vals = Object.values(by) as number[];
  return { by, headline: vals.length ? vals.reduce((t, x) => t + x, 0) / vals.length : undefined, lifts };
}
export function workChange(events: readonly Event[], through: string, days = 28, bodyOn?: (d: string) => number | undefined, cat: Catalog = CATALOG) {
  const now = workPerSet(events, addDays(through, -days + 1), through, bodyOn, cat).lifts;
  const before = workPerSet(events, addDays(through, -2 * days + 1), addDays(through, -days), bodyOn, cat).lifts;
  let w = 0, t = 0;
  for (const [k, a] of now) { const b = before.get(k); if (!b) continue; const n = a.sets + b.sets; t += n * ((a.work / a.sets) / (b.work / b.sets) - 1); w += n; }
  return w ? t / w : undefined;
}
