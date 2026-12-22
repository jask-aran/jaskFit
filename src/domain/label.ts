import type { Base, Food, Macros, Unit } from "./types";

// A nutrition label as printed: the figures, what amount they are for (per 100 g, per 30 g, per 250 ml, per serving),
// and how big one serving is. The form edits this; a Food stores per 100 g / 100 ml (or per 1 serving) plus units.
export type LabelUnit = "g" | "ml" | "serving";
export type Label = Partial<Macros> & { perAmt?: number; perUnit: LabelUnit; serving?: number; servingUnit: "g" | "ml" };

export const SERVING = /^serving\b/i;
export const servingLabel = (amt: number, unit: "g" | "ml") => `serving (${amt} ${unit})`;

/** A gram figure worked out by dividing (6.305882…) to one place; one somebody typed stays as it is. */
export const tidy = (n: number) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6 ? n : Math.round(n * 10) / 10;
const ok = (n?: number): n is number => n !== undefined && Number.isFinite(n) && n > 0;

// What the figures are per once saved, and the serving as a unit. kcal stays in the caller's unit (kcal or kJ).
export function toFood(l: Label): { base: Base; scale: number; units: Unit[] } {
  if (l.perUnit === "serving") {
    if (!ok(l.serving)) return { base: "serving", scale: 1, units: [] };
    return { base: l.servingUnit, scale: 100 / l.serving, units: [{ label: servingLabel(l.serving, l.servingUnit), amt: l.serving }] };
  }
  const per = ok(l.perAmt) ? l.perAmt : 100;
  return { base: l.perUnit, scale: 100 / per, units: ok(l.serving) ? [{ label: servingLabel(l.serving, l.perUnit), amt: l.serving }] : [] };
}
export const scaleMacros = (m: Partial<Macros>, k: number): Macros =>
  ({ kcal: (m.kcal ?? 0) * k, p: (m.p ?? 0) * k, c: (m.c ?? 0) * k, f: (m.f ?? 0) * k });

// A saved food back into the form, read per 100 (its serving pulled out into the serving row).
export function fromFood(f: Pick<Food, "base" | "units">): Pick<Label, "perAmt" | "perUnit" | "serving" | "servingUnit"> {
  if (f.base === "serving") return { perUnit: "serving", servingUnit: "g" };
  return { perAmt: 100, perUnit: f.base, serving: f.units.find(u => SERVING.test(u.label))?.amt, servingUnit: f.base };
}

export function labelValid(l: Label) {
  return l.kcal !== undefined && [l.kcal, l.p ?? 0, l.c ?? 0, l.f ?? 0].every(n => Number.isFinite(n) && n >= 0) &&
    (l.perUnit === "serving" || l.perAmt === undefined || ok(l.perAmt)) && (l.serving === undefined || ok(l.serving));
}
