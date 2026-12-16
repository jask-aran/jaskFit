import { addDays, parseKey, oneItemMeal } from "../src/domain/calc.ts";
import { quickAdd } from "../src/domain/entry.ts";

export const macros = (kcal) => ({ kcal, p: 0, c: 0, f: 0 });
export const food = (kcal = 200) => ({ id: "food", name: "Oats", base: "g", per: macros(kcal), units: [] });
export const recipe = (id, ...ingredients) => ({ id, name: id, ingredients, yieldG: 100 });
export const day = (i) => addDays("2026-05-01", i);
export function at(i, hour = 7) {
  const d = parseKey(day(i));
  d.setHours(hour);
  return d.getTime();
}
export const weigh = (i, kg = 80) => ({ id: "w" + i, kind: "weigh", at: at(i), kg, photos: [] });
export const meal = (i, kcal, hour = 12) => oneItemMeal(at(i, hour), quickAdd("Lunch", macros(kcal)));
export const range = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));

export function memoryStorage() {
  const records = new Map();
  return {
    getItem: (k) => records.get(k) ?? null,
    setItem: (k, v) => records.set(k, v),
    removeItem: (k) => records.delete(k),
  };
}

export async function localStore(storage = memoryStorage()) {
  globalThis.window = {};
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  const store = await import("../src/store/store.ts");
  await store.startStore();
  return store;
}
