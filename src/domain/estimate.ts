// A food you're guessing at, from whatever you do know: the energy on the menu, about what it weighed, what was on the
// plate in hands, or how many cheeseburgers it felt like. It goes into a meal as it is, with no food behind it.
import { quick, quickAdd } from "./entry";
import type { Entry, Macros } from "./types";

export type Split = Omit<Macros, "kcal">;   // percent of energy
// How rich, by what it was like: energy per gram and split, the middle of that kind of dish in the bundled foods, rounded.
export const LIKE: readonly { name: string; per: number; split: Split }[] = [
  { name: "Soup", per: 0.5, split: { p: 20, c: 45, f: 35 } },
  { name: "Curry", per: 1.1, split: { p: 15, c: 45, f: 40 } },
  { name: "Stir-fry", per: 1.2, split: { p: 30, c: 20, f: 50 } },
  { name: "Pasta", per: 1.5, split: { p: 15, c: 45, f: 40 } },
  { name: "Burrito", per: 2.1, split: { p: 20, c: 45, f: 35 } },
  { name: "Fries", per: 2.2, split: { p: 5, c: 45, f: 50 } },
  { name: "Burger", per: 2.7, split: { p: 20, c: 38, f: 42 } },
  { name: "Pizza", per: 2.7, split: { p: 15, c: 45, f: 40 } },
  { name: "Pastry", per: 4, split: { p: 5, c: 45, f: 50 } },
];
// One fast-food cheeseburger (USDA FNDDS 2706892): about 300 kcal in 110 g.
export const BURGER = { g: 110, per: 2.7, split: { p: 20, c: 38, f: 42 } as Split };

// A plate in hands (Precision Nutrition's guide, its men's portions).
export const HANDS = [
  { k: "palm", name: "Palms", of: "Meat, fish, eggs", m: { p: 24, c: 2, f: 4.5 } },
  { k: "cup", name: "Cupped hands", of: "Rice, pasta, bread", m: { p: 3, c: 25, f: 1 } },
  { k: "thumb", name: "Thumbs", of: "Oil, sauce, cheese", m: { p: 2, c: 2, f: 9 } },
  { k: "fist", name: "Fists", of: "Vegetables", m: { p: 1.5, c: 5, f: 0 } },
] as const;
export type Hands = Record<(typeof HANDS)[number]["k"], number>;

const round = (n: number) => Math.round(n * 10) / 10;
/** Macros in 100 g at this much energy a gram, split this way. */
export const per100Of = (per: number, s: Split): Macros => ({ kcal: Math.round(per * 100), p: round(per * s.p / 4), c: round(per * s.c / 4), f: round(per * s.f / 9) });
export const byWeight = (name: string, g: number, per: number, s: Split): Entry => quick(name, per100Of(per, s), g);
export const byBurgers = (name: string, n: number, s: Split): Entry => ({ ...quick(name, per100Of(BURGER.per, s), n * BURGER.g), unit: "cheeseburger", unitAmt: BURGER.g });
const whole = (name: string, per: Macros, unit: string): Entry => ({ ...quickAdd(name, per), unit, unitAmt: 1 });
/** The energy is known, off a menu; only the split is a guess. */
export const byMenu = (name: string, kcal: number, s: Split): Entry => whole(name, { kcal: Math.round(kcal), p: round(kcal * s.p / 400), c: round(kcal * s.c / 400), f: round(kcal * s.f / 900) }, "menu item");
export const byHands = (name: string, h: Hands): Entry => {
  const sum = (k: "p" | "c" | "f") => round(HANDS.reduce((t, x) => t + x.m[k] * h[x.k], 0)), p = sum("p"), c = sum("c"), f = sum("f");
  return whole(name, { kcal: Math.round(p * 4 + c * 4 + f * 9), p, c, f }, "plate");
};
/** Guessed at (here, or from a photo), rather than typed in from figures, which has no unit of its own. */
export const isEstimate = (e: Entry) => e.src.kind === "quick" && (e.base === "g" || e.unit !== undefined);
