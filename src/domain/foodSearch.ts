// Search over named things (your foods, recipes, pots, and the common-foods database).
// Every word typed must start a word of the name: "oil" finds "Olive oil" and "Oil, canola", never "boiled";
// "chick thigh" finds "Chicken thigh". Common foods are Food Standards Australia New Zealand's (AUSNUT 2023), in
// public/foods-db.json, loaded and validated by services/foods.ts, the most used first.
import type { Food } from "./types";

const plainText = (s: string) => /^[ -~]*$/.test(s) ? s.toLowerCase() : s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const split = (s: string) => plainText(s).split(/[^a-z0-9%]+/).filter(Boolean);
// A name is split into words once and kept: search runs on every keystroke over thousands of names, which never
// change. (Callers never mutate the arrays these return.)
const memo = <T,>(make: (s: string) => T) => { const seen = new Map<string, T>(); return (s: string) => { let v = seen.get(s); if (v === undefined) seen.set(s, v = make(s)); return v; }; };
const words = memo(split);

// What a name is also looked for by: the source says "uncooked" of rice and "raw" of chicken, and spells yoghurt one way.
const ALSO: Record<string, string> = { uncooked: "raw", raw: "uncooked", dried: "dry", yoghurt: "yogurt" };
const sought = memo((s: string) => { const ws = words(s), more = ws.flatMap(w => ALSO[w] ?? []); return more.length ? [...ws, ...more] : ws; });

// Names say "Onion" and "Berry": what a word that looks like a plural would be, matched whole ("peas" is pea, not peanut).
const singles = memo((t: string) => t.length < 4 || !t.endsWith("s") || t.endsWith("ss") ? [] : [t.slice(0, -1), ...(t.endsWith("es") ? [t.slice(0, -2)] : []), ...(t.endsWith("ies") ? [t.slice(0, -3) + "y"] : [])]);

// The words of a query, ready to test names against.
export const queryOf = (q: string) => split(q);
export function matches(name: string, query: string[]) {
  if (!query.length) return true;
  const ws = sought(name);
  return query.every(t => { const one = singles(t); return ws.some(w => w.startsWith(t) || one.includes(w)); });
}

// A name's subject: what the food is. That is the first part before a comma or a "with", "in", "or" ("Oil or table
// fat" is oil; "Potatoes, hash brown, pan-fried in canola oil" is potatoes), plus the next part when the first is a single
// word, as the source writes "Cheese, cheddar" and "Oil, canola".
const cut = (part: string) => part.split(/\s(?:with|in|or|and|on|from)\s/i)[0];
const subjectOf = memo((name: string) => {
  const parts = name.split(",");
  const first = split(cut(parts[0]));
  return first.length === 1 && parts[1] ? [...first, ...split(cut(parts[1]))] : first;
});

// How it is before it's cooked: what goes in a pot, so what a recipe's search puts first.
// (Raw milk is another matter.)
const isRaw = memo((name: string) => sought(name).includes("raw") && !/^milk\b/i.test(name) || /, dried$/.test(name));
// Lower is better: a short plain name, and near the top of a list that starts with the most used.
const plainness = (f: Food, i: number) => (f.name.match(/,/g) ?? []).length * 8 + words(f.name).length * 6 + f.name.length * 0.1 + Math.log2(i + 1) * 35;

/* The bundled foods by the words in their names, so a search reads the words that start with what you typed and never
   the thousands of names. Which food is better is mostly settled by its name alone (fewer extra words, fewer
   qualifiers), so that order is worked out once, and the best few come off the top of it. */
