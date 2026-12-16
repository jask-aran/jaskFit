import { dateKey, dayNumber } from "./calendar";
import { sumOf } from "./entry";
import { trend, weighIns } from "./weight";
import { profileOn } from "./profile";
import type { Event, IntakeStatus, Profile, Settings } from "./types";

export const KCAL_PER_KG = 7700;
export const WINDOW = 28;
export const FULL = 21;
// A slower reference for stable logs and a shorter check on changes. All
// three fits have the same matching rules and share the same observations.
const REFERENCE_DAYS = 3 * WINDOW;
const RECENT_DAYS = WINDOW / 2;
const REFIT_DAYS = 7;
const NOISE_FLOOR = 150; // kcal/day. Tuning parameter, not a confidence interval.
// Policy for ageing a previous estimate during a break in logging.
export const HALF_LIFE_DAYS = 42;

export const bmr = (s: Profile, kg: number) => s.bodyFat
  ? 370 + 21.6 * kg * (1 - s.bodyFat / 100)
  : 10 * kg + 6.25 * s.heightCm - 5 * s.age + (s.sex === "m" ? 5 : -161);
export const formulaTdee = (s: Profile, kg: number) => Math.round(bmr(s, kg) * s.activity);

type Intake = { kcal: number; first?: number; last?: number; decision?: IntakeStatus };
export type Coverage = "missing" | "partial" | "inferred" | "complete";

// This is a fallback for unmarked logs, not evidence that every meal was
// recorded. A single large daily total can be a full day of quick adds.
// A marked complete day can explicitly record zero intake.
export function coverage(day: Intake | undefined, formula: number): Coverage {
  if (day?.decision) return day.decision.status;
  if (day?.first === undefined || day.last === undefined) return "missing";
  const spread = day.last - day.first >= 4 * 3600000;
  return day.kcal >= formula * (spread ? 0.55 : 0.85) ? "inferred" : "partial";
}

function dailyIntakes(events: Event[], settings: Settings, weights: ReturnType<typeof trend>) {
  const days = new Map<number, Intake & { date: string }>();
  for (const e of events) {
    if (e.kind !== "meal" && e.kind !== "intakeStatus") continue;
    const date = dateKey(e.at), n = dayNumber(date);
    const d = days.get(n) ?? { date, kcal: 0 };
    if (e.kind === "meal") {
      const kcal = sumOf(e.items).kcal;
      if (!Number.isFinite(kcal) || kcal <= 0) continue;
      d.kcal += kcal;
      d.first = Math.min(d.first ?? e.at, e.at);
      d.last = Math.max(d.last ?? e.at, e.at);
    } else if (!d.decision || e.at >= d.decision.at) d.decision = e;
    days.set(n, d);
  }
  // Classify once, with the profile and latest weight that were available
  // on that day. Charts and the estimator consult the exact same decisions.
  const result = new Map<number, { kcal: number; status: Coverage }>();
  let index = -1;
  for (const [n, d] of [...days].sort(([a], [b]) => a - b)) {
    while (index + 1 < weights.length && weights[index + 1].date <= d.date) index++;
    const formula = formulaTdee(profileOn(settings, d.date), weights[index]?.trend ?? 75);
    result.set(n, { kcal: d.kcal, status: coverage(d, formula) });
  }
  return result;
}

type Point = { day: number; group: number; balance: number };
type Measurement = {
  through: number; kcal: number; confidence: number; matchedDays: number; weighedDays: number;
  deviation: number;
};

function median(values: number[]) {
  values.sort((a, b) => a - b);
  const mid = Math.floor(values.length / 2);
  return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
}

// Theil–Sen slope of cumulative intake minus stored energy. Every slope
// pairs exactly the same days of intake and weight change. Never span a
// missing or partial day, and never count a short, isolated weigh-in gap.
function measure(points: Point[], formula: number): Measurement | undefined {
  const last = points.at(-1);
  if (!last) return;
  const slopes: number[] = [];
  let matchedDays = 0, weighedDays = 0;
  for (let start = 0; start < points.length;) {
    let end = start;
    while (end + 1 < points.length && points[end + 1].group === points[start].group) end++;
    const span = points[end].day - points[start].day;
    if (span >= 3) {
      matchedDays += span;
      weighedDays += end - start + 1;
      const minSpan = Math.max(3, Math.floor(span / 3));
      for (let i = start; i < end; i++) for (let j = i + 1; j <= end; j++) {
        const dt = points[j].day - points[i].day;
        if (dt >= minSpan) slopes.push((points[j].balance - points[i].balance) / dt);
      }
    } else if (end === points.length - 1) {
      // No fresh observation yet. Keep ageing the previous one.
      return;
    }
    start = end + 1;
  }
  if (!slopes.length) return;
  const estimate = median(slopes);
  const deviation = median(slopes.map(v => Math.abs(v - estimate)));
  // A blending weight, not a statistical probability. Count distinct dates,
  // reward longer matched spans, and downweight inconsistent measurements.
  const confidence = Math.min(1, matchedDays / FULL) * Math.min(1, (weighedDays - 1) / 10)
    / (1 + (deviation / 500) ** 2 / Math.max(1, matchedDays / WINDOW));
  const kcal = Math.min(formula * 1.5, Math.max(formula * 0.6, estimate));
  return { through: last.day, kcal, confidence, matchedDays, weighedDays, deviation };
}

