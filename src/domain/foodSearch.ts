// Search over named things (your foods, recipes, pots, and the common-foods database).
// Every word typed must start a word of the name: "oil" finds "Olive oil" and "Oil, canola", never "boiled";
// "chick thigh" finds "Chicken thigh". Common foods come only from public-domain data: the USDA database in
// public/foods-db.json, loaded and validated by services/foods.ts.
import type { Food } from "./types";

const plainText = (s: string) => /^[ -~]*$/.test(s) ? s.toLowerCase() : s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const split = (s: string) => plainText(s).split(/[^a-z0-9%]+/).filter(Boolean);
// A name is split into words once and kept: search runs on every keystroke over twelve thousand names, which never
// change. (Callers never mutate the arrays these return.)
const memo = <T,>(make: (s: string) => T) => { const seen = new Map<string, T>(); return (s: string) => { let v = seen.get(s); if (v === undefined) seen.set(s, v = make(s)); return v; }; };
const words = memo(split);

// The words of a query, ready to test names against.
export const queryOf = (q: string) => split(q);
export function matches(name: string, query: string[]) {
  if (!query.length) return true;
  const ws = words(name);
  return query.every(t => ws.some(w => w.startsWith(t)));
}

// A name's subject: what the food is. That is the first part before a comma or a "with", "in", "or" ("Oil or table
// fat" is oil; "Potatoes, hash brown, pan-fried in canola oil" is potatoes), plus the next part when the first is a single
// word, as the USDA writes "Cheese, Cheddar" and "Oil, canola".
const cut = (part: string) => part.split(/\s(?:with|in|or|and|on|from)\s/i)[0];
const subjectOf = memo((name: string) => {
  const parts = name.split(",");
  const first = split(cut(parts[0]));
  return first.length === 1 && parts[1] ? [...first, ...split(cut(parts[1]))] : first;
});
const aboutQuery = (name: string, query: string[]) => { const sub = subjectOf(name); return query.some(t => sub.some(w => w.startsWith(t))); };

// The USDA survey foods (FNDDS) are foods as people report eating them; SR Legacy is a lab reference with many rare
// variants. At an otherwise equal match the survey food comes first. Survey ids are the newer, larger ones.
const SURVEY_FROM = 2_000_000;
const lab = (f: Food) => Number(f.id.replace("gen-fdc-", "")) < SURVEY_FROM ? 15 : 0;

