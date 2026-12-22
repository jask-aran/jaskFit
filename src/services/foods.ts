import { readMacros } from "../domain/codec";
import { list, numberIn, record, text, uniqueIds } from "../domain/parse";
import type { Food, Unit } from "../domain/types";

// The survey's notes on what wasn't asked ("NS as to fat type", "NFS") say nothing about the food.
const plain = (name: string) => name.replace(/, (NS as to [^,]*|NFS)(?=,|$)/g, "");

// The bundled asset stores tuples to keep the file small. The rest of
// the app only sees validated foods in the same units as the library.
function food(value: unknown): Food {
  const row = list(value, "bundled food");
  const [id, name, kcal, p, c, f, portions] = row;
  if (row.length < 6 || row.length > 7 || typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) {
    throw new Error("Invalid bundled food");
  }
  const units: Unit[] = [];
  const labels = new Set(["g"]);
  for (const item of portions === undefined ? [] : list(portions, "bundled portions")) {
    const pair = list(item, "bundled portion");
    if (pair.length !== 2) throw new Error("Invalid bundled portion");
    const label = text(pair[0], "portion name");
    const amt = numberIn(pair[1], "portion weight");
    // Older assets rounded a very small tablet to zero. Its mass is
    // unknown. Keep the useful food and omit only that conversion.
    if (!amt || labels.has(label)) continue;
    labels.add(label);
    units.push(Object.freeze({ label, amt }));
  }
  Object.freeze(units);
  return Object.freeze({
    id: "gen-fdc-" + id, name: plain(text(name, "food name")), base: "g",
    per: Object.freeze(readMacros({ kcal, p, c, f })), units,
  });
}

export function readFoodDb(value: unknown) {
  const rows = list(record(value, "food database").foods, "bundled foods");
  if (!rows.length) throw new Error("Empty food database");
  // "Tomatoes as ingredient in omelet" is a survey's part, not something you'd log.
  // Two rows that now read and measure the same are one food.
  const seen = new Set<string>();
  const foods = uniqueIds(rows.map(food), "bundled food").filter(f => { if (/ as ingredient in /.test(f.name)) return false; const k = `${f.name}|${Object.values(f.per).join()}`; return !seen.has(k) && !!seen.add(k); });
  Object.freeze(foods);
  return foods;
}

async function fetchDb(): Promise<unknown> {
  const response = await fetch("./foods-db.json");
  if (!response.ok) throw new Error("Food database unavailable");
  return response.json();
}

// Idle warmup and an immediate search share one read. A failed load or
// invalid asset never poisons the next attempt.
export function createFoodDatabase(load: () => Promise<unknown> = fetchDb) {
  let pending: Promise<Food[]> | undefined;
  return () => pending ??= Promise.resolve().then(load).then(readFoodDb).catch(error => {
    pending = undefined;
    throw error;
  });
}
export const loadFoodDb = createFoodDatabase();
