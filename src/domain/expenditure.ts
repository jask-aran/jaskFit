import { addDays, dateKey, daysBetween } from "./calendar";
import { sumOf } from "./entry";
import { profileOn } from "./profile";
import type { Event, Settings, WeighContext, WeighIn } from "./types";

// The expenditure model (Expenditure model board). What it learns is total daily expenditure: weight change against
// logged intake measures everything you burn, and any steady under-logging, which cancels because budgets are in
// logged calories. One daily state-space model, filtered forward and smoothed backward (an extended Kalman filter with
// an RTS smoother):
//   state   F fat mass, L lean mass (kg), b personal offset (kcal/day)
//   burn    E = (370 + 21.6 L) × activity + A + b        (Katch-McArdle on modelled lean mass)
//           Training adds no fixed amount on the day: activity already covers it and b learns the rest, so the estimate
//           (and the budget that follows it) is a steady level rather than a spike on each training day.
//   split   ΔE = I − E;  L' = L + p ΔE / 1816;  F' = F + (1 − p) ΔE / 9440;  p = k × 10.4 / (10.4 + F)   (Hall, Forbes)
//   scale   y = F + L + g + o(context) + v,  v Student-t (ν = 4)
// A (adaptation) and g (glycogen and water) follow from the inputs; k (how well lean is kept) from phase and strength.
export const FAT_KCAL = 9440, LEAN_KCAL = 1816, FORBES = 10.4;
const NU = 4, Z80 = 1.2816;
const SD = { wake: 0.45, day: 0.7, bed: 0.6 } as const;
const PRIOR_OFFSET = { day: 0.08, bed: 0.9 } as const;   // kg per hour awake; kg at bedtime over the morning
const B_DRIFT = 12, B_FAST = 36, B_PRIOR = 300, UNKNOWN_SD = 600, KNOWN_SD = 150;
const ADAPT_DAYS = 21, GLYCOGEN_PER_KCAL = 0.9 / 1000, TRAIN_WATER = 0.2;

export type DayInput = { date: string; kcal?: number; carbKcal?: number; trained: boolean; weighIns: { kg: number; context: WeighContext; hoursAwake?: number }[] };
export type ExpenditureDay = {
  date: string; kcal: number; sd: number; lo: number; hi: number;
  fat: number; lean: number; mass: number; adaptation: number; offset: number; rho: number; k: number; water: number;
  formula: number;   // the burn the formula gives at this lean mass and activity, without A or b
};
export type ExpenditureOptions = {
  k?: (date: string) => number | undefined;   // lean share multiplier; undefined: from the sign of the energy balance
  startBodyFat?: { pct: number; sd: number };
  smooth?: boolean;
};

// Starting body fat: your entry or a reading if there is one, else a formula from BMI, age and sex (Deurenberg).
// The spread says how sure each source is, in percentage points.
const METHOD_SD = { dexa: 1.5, scale: 4, tape: 3.5, guide: 5, formula: 5 } as const;
export function startingBodyFat(settings: Settings, kg: number) {
  const reading = settings.bodyFatReadings?.slice().sort((a, b) => b.at - a.at)[0];
  if (reading) return { pct: reading.pct, sd: METHOD_SD[reading.method] };
  if (settings.bodyFat) return { pct: settings.bodyFat, sd: METHOD_SD[settings.bodyFatSource ?? "guide"] };
  if (settings.waistCm) return { pct: relativeFatMass(settings.heightCm, settings.waistCm, settings.sex), sd: METHOD_SD.formula };
  const bmi = kg / (settings.heightCm / 100) ** 2;
  return { pct: Math.max(5, Math.min(50, 1.2 * bmi + 0.23 * settings.age - 10.8 * (settings.sex === "m" ? 1 : 0) - 5.4)), sd: 6 };
}
// Relative Fat Mass (Woolcott and Bergman, 2018): 64 − 20 × height ÷ waist, plus 12 for women.
export const relativeFatMass = (heightCm: number, waistCm: number, sex: "m" | "f") => 64 - 20 * heightCm / waistCm + (sex === "f" ? 12 : 0);

const forbes = (fat: number, k: number) => Math.min(0.95, Math.max(0.02, k * FORBES / (FORBES + Math.max(1, fat))));
export const energyPerKg = (fat: number, k: number) => { const p = forbes(fat, k); return p * LEAN_KCAL + (1 - p) * FAT_KCAL; };

