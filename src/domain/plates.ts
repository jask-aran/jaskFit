// Plate counting: what goes on each end of the bar to make a weight, in kg.
export const PLATES = [25, 20, 15, 10, 5, 2.5, 1.25] as const;
// The bars to choose between. 0 is no bar: a plate-loaded machine, where only the plates are counted.
export const BARS = [20, 15, 10, 0] as const;

/** The bar an exercise usually loads, or null for one that takes no plates. */
export function barFor(name: string, equip: string): number | null {
  if (/leg press|hack squat|t-bar/i.test(name)) return 0;
  if (/smith/i.test(name)) return 20;
  if (equip !== "barbell") return null;
  return /\bez\b/i.test(name) ? 10 : 20;
}

/** The fewest plates for one end, heaviest first. short: kg of the total that no pair of plates makes up, below nought when
    the bar alone is already heavier. */
export function platesFor(total: number, bar: number): { side: number[]; short: number } {
  let left = Math.max(0, (total - bar) / 2);
  const side: number[] = [];
  for (const p of PLATES) while (left >= p - 1e-6) { side.push(p); left -= p; }
  return { side, short: Math.round((total - loaded(side, bar)) * 100) / 100 };
}

export const loaded = (side: readonly number[], bar: number) => bar + 2 * side.reduce((a, p) => a + p, 0);
