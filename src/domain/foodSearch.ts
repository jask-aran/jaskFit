// Search over named things (your foods, recipes, pots, and the common-foods database).
// Every word typed must start a word of the name: "oil" finds "Olive oil" and "Oil, canola", never "boiled";
// "chick thigh" finds "Chicken thigh". Common foods come only from public-domain data: the USDA database in
// public/foods-db.json, which loads the first time you search so the app starts as fast as before.
import type { Food } from "./types";

const words = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9%]+/).filter(Boolean);

// The words of a query, ready to test names against.
export const queryOf = (q: string) => words(q);
export function matches(name: string, query: string[]) {
  if (!query.length) return true;
  const ws = words(name);
  return query.every(t => ws.some(w => w.startsWith(t)));
}

// Lower is better: a name that starts with what you typed, then fewer extra words, then fewer qualifiers.
function score(name: string, query: string[]) {
  const ws = words(name);
  const lead = ws.join(" ") === query.join(" ") ? -1 : ws[0]?.startsWith(query[0]) ? 0 : 1;
  const commas = (name.match(/,/g) ?? []).length;
  return lead * 1000 + commas * 40 + ws.length * 8 + name.length * 0.1;
}

type Row = [id: number, name: string, kcal: number, p: number, c: number, f: number, units?: [string, number][]];
// The database ships as public/foods-db.json beside the app, not inside app.js, so launching never parses it.
const fetchDb = (): Promise<{ foods: Row[] }> => fetch("./foods-db.json").then(r => { if (!r.ok) throw new Error("Food database unavailable"); return r.json(); });
let db: Promise<Food[]> | undefined;
export const loadFoodDb = (load = fetchDb) => db ??= load().then(({ foods }) => foods.map(([id, name, kcal, p, c, f, units]) => ({
  id: "gen-fdc-" + id, name, base: "g" as const, per: { kcal, p, c, f },
  units: (units ?? []).map(([label, amt]) => ({ label, amt })),
}))).catch(e => { db = undefined; throw e; });

// Common foods for a query, best first, at most `limit`. When nothing has every word you typed ("takeaway sushi"),
// the nearest foods come instead, by how many of your words they have: an analogue to weigh your portion against.
export function searchCommon(all: Food[], q: string, limit = 30): { foods: Food[]; exact: boolean } {
  const query = queryOf(q);
  if (!query.length) return { foods: [], exact: true };
  const pick = (scored: { f: Food; s: number }[]) => scored.sort((a, b) => a.s - b.s).slice(0, limit).map(({ f }) => f);
  const exact = all.filter(f => matches(f.name, query));
  if (exact.length) return { foods: pick(exact.map(f => ({ f, s: score(f.name, query) }))), exact: true };
  const near = all.map(f => {
    const hit = query.filter(t => matches(f.name, [t]));
    return { f, hit, s: (query.length - hit.length) * 10000 + score(f.name, hit.length ? hit : query) };
  }).filter(x => x.hit.length);
  return { foods: pick(near), exact: false };
}