// Turn the log into one row per day from the first weigh-in: intake only on complete or inferred days, carbs for the
// water term, whether you trained, and each reading with its context.
export function dailyInputs(events: readonly Event[], through: string, intakeOn: (date: string) => { kcal: number; status: string }, wakeTime = "07:00"): DayInput[] {
  const weighs = events.filter((e): e is WeighIn => e.kind === "weigh").sort((a, b) => a.at - b.at);
  if (!weighs.length) return [];
  const carbs = new Map<string, number>(), trained = new Set<string>(), byDay = new Map<string, DayInput["weighIns"]>();
  for (const e of events) {
    if (e.kind === "meal") { const d = dateKey(e.at); carbs.set(d, (carbs.get(d) ?? 0) + sumOf(e.items).c * 4); }
    if (e.kind === "workout" && e.status === "completed" && e.sets.some(s => s.kind === "strength" && !s.warmup)) trained.add(dateKey(e.at));
  }
  const [wh, wm] = wakeTime.split(":").map(Number);
  for (const w of weighs) {
    const d = new Date(w.at), date = dateKey(w.at), hoursAwake = Math.max(0, d.getHours() + d.getMinutes() / 60 - (wh + wm / 60));
    (byDay.get(date) ?? byDay.set(date, []).get(date)!).push({ kg: w.kg, context: w.context ?? "wake", hoursAwake });
  }
  const out: DayInput[] = [];
  for (let date = dateKey(weighs[0].at); date <= through; date = addDays(date, 1)) {
    const i = intakeOn(date), known = i.status === "complete" || i.status === "inferred";
    out.push({ date, ...(known ? { kcal: i.kcal, carbKcal: carbs.get(date) ?? 0 } : {}), trained: trained.has(date), weighIns: byDay.get(date) ?? [] });
  }
  return out;
}

// Learn the day and bed offsets from your own same-day pairs; fall back to the priors with fewer than 3.
export function contextOffsets(days: readonly DayInput[]) {
  const day: number[] = [], bed: number[] = [];
  for (const d of days) {
    const wake = d.weighIns.find(w => w.context === "wake"); if (!wake) continue;
    for (const w of d.weighIns) {
      if (w.context === "bed") bed.push(w.kg - wake.kg);
      if (w.context === "day" && (w.hoursAwake ?? 0) > 1) day.push((w.kg - wake.kg) / w.hoursAwake!);
    }
  }
  const med = (xs: number[], prior: number) => xs.length < 3 ? prior : xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  return { day: med(day, PRIOR_OFFSET.day), bed: med(bed, PRIOR_OFFSET.bed) };
}

type V3 = [number, number, number];
type M3 = [V3, V3, V3];
const mul = (a: M3, b: M3): M3 => a.map(r => [0, 1, 2].map(j => r[0] * b[0][j] + r[1] * b[1][j] + r[2] * b[2][j])) as M3;
const tr = (a: M3): M3 => [0, 1, 2].map(i => [a[0][i], a[1][i], a[2][i]]) as M3;
const add = (a: M3, b: M3): M3 => a.map((r, i) => r.map((x, j) => x + b[i][j])) as M3;
const sub = (a: M3, b: M3): M3 => a.map((r, i) => r.map((x, j) => x - b[i][j])) as M3;
const mv = (a: M3, v: V3): V3 => a.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]) as V3;
function inv(m: M3): M3 {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  return [[A / det, -(b * i - c * h) / det, (b * f - c * e) / det], [B / det, (a * i - c * g) / det, -(a * f - c * d) / det], [C / det, -(a * h - b * g) / det, (a * e - b * d) / det]];
}