type Index = {
  /** Every word there is, in order, and the foods with it: twice the food's place, and one more when the word is what the food is. */
  words: string[]; has: number[][];
  /** Foods best first by name alone, each one's place in that, and how good that is (lower is better). */
  order: number[]; rank: Uint16Array; base: Float64Array;
  /** Foods by their whole name, and by its first part. */
  whole: Map<string, number[]>; first: Map<string, number[]>;
};
const put = <K, V>(m: Map<K, V[]>, k: K, v: V) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
const SLICE = 100;
function* build(all: Food[]): Generator<void, Index> {
  const by = new Map<string, number[]>(), whole: Index["whole"] = new Map(), first: Index["first"] = new Map(), base = new Float64Array(all.length);
  for (const [i, f] of all.entries()) {
    if (i && i % SLICE === 0) yield;
    const ws = words(f.name), subject = subjectOf(f.name).flatMap(w => ALSO[w] ? [w, ALSO[w]] : [w]);
    base[i] = plainness(f, i);
    for (const w of new Set(sought(f.name))) put(by, w, i * 2 + (subject.includes(w) ? 1 : 0));
    put(whole, ws.join(" "), i); put(first, split(f.name.split(",")[0]).join(" "), i);
  }
  yield;
  const sorted = [...by.keys()].sort((a, b) => a < b ? -1 : 1), has = sorted.map(w => by.get(w)!);
  yield;
  const order = all.map((_, i) => i).sort((a, b) => base[a] - base[b] || a - b), rank = new Uint16Array(all.length);
  order.forEach((i, r) => { rank[i] = r; });
  return { words: sorted, has, order, rank, base, whole, first };
}
const indexes = new WeakMap<Food[], { index?: Index; left: Generator<void, Index> }>();
/** One more slice of a list's index, for when there's nothing else to do; true once it's whole. */
export function indexMore(all: Food[]): boolean {
  let at = indexes.get(all); if (!at) indexes.set(all, at = { left: build(all) });
  if (!at.index) { const { done, value } = at.left.next(); if (done) at.index = value; }
  return !!at.index;
}
// A search that can't wait finishes what's left of it.
const indexOf = (all: Food[]) => { while (!indexMore(all)); return indexes.get(all)!.index!; };

// Common foods for a query, best first, at most `limit`: the exact name, then a food whose name starts with exactly
// that, then one that is what you typed (its subject), then the rest. For a recipe, what's uncooked leads its kind. When nothing has every word you typed ("takeaway
// sushi"), the nearest foods come instead, by how many of your words they have: an analogue to weigh your portion against.
// One letter matches thousands of foods and says nothing yet, so common foods start at two.
export const COMMON_FROM = 2;
const RAW_FIRST = 150;
const MOST_WORDS = 30;   // a bit to each word typed
export function searchCommon(all: Food[], q: string, limit = 30, forRecipe = false): { foods: Food[]; exact: boolean } {
  const query = queryOf(q).slice(0, MOST_WORDS);
  if (query.join("").length < COMMON_FROM) return { foods: [], exact: true };
  const at = indexOf(all), n = all.length, hit = new Int32Array(n), about = new Uint8Array(n), masks = new Set<number>();
  query.forEach((t, b) => {
    const from = (w: string) => { let lo = 0, hi = at.words.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (at.words[mid] < w) lo = mid + 1; else hi = mid; } return lo; };
    const take = (k: number) => { for (const x of at.has[k]) { const r = at.rank[x >> 1]; hit[r] |= 1 << b; if (x & 1) about[r] = 1; } };
    for (let k = from(t); k < at.words.length && at.words[k].startsWith(t); k++) take(k);
    for (const one of singles(t)) { const k = from(one); if (at.words[k] === one) take(k); }
  });
  const every = 2 ** query.length - 1, exact = hit.includes(every);
  const raw = (r: number) => forRecipe && isRaw(all[at.order[r]].name) ? 1 : 0;
  // The best of each kind, down the order: how many of your words it has, whether it's what the food is, and whether it's uncooked.
  const kinds = new Map<number, number[]>();
  const count = (mask: number) => { let c = 0; for (; mask; mask &= mask - 1) c++; return c; };
  for (let r = 0; r < n; r++) {
    const mask = hit[r]; if (!mask || (exact && mask !== every)) continue;
    masks.add(mask);
    const kind = (count(mask) * 2 + about[r]) * 2 + raw(r), l = kinds.get(kind);
    if (!l) kinds.set(kind, [r]); else if (l.length < limit) l.push(r);
  }
  const score = new Map<number, number>();
  for (const [kind, l] of kinds) for (const r of l) score.set(r, (query.length - (kind >> 2)) * 10000 + (kind & 2 ? 0 : 1000) - (kind & 1) * RAW_FIRST + at.base[at.order[r]]);
  for (const mask of masks) {
    const said = query.filter((_, b) => mask & (1 << b)).join(" "), missing = (query.length - count(mask)) * 10000;
    for (const [named, lead] of [[at.first, -500], [at.whole, -1000]] as const) for (const i of named.get(said) ?? []) if (hit[at.rank[i]] === mask) score.set(at.rank[i], missing + lead - raw(at.rank[i]) * RAW_FIRST + at.base[i]);
  }
  return { foods: [...score].sort((a, b) => a[1] - b[1] || at.order[a[0]] - at.order[b[0]]).slice(0, limit).map(([r]) => all[at.order[r]]), exact };
}
