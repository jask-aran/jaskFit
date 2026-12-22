// Search over named things (your foods, recipes, pots, and the common-foods database).
// Every word typed must start a word of the name: "oil" finds "Olive oil" and "Oil, canola", never "boiled";
// "chick thigh" finds "Chicken thigh". Common foods come only from public-domain data: the USDA database in
// public/foods-db.json, loaded and validated by services/foods.ts.
import type { Food } from "./types";

const split = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9%]+/).filter(Boolean);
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

// Lower is better: the exact name, then a food that is what you typed (its subject), then fewer extra words and
// fewer qualifiers.
// What a score needs from a name alone, worked out once per name.
const shape = memo((name: string) => {
  const ws = words(name);
  return { whole: ws.join(" "), first: split(name.split(",")[0]).join(" "), base: (name.match(/,/g) ?? []).length * 40 + ws.length * 8 + name.length * 0.1 };
});
function score(name: string, query: string[]) {
  const { whole, first, base } = shape(name), q = query.join(" ");
  const lead = whole === q ? -1 : first === q ? -0.5 : aboutQuery(name, query) ? 0 : 1;
  return lead * 1000 + base;
}

// The USDA survey foods (FNDDS) are foods as people report eating them; SR Legacy is a lab reference with many rare
// variants. At an otherwise equal match the survey food comes first. Survey ids are the newer, larger ones.
const SURVEY_FROM = 2_000_000;
const lab = (f: Food) => Number(f.id.replace("gen-fdc-", "")) < SURVEY_FROM ? 15 : 0;

// Common foods for a query, best first, at most `limit`. When nothing has every word you typed ("takeaway sushi"),
// the nearest foods come instead, by how many of your words they have: an analogue to weigh your portion against.
// One letter matches thousands of foods and says nothing yet, so common foods start at two.
export const COMMON_FROM = 2;
// Typing narrows: a food that has every word of "oil o" has every word of "oil", so each keystroke filters the last
// one's matches instead of the whole database (when every earlier word is the start of a word now).
const lastMatch = new WeakMap<Food[], { query: string[]; exact: Food[] }>();
const narrows = (from: string[], to: string[]) => from.every(t => to.some(u => u.startsWith(t)));
export function searchCommon(all: Food[], q: string, limit = 30): { foods: Food[]; exact: boolean } {
  const query = queryOf(q);
  if (query.join("").length < COMMON_FROM) return { foods: [], exact: true };
  const pick = (scored: { f: Food; s: number }[]) => scored.sort((a, b) => a.s - b.s).slice(0, limit).map(({ f }) => f);
  const last = lastMatch.get(all);
  const exact = (last && narrows(last.query, query) ? last.exact : all).filter(f => matches(f.name, query));
  lastMatch.set(all, { query, exact });
  if (exact.length) return { foods: pick(exact.map(f => ({ f, s: score(f.name, query) + lab(f) }))), exact: true };
  const near = all.map(f => {
    const hit = query.filter(t => matches(f.name, [t]));
    return { f, hit, s: (query.length - hit.length) * 10000 + score(f.name, hit.length ? hit : query) + lab(f) };
  }).filter(x => x.hit.length);
  return { foods: pick(near), exact: false };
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
function within(a: Food, b: Food, r: { kcal: number; share: number }) {
  const ka = a.per.kcal, kb = b.per.kcal;
  if (ka < 5 || kb < 5) return ka < 5 && kb < 5;
  if (Math.abs(Math.log(ka / kb)) > r.kcal) return false;
  const sa = shares(a), sb = shares(b);
  return sa.every((x, i) => Math.abs(x - sb[i]) <= r.share);
}
// The tight range compares subjects ("Corn oil" and "Oil, olive, salad or cooking" are both oil); the loose range
// compares whole names.
const subjectBag = memo((name: string) => new Set(subjectOf(name).filter(w => !STOP.has(w)).map(stem)));
const near = (a: Food, b: Food) =>
  (within(a, b, TIGHT) && overlap(subjectBag(a.name), subjectBag(b.name)) >= TIGHT.words) ||
  (within(a, b, LOOSE) && overlap(bag(a.name), bag(b.name)) >= LOOSE.words);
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
  const out: ({ food: Food } | { key: string; family?: string; members: Food[] })[] = [], families = new Map<string, Food[]>();
  for (const f of foods) {
    const family = familyOf(f.name), kin = families.get(family);
    if (kin) { kin.push(f); continue; }
    if (family) { const members = [f]; families.set(family, members); out.push({ key: f.id, family, members }); continue; }
    const g = aboutQuery(f.name, query) ? out.find((r): r is { key: string; family?: string; members: Food[] } => "members" in r && !r.family && near(r.members[0], f)) : undefined;
    if (g) g.members.push(f);
    else out.push(aboutQuery(f.name, query) ? { key: f.id, members: [f] } : { food: f });
  }
  // Inside a group, survey foods (what people eat) come before lab variants, keeping the search order otherwise.
  const order = (ms: Food[]) => ms.map((f, i) => ({ f, i })).sort((a, b) => lab(a.f) - lab(b.f) || a.i - b.i).map(x => x.f);
  const shown: CommonRow[] = out.slice(0, rows).map(r => "members" in r ? (r.members.length > 1 && r.family ? { key: r.key, name: r.family, members: familyOrder(r.members) } : r.members.length > 1 ? { key: r.key, name: groupName(r.members), members: order(r.members) } : { food: r.members[0] }) : r);
  const count = new Map<string, number>();
  for (const r of shown) if ("members" in r) count.set(r.name, (count.get(r.name) ?? 0) + 1);
  return shown.map(r => "members" in r && count.get(r.name)! > 1 ? { ...r, name: `${r.name}: ${apart(r.members)}` } : r);
}