export function expenditureModel(days: readonly DayInput[], settings: Settings, opts: ExpenditureOptions = {}): ExpenditureDay[] {
  if (!days.length) return [];
  const first = days.find(d => d.weighIns.length)!, m0 = (first.weighIns.find(w => w.context === "wake") ?? first.weighIns[0]).kg;
  const bf = opts.startBodyFat ?? startingBodyFat(settings, m0);
  const F0 = m0 * bf.pct / 100, varF = (m0 * bf.sd / 100) ** 2, varM = SD.wake ** 2;
  let x: V3 = [F0, m0 - F0, 0];
  let P: M3 = [[varF, -varF, 0], [-varF, varM + varF, 0], [0, 0, B_PRIOR ** 2]];
  const offsets = contextOffsets(days);
  let adapt = 0, balance = 0, fastCarb: number | undefined, slowCarb: number | undefined, sinceTrain = 99, surprises = 0, fastUntil = -1;
  type Step = { xp: V3; Pp: M3; xf: V3; Pf: M3; J: M3; A: number; g: number; act: number; k: number };
  const steps: Step[] = [];
  days.forEach((d, t) => {
    const act = profileOn(settings, d.date).activity;
    const k = opts.k?.(d.date) ?? (balance < -100 ? 0.55 : 1);
    // Water: carbs step glycogen by ~0.9 kg per 1,000 kcal change, fading over a week; a hard session adds a little next morning.
    if (d.carbKcal !== undefined) { fastCarb = fastCarb === undefined ? d.carbKcal : fastCarb + (d.carbKcal - fastCarb) / 3; slowCarb = slowCarb === undefined ? d.carbKcal : slowCarb + (d.carbKcal - slowCarb) / 14; }
    sinceTrain = d.trained ? 0 : sinceTrain + 1;
    const g = (fastCarb !== undefined && slowCarb !== undefined ? GLYCOGEN_PER_KCAL * (fastCarb - slowCarb) : 0) + (sinceTrain >= 1 && sinceTrain <= 3 ? TRAIN_WATER * 0.6 ** (sinceTrain - 1) : 0);
    // ---- update with today's readings (sequential, robust)
    for (const w of d.weighIns) {
      const o = w.context === "wake" ? 0 : w.context === "bed" ? offsets.bed : offsets.day * (w.hoursAwake ?? 0);
      const y = w.kg - g - o, h: V3 = [1, 1, 0], pred = x[0] + x[1], s0 = SD[w.context] ** 2;
      const S = P[0][0] + P[1][1] + 2 * P[0][1] + s0, r = y - pred;
      if (Math.abs(r) / Math.sqrt(S) > 2.5) surprises++; else surprises = Math.max(0, surprises - 1);
      const weight = (NU + 1) / (NU + r * r / S), R = s0 / weight, Sr = P[0][0] + P[1][1] + 2 * P[0][1] + R;
      const K = mv(P, h).map(v => v / Sr) as V3;
      x = x.map((v, i) => v + K[i] * r) as V3;
      const KH: M3 = K.map(ki => h.map(hj => ki * hj)) as M3;
      P = mul(sub([[1, 0, 0], [0, 1, 0], [0, 0, 1]], KH), P);
    }
    if (surprises >= 3) { fastUntil = t + 7; surprises = 0; }
    const xf = [...x] as V3, Pf = P.map(r => [...r]) as M3;
    // ---- predict tomorrow
    const [F, L, b] = x, slope = 21.6 * act;
    const E = (370 + slope * L) + adapt + b;
    const known = d.kcal !== undefined, dE = known ? d.kcal! - E : 0;
    balance += (dE - balance) / 7;
    const target = balance < 0 ? -Math.min(150, 0.12 * -balance) : Math.min(100, 0.10 * balance);
    adapt += (target - adapt) / ADAPT_DAYS;
    const p = forbes(F, k), dp = -k * FORBES / (FORBES + Math.max(1, F)) ** 2;
    x = [F + (1 - p) * dE / FAT_KCAL, L + p * dE / LEAN_KCAL, b];
    const J: M3 = known
      ? [[1 - dE / FAT_KCAL * dp, -(1 - p) * slope / FAT_KCAL, -(1 - p) / FAT_KCAL],
         [dE / LEAN_KCAL * dp, 1 - p * slope / LEAN_KCAL, -p / LEAN_KCAL],
         [0, 0, 1]]
      : [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    const sdI = known ? KNOWN_SD : UNKNOWN_SD, u: V3 = [(1 - p) / FAT_KCAL * sdI, p / LEAN_KCAL * sdI, 0];
    const qb = (t <= fastUntil ? B_FAST : B_DRIFT) ** 2;
    const Q: M3 = [[u[0] * u[0], u[0] * u[1], 0], [u[1] * u[0], u[1] * u[1], 0], [0, 0, qb]];
    const Pp = add(mul(mul(J, P), tr(J)), Q);
    steps.push({ xp: [...x] as V3, Pp, xf, Pf, J, A: adapt, g, act, k });
    P = Pp;
  });
  // ---- RTS smoother over the filtered states
  const xs = steps.map(s => s.xf), Ps = steps.map(s => s.Pf);
  if (opts.smooth !== false) for (let t = steps.length - 2; t >= 0; t--) {
    const C = mul(mul(steps[t].Pf, tr(steps[t].J)), inv(steps[t].Pp));
    const dx = xs[t + 1].map((v, i) => v - steps[t].xp[i]) as V3;
    xs[t] = steps[t].xf.map((v, i) => v + mv(C, dx)[i]) as V3;
    Ps[t] = add(steps[t].Pf, mul(mul(C, sub(Ps[t + 1], steps[t].Pp)), tr(C)));
  }
  return days.map((d, t) => {
    const [F, L, b] = xs[t], P0 = Ps[t], s = steps[t], slope = 21.6 * s.act;
    const formula = 370 + slope * L, kcal = formula + s.A + b;
    const sd = Math.sqrt(Math.max(1, slope * slope * P0[1][1] + P0[2][2] + 2 * slope * P0[1][2]));
    return { date: d.date, kcal, sd, lo: kcal - Z80 * sd, hi: kcal + Z80 * sd, fat: F, lean: L, mass: F + L, adaptation: s.A, offset: b,
      rho: energyPerKg(F, s.k), k: s.k, water: s.g, formula };
  });
}

// Why the estimate moved between two days: body weight (the formula at the new lean mass), adaptation, and what was
// learned from your log (the offset). The three add up to the change.
export function whyItMoved(a: ExpenditureDay, b: ExpenditureDay) {
  const body = b.formula - a.formula, adaptation = b.adaptation - a.adaptation;
  return { total: b.kcal - a.kcal, body, adaptation, learned: b.kcal - a.kcal - body - adaptation };
}
export const dayOf = (days: readonly ExpenditureDay[], date: string) => {
  let lo = 0, hi = days.length - 1;
  if (!days.length || date < days[0].date) return undefined;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (days[mid].date <= date) lo = mid; else hi = mid - 1; }
  return days[lo];
};
export const spanDays = (a: string, b: string) => daysBetween(a, b);