/* The bundled foods by the words in their names, so a search reads the words that start with what you typed and never
   the twelve thousand names. Which food is better is mostly settled by its name alone (fewer extra words, fewer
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
    const ws = words(f.name), subject = subjectOf(f.name);
    base[i] = (f.name.match(/,/g) ?? []).length * 40 + ws.length * 8 + f.name.length * 0.1 + lab(f);
    for (const w of new Set(ws)) put(by, w, i * 2 + (subject.includes(w) ? 1 : 0));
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
// that, then one that is what you typed (its subject), then the rest. When nothing has every word you typed ("takeaway
// sushi"), the nearest foods come instead, by how many of your words they have: an analogue to weigh your portion against.
// One letter matches thousands of foods and says nothing yet, so common foods start at two.
export const COMMON_FROM = 2;
const MOST_WORDS = 30;   // a bit to each word typed
export function searchCommon(all: Food[], q: string, limit = 30): { foods: Food[]; exact: boolean } {
  const query = queryOf(q).slice(0, MOST_WORDS);
  if (query.join("").length < COMMON_FROM) return { foods: [], exact: true };
  const at = indexOf(all), n = all.length, hit = new Int32Array(n), about = new Uint8Array(n), masks = new Set<number>();
  query.forEach((t, b) => {
    let lo = 0, hi = at.words.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (at.words[mid] < t) lo = mid + 1; else hi = mid; }
    for (; lo < at.words.length && at.words[lo].startsWith(t); lo++) for (const x of at.has[lo]) { const r = at.rank[x >> 1]; hit[r] |= 1 << b; if (x & 1) about[r] = 1; }
  });
  const every = 2 ** query.length - 1, exact = hit.includes(every);
  // The best of each kind, down the order: how many of your words it has, and whether it's what the food is.
  const kinds = new Map<number, number[]>();
  const count = (mask: number) => { let c = 0; for (; mask; mask &= mask - 1) c++; return c; };
  for (let r = 0; r < n; r++) {
    const mask = hit[r]; if (!mask || (exact && mask !== every)) continue;
    masks.add(mask);
    const kind = count(mask) * 2 + about[r], l = kinds.get(kind);
    if (!l) kinds.set(kind, [r]); else if (l.length < limit) l.push(r);
  }
  const score = new Map<number, number>();
  for (const [kind, l] of kinds) for (const r of l) score.set(r, (query.length - (kind >> 1)) * 10000 + (kind & 1 ? 0 : 1000) + at.base[at.order[r]]);
  for (const mask of masks) {
    const said = query.filter((_, b) => mask & (1 << b)).join(" "), missing = (query.length - count(mask)) * 10000;
    for (const [named, lead] of [[at.first, -500], [at.whole, -1000]] as const) for (const i of named.get(said) ?? []) if (hit[at.rank[i]] === mask) score.set(at.rank[i], missing + lead + at.base[i]);
  }
  return { foods: [...score].sort((a, b) => a[1] - b[1] || at.order[a[0]] - at.order[b[0]]).slice(0, limit).map(([r]) => all[at.order[r]]), exact };
}

// Grouping similar foods (an optional view, on by default): the USDA lists many near-identical foods (fourteen oils, a
// dozen sushi rolls). Within one search's results, foods that are what you typed (their subject has your word) and
// have nearly the same nutrition fold into one row you can open. Nothing is stored or curated: groups come from ranges
// around each group's best match, so new data groups itself.
export type CommonRow = { food: Food } | { key: string; name: string; members: Food[] };
// Two ranges: nearly identical nutrition (the oils) groups when the subjects share a word; merely similar nutrition needs
// mostly the same words (at least half, plurals counted as one), so rice cakes don't join rice flour.
const TIGHT = { kcal: Math.log(1.03), share: 0.02, words: 0.25 };
const LOOSE = { kcal: Math.log(1.15), share: 0.08, words: 0.5 };
const shares = (f: Food) => { const { p, c, f: fat } = f.per; const e = p * 4 + c * 4 + fat * 9 || 1; return [p * 4 / e, c * 4 / e, fat * 9 / e]; };
const STOP = new Set(["or", "and", "with", "without", "in", "of", "for", "the", "a", "to", "from", "on", "as", "nfs", "ns"]);
const stem = (w: string) => w.length > 3 ? w.replace(/(es|s)$/, "") : w;
const bag = memo((name: string) => new Set(words(name).filter(w => !STOP.has(w)).map(stem)));
const overlap = (a: Set<string>, b: Set<string>) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n / (a.size + b.size - n || 1); };
// What comparing two foods needs, worked out once for each.
type Made = { kcal: number; p: number; c: number; f: number; name: string };
const made = new WeakMap<Food, Made>();
const madeOf = (f: Food) => { let m = made.get(f); if (!m) { const [p, c, fat] = shares(f); made.set(f, m = { kcal: f.per.kcal, p, c, f: fat, name: f.name }); } return m; };
function within(a: Made, b: Made, r: { kcal: number; share: number }) {
  if (a.kcal < 5 || b.kcal < 5) return a.kcal < 5 && b.kcal < 5;
  return Math.abs(a.p - b.p) <= r.share && Math.abs(a.c - b.c) <= r.share && Math.abs(a.f - b.f) <= r.share && Math.abs(Math.log(a.kcal / b.kcal)) <= r.kcal;
}
// The tight range compares subjects ("Corn oil" and "Oil, olive, salad or cooking" are both oil); the loose range
// compares whole names. What isn't in the loose one isn't in the tight one either, and that settles most pairs.
const subjectBag = memo((name: string) => new Set(subjectOf(name).filter(w => !STOP.has(w)).map(stem)));
const near = (a: Made, b: Made) => within(a, b, LOOSE) &&
  ((within(a, b, TIGHT) && overlap(subjectBag(a.name), subjectBag(b.name)) >= TIGHT.words) || overlap(bag(a.name), bag(b.name)) >= LOOSE.words);
// Whether a group's members split their energy the same way (each macro's share within a point), so one macro ring
// stands for all of them.
export const sameMacros = (members: Food[]) => { const s0 = shares(members[0]); return members.every(m => shares(m).every((x, i) => Math.abs(x - s0[i]) <= 0.01)); };
// Named by the words every member shares, in the best match's order and commas: "Oil", "Chicken thigh, skin eaten".
function groupName(members: Food[]) {
  const bags = members.map(m => bag(m.name));
  const keep = (w: string) => bags.every(b => b.has(stem(w)));
  const clean = (w: string) => w.toLowerCase().replace(/[^a-z0-9%]/g, "");
  // A small word ("and", "with") stays when the words either side of it stay: "grilled with sauce".
  const part = (p: string) => { const ws = p.trim().split(/\s+/), on = ws.map(w => keep(clean(w)));
    return ws.filter((w, i) => on[i] || (STOP.has(clean(w)) && on[i - 1] && on[i + 1])).join(" "); };
  const parts = members[0].name.split(",").map(part).filter(Boolean);
  const base = parts.length ? parts.join(", ") : subjectOf(members[0].name)[0] ?? members[0].name;
  return base.charAt(0).toUpperCase() + base.slice(1);
}
// When two groups would share a name, each adds what sets its first members apart: "Sushi roll: tuna, shrimp".
function apart(members: Food[]) {
  const bags = members.map(m => bag(m.name));
  const own = members.map(m => words(m.name).find(w => !STOP.has(w) && !bags.every(b => b.has(stem(w))))).filter(Boolean);
  return [...new Set(own)].slice(0, 3).join(", ");
}
// A dish the USDA lists by every filling and fat is one family, whatever its nutrition: its first part, when that takes
// three words or more to say ("Egg omelet or scrambled egg"). Cuts and kinds of a one-word food (beef, cheese) aren't.
const familyOf = memo((name: string) => { const head = name.split(",")[0]; return words(head).filter(w => !STOP.has(w)).length >= 3 ? head : ""; });
// The plainest first (fewest parts, then shortest), and "fat added" gives way to the same thing unsaid.
function familyOrder(ms: Food[]) {
  const names = new Set(ms.map(f => `${f.name}|${f.per.kcal}`));
  return ms.filter(f => !/, fat added$/.test(f.name) || !names.has(`${f.name.replace(/, fat added$/, "")}|${f.per.kcal}`))
    .map(f => ({ f, n: f.name.split(",").length })).sort((a, b) => a.n - b.n || a.f.name.length - b.f.name.length).map(x => x.f);
}
/** What a group's member is called under the group's name: only what sets it apart. */
export const memberName = (group: string, name: string) => { const rest = name.startsWith(group + ", ") ? name.slice(group.length + 2) : ""; return rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : name; };
export function groupCommon(foods: Food[], q: string, rows = 30): CommonRow[] {
  const query = queryOf(q);
  type Kin = { key: string; family?: string; members: Food[] };
  // alike: the groups another food could join, each by its best match.
  const out: ({ food: Food } | Kin)[] = [], families = new Map<string, Food[]>(), alike: { lead: Made; members: Food[] }[] = [];
  for (const f of foods) {
    const family = familyOf(f.name), kin = families.get(family);
    if (kin) { kin.push(f); continue; }
    if (family) { const members = [f]; families.set(family, members); out.push({ key: f.id, family, members }); continue; }
    if (!aboutQuery(f.name, query)) { out.push({ food: f }); continue; }
    const m = madeOf(f), g = alike.find(x => near(x.lead, m));
    if (g) { g.members.push(f); continue; }
    const members = [f]; alike.push({ lead: m, members }); out.push({ key: f.id, members });
  }
  // Inside a group, survey foods (what people eat) come before lab variants, keeping the search order otherwise.
  const order = (ms: Food[]) => ms.map((f, i) => ({ f, i })).sort((a, b) => lab(a.f) - lab(b.f) || a.i - b.i).map(x => x.f);
  const shown: CommonRow[] = out.slice(0, rows).map(r => "members" in r ? (r.members.length > 1 && r.family ? { key: r.key, name: r.family, members: familyOrder(r.members) } : r.members.length > 1 ? { key: r.key, name: groupName(r.members), members: order(r.members) } : { food: r.members[0] }) : r);
  const count = new Map<string, number>();
  for (const r of shown) if ("members" in r) count.set(r.name, (count.get(r.name) ?? 0) + 1);
  return shown.map(r => "members" in r && count.get(r.name)! > 1 ? { ...r, name: `${r.name}: ${apart(r.members)}` } : r);
}