// Keep the longer fit when its difference from the last four weeks is
// small relative to the scatter of the individual slopes. When both the
// four-week and fortnight fits move in the same direction, give the latter
// a say in the adjustment. A noisy fortnight alone cannot move the fit.
function adapt(recent: Measurement, reference: Measurement, points: Point[], formula: number): Measurement {
  const delta = recent.kcal - reference.kcal;
  const departure = Math.abs(delta) / Math.max(NOISE_FLOOR, recent.deviation);
  let shift = departure ** 2;
  let current = recent.kcal;
  if (delta !== 0) {
    const fortnight = measure(points.filter(p => p.day >= recent.through - RECENT_DAYS), formula);
    if (fortnight && fortnight.confidence >= 0.3 && (fortnight.kcal - recent.kcal) * delta > 0) {
      const change = Math.abs(fortnight.kcal - reference.kcal) / Math.max(2 * NOISE_FLOOR, fortnight.deviation);
      shift = Math.max(shift, departure * change);
      current += (fortnight.kcal - current) * fortnight.confidence;
    }
  }
  const stable = 1 / (1 + shift ** 2);
  // Overlapping samples can interpolate but cannot stack confidence.
  return {
    ...recent, kcal: current + (reference.kcal - current) * stable,
    confidence: recent.confidence + (reference.confidence - recent.confidence) * stable,
  };
}

// Test for a sustained change in slope in the newest uninterrupted run.
// At a candidate day t, fit balance = a + b*day + c*max(0, day-t).
// Remove the straight-line fit first, then project its residuals onto the
// extra term. This locates the break only. The robust fit still determines
// expenditure. Never join two runs across missing intake.
function changePoint(points: Point[]) {
  const latest = points.at(-1);
  if (!latest) return;
  const run = points.filter(p => p.group === latest.group);
  const n = run.length;
  if (n < 18 || latest.day - run[0].day < WINDOW + RECENT_DAYS) return;

  const meanDay = run.reduce((sum, p) => sum + p.day, 0) / n;
  const meanBalance = run.reduce((sum, p) => sum + p.balance, 0) / n;
  let xx = 0, xy = 0;
  for (const p of run) {
    xx += (p.day - meanDay) ** 2;
    xy += (p.day - meanDay) * (p.balance - meanBalance);
  }
  const residuals = run.map(p => p.balance - meanBalance - (p.day - meanDay) * xy / xx);
  // Policy thresholds for noisy logs. Require a fortnight on both sides,
  // a change of at least 50 kcal/day and a 40% reduction in squared error.
  let best = 0.4 * residuals.reduce((sum, r) => sum + r * r, 0);
  let cutoff: number | undefined;
  for (let i = 7; i < n - 7; i++) {
    const pivot = run[i].day;
    if (pivot - run[0].day < RECENT_DAYS || latest.day - pivot < RECENT_DAYS) continue;
    let sum = 0, square = 0, cross = 0, projection = 0;
    for (let j = i + 1; j < n; j++) {
      const z = run[j].day - pivot;
      sum += z;
      square += z * z;
      cross += z * (run[j].day - meanDay);
      projection += z * residuals[j];
    }
    const variance = square - sum * sum / n - cross * cross / xx;
    if (variance <= 0) continue;
    const change = projection / variance;
    const improvement = change * projection;
    if (improvement > best && Math.abs(change) >= 50) {
      best = improvement;
      cutoff = pivot;
    }
  }
  return cutoff;
}

function decay(m: Measurement, day: number) {
  return m.confidence * 0.5 ** ((day - m.through) / HALF_LIFE_DAYS);
}

// Use only the unfilled part of the blend for older evidence. Repeated
// overlapping windows must not accumulate artificial confidence.
function combine(previous: Measurement | undefined, fresh: Measurement) {
  if (!previous) return fresh;
  const retained = Math.max(0, decay(previous, fresh.through) - fresh.confidence);
  const confidence = fresh.confidence + retained;
  const kcal = (fresh.kcal * fresh.confidence + previous.kcal * retained) / confidence;
  return { ...fresh, kcal, confidence };
}

type Frame = Point & {
  kg: number;
  formula: number;
  prior?: Measurement;
  reference?: Measurement;
  referenceFrom: number;
};

