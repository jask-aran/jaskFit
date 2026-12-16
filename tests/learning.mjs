// Synthetic bookkeeping experiment, not a physiological or clinical model.
// The seed determines consumption, true expenditure and correlated scale noise.
import { KCAL_PER_KG, energyHistory } from "../src/domain/energy.ts";
import { DEFAULT_SETTINGS } from "../src/domain/types.ts";
import { day, meal, weigh } from "./fixtures.mjs";

function random(seed) {
  let state = (seed * 17071 + 17) >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
export function simulation(seed, { sigma = 0.4, jump = 0, skipWeight = 0, skip = 0, under = 0 } = {}) {
  const rng = random(seed);
  const normal = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
  const events = [], actual = [];
  let kg = 75 + seed % 15, noise = 0;
  const initial = 2450 + seed * 89 % 610;
  for (let i = 0; i <= 168; i++) {
    const burn = initial + (i >= 84 ? jump : 0);
    const kcal = Math.round(burn - 175 + normal() * 230);
    noise = 0.55 * noise + 0.835 * normal();
    if (!i || rng() >= skipWeight) events.push(weigh(i, Math.round((kg + sigma * noise) * 10) / 10));
    if (rng() >= skip) {
      const logged = kcal * (rng() < under ? 0.65 : 1);
      events.push(meal(i, logged * 0.4, 8), meal(i, logged * 0.6, 19));
    }
    actual.push(i <= 84 ? initial : burn);
    kg += (kcal - burn) / KCAL_PER_KG;
  }
  return { events, actual };
}

export function errors(options, count = 40) {
  const dates = [7, 14, 28, 56, 84, 91, 98, 105, 112, 126, 140, 168];
  const sums = new Map(dates.map(d => [d, 0]));
  for (let seed = 1001; seed <= 1000 + count; seed++) {
    const { events, actual } = simulation(seed, options);
    const on = energyHistory(events, DEFAULT_SETTINGS);
    for (const d of dates) sums.set(d, sums.get(d) + Math.abs(on(day(d)).kcal - actual[d]));
  }
  const mean = days => Math.round(days.reduce((s, d) => s + sums.get(d), 0) / count / days.length);
  return {
    ...Object.fromEntries(dates.map(d => ["day" + d, mean([d])])),
    later: mean([56, 84, 126, 140, 168]),
  };
}
