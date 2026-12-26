// Plate counting: what goes on each end of the bar to make a weight, in kg.
export const PLATES = [25, 20, 15, 10, 5, 2.5, 1.25] as const;
// What a typed weight is counted in: a gym has 20s everywhere, and fewer 25s and 15s, which are there when you put them on.
const USUAL = [20, 10, 5, 2.5, 1.25] as const;
/** Plates put on one end of a bar to make kg, bar and all. */
export type Load = { kg: number; plates: readonly number[] };
/** The most plates counted for one end, so a mistyped weight isn't thousands of them to work out and draw. */
export const MAX_PLATES = 40;
// The bars to choose between. 0 is no bar: a plate-loaded machine, where only the plates are counted.
export const BARS = [20, 15, 10, 0] as const;

/** The bar an exercise usually loads, or null for one that takes no plates. */
export function barFor(name: string, equip: string): number | null {
  if (/leg press|hack squat|t-bar/i.test(name)) return 0;
  if (/smith/i.test(name)) return 20;
  if (equip !== "barbell") return null;
  return /\bez\b/i.test(name) ? 10 : 20;
}

/** The plates for one end, heaviest first: the ones you last made this weight with (yours), or else the usual ones. short: kg of the total that no pair of plates makes up, below nought when
    the bar alone is already heavier. tooMany: it's past MAX_PLATES, so none are given. */
export function platesFor(total: number, bar: number, yours?: readonly Load[]): { side: number[]; short: number; tooMany?: true } {
  const same = yours?.find(l => l.kg === total); if (same) return { side: [...same.plates], short: 0 };
  let left = Math.max(0, (total - bar) / 2);
  const side: number[] = [];
  for (const p of USUAL) {
    const count = Math.floor((left + 1e-6) / p);
    if (count > MAX_PLATES - side.length) return { side: [], short: total - bar, tooMany: true };
    for (let i = 0; i < count; i++) side.push(p);
    left -= count * p;
  }
  return { side, short: Math.round((total - loaded(side, bar)) * 100) / 100 };
}

export const loaded = (side: readonly number[], bar: number) => bar + 2 * side.reduce((a, p) => a + p, 0);