// One chronological pass shared by Day, goal reviews and every point in
// Trends. Weigh-ins anchor local dates. A pair on the 1st and 8th uses the
// seven completed days from the 1st up to, but excluding, the 8th.
function calculate(events: Event[], settings: Settings, previous: Frame[], weights = trend(weighIns(events))) {
  const intake = dailyIntakes(events, settings, weights);
  const points: Point[] = [];
  let prior: Measurement | undefined;
  let reference: Measurement | undefined;
  let referenceFrom = -Infinity;
  let previousDay: number | undefined;
  let group = 0, cumulative = 0;
  let unchanged = true;
  const history = weights.map((w, index): Frame => {
    const day = dayNumber(w.date);
    let contiguous = previousDay !== undefined && day - previousDay <= WINDOW;
    if (contiguous && previousDay !== undefined) {
      for (let i = previousDay; i < day; i++) {
        const d = intake.get(i);
        if (!d || d.status === "missing" || d.status === "partial") { contiguous = false; break; }
        cumulative += d.kcal;
      }
    }
    if (!contiguous) { group++; cumulative = 0; }
    const formula = formulaTdee(profileOn(settings, w.date), w.trend);
    const balance = cumulative - w.kg * KCAL_PER_KG;
    points.push({ day, group, balance });
    while (points[0].day < day - REFERENCE_DAYS) points.shift();

    // Reuse a prefix only when every numeric input to the fit is identical.
    // A backfill invalidates the entire suffix, including all later reviews.
    const old = previous[index];
    if (unchanged && old && old.day === day && old.group === group && old.balance === balance &&
        old.formula === formula && old.kg === w.trend) {
      ({ prior, reference, referenceFrom } = old);
      previousDay = day;
      return old;
    }
    unchanged = false;
    const recent = points.filter(p => p.day >= day - WINDOW);
    const fresh = measure(recent, formula);
    if (fresh) {
      // After a full window without evidence only the decayed prior may
      // carry across. A few new days must not revive old data at full weight.
      if (prior && day - prior.through > WINDOW) {
        referenceFrom = day - WINDOW;
        reference = undefined;
      }
      if (Math.max(referenceFrom, points[0].day) < day - WINDOW &&
          (!reference || day - reference.through >= REFIT_DAYS)) {
        const candidates = points.filter(p => p.day >= referenceFrom);
        referenceFrom = changePoint(candidates) ?? referenceFrom;
        reference = measure(candidates.filter(p => p.day >= referenceFrom), formula);
      }
      const observation = reference && reference.matchedDays > fresh.matchedDays
        ? adapt(fresh, reference, recent, formula) : fresh;
      prior = combine(prior, observation);
    }
    previousDay = day;
    return { day, group, balance, kg: w.trend, formula, prior, reference, referenceFrom };
  });

  const on = (date: string) => {
    const day = dayNumber(date);
    let lo = 0, hi = history.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (history[mid].day <= day) lo = mid + 1; else hi = mid;
    }
    const last = history[lo - 1];
    const kg = last?.kg ?? 75;
    const formula = formulaTdee(profileOn(settings, date), kg);
    const observation = last?.prior;
    const confidence = observation ? decay(observation, day) : 0;
    const kcal = Math.round(formula + confidence * ((observation?.kcal ?? formula) - formula));
    let loggedDays = 0, partialDays = 0, confirmedDays = 0;
    for (let i = day - WINDOW; i < day; i++) {
      const status = intake.get(i)?.status ?? "missing";
      if (status !== "missing") loggedDays++;
      if (status === "partial") partialDays++;
      if (status === "complete") confirmedDays++;
    }
    return {
      kcal, formula, kg, confidence, loggedDays, partialDays, confirmedDays,
      measured: observation && Math.round(observation.kcal),
      matchedDays: observation?.matchedDays ?? 0,
      weighedDays: observation?.weighedDays ?? 0,
      evidenceAge: observation && day - observation.through,
    };
  };
  // Same-day coverage is useful for reviewing the diary, but must never
  // enter the maintenance estimate until a later weigh-in anchors it.
  const intakeOn = (date: string) => {
    const day = intake.get(dayNumber(date));
    return { kcal: day?.kcal ?? 0, status: day?.status ?? "missing" };
  };
  return { history, on: Object.assign(on, { intake: intakeOn }) };
}

export function energyHistory(events: Event[], settings: Settings) {
  return calculate(events, settings, []).on;
}

// Each store owns its previous pass. No event objects, persisted caches or
// cross-session global estimates are required by the numerical model.
export function createEnergyEstimator() {
  let previous: Frame[] = [];
  return (events: Event[], settings: Settings, weights?: ReturnType<typeof trend>) => {
    const result = calculate(events, settings, previous, weights);
    previous = result.history;
    return result.on;
  };
}
export type EnergyHistory = ReturnType<typeof energyHistory>;
export const expenditure = (events: Event[], settings: Settings, date: string) => energyHistory(events, settings)(date);
export const maintenance = (events: Event[], settings: Settings, date: string) => {
  const x = expenditure(events, settings, date);
  return { ...x, adaptive: x.confidence > 0 ? x.kcal : undefined };
};
