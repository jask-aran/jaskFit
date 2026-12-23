import { KJ } from "./calc";
import type { Label } from "./label";

// Nutrition figures from the words in a photo of a label. The words come from the phone's own text reader
// (services/labelReader.ts) with where each one is; everything here is geometry and arithmetic, so it costs nothing and
// can be tested. It finds the rows it needs (energy, protein, carbs, fat), the column that's per 100 g or 100 ml, and
// checks the four against each other: the macros have to make about the energy.
export type Word = [text: string, x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number];
export type LabelRead = { label: Label; /** The figures agree with each other. */ sure: boolean };

type W = { t: string; l: number; r: number; x: number; y: number; h: number; a: number };
type Num = { v: number; unit: "" | "g" | "mg" | "kj" | "kcal" | "%"; x: number; y: number; l: number; w: W };

const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s[s.length >> 1] ?? 0; };

/** Print beside the table is sometimes read as part of its last figure ("130gMILK", "1009FLAKES", "kJ1780"). Cut apart,
    each piece keeps its share of the width. */
const GLUED = [/^(.*\d\s*g)([A-Z]{2,}.*)$/, /^([1l][0oO]{2}[g9])([A-Z]{3,}.*)$/, /^(\d[\d.,]*)([A-Z]{3,}.*)$/, /^(k[Jj])(\d.*)$/];
const unglue = (words: readonly Word[]): Word[] => words.flatMap(w => {
  const m = GLUED.map(r => r.exec(w[0])).find(Boolean); if (!m) return [w];
  const [, x0, y0, x1, y1, x2, y2, x3, y3] = w, k = m[1].length / w[0].length, mid = (a: number, b: number) => a + (b - a) * k;
  return [[m[1], x0, y0, mid(x0, x1), mid(y0, y1), mid(x3, x2), mid(y3, y2), x3, y3], [m[2], mid(x0, x1), mid(y0, y1), x1, y1, x2, y2, mid(x3, x2), mid(y3, y2)]] as Word[];
});
/** The words turned upright, whichever way the label was held. */
const upright = (words: readonly Word[]) => turned(words).all;
function turned(words: readonly Word[]): { all: W[]; tilt: number } {
  const raw = unglue(words).map(([t, x0, y0, x1, y1, x2, y2, x3, y3]) => ({ t, x: (x0 + x1 + x2 + x3) / 4, y: (y0 + y1 + y2 + y3) / 4, w: Math.hypot(x1 - x0, y1 - y0), h: Math.hypot(x3 - x0, y3 - y0), a: Math.atan2(y1 - y0, x1 - x0) }));
  // Long words say best which way the lines run. Averaged as directions, so 179° and -179° agree.
  const long = raw.filter(w => w.t.length > 3), use = long.length ? long : raw;
  const s = use.reduce((n, w) => n + Math.sin(w.a) * w.w, 0), c = use.reduce((n, w) => n + Math.cos(w.a) * w.w, 0), tilt = Math.atan2(s, c), sin = Math.sin(-tilt), cos = Math.cos(-tilt);
  const all = raw.map(w => { const x = w.x * cos - w.y * sin, y = w.x * sin + w.y * cos; let a = w.a - tilt; while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI;
    return { t: w.t, x, y, l: x - w.w / 2, r: x + w.w / 2, h: w.h, a: Math.abs(a) > 0.5 ? 0 : a }; });
  return { all, tilt };
}

/** The words to the right on the same line, nearest first: enough for a heading or "Serving size: 30 g". */
const across = (from: W, all: readonly W[]) => all.filter(w => w !== from && w.x > from.x && Math.abs(w.y - from.y - Math.tan(from.a) * (w.x - from.x)) < from.h * 0.6).sort((a, b) => a.x - b.x);

const digits = (s: string) => s.replace(/[oOQD]/g, "0").replace(/[lI|!]/g, "1").replace(/[sS]/g, "5").replace(/B/g, "8").replace(/^(\d),(\d{3})$/, "$1$2").replace(/[,·]/g, ".").replace(/^0(\d+)$/, "0.$1");
const FIG = /([0-9OlI](?:[0-9OolIsSB|]*)(?:[.,·][0-9OolIsSB]+)?)\s*(kj|kd|ki|kl|k\)|w|kcal|kcai|kca|cal|cai|mg|mcg|ma|g|q|%|k)?(?![a-z0-9])/gi;
const unitOf = (u: string): Num["unit"] => /^kc|^ca/i.test(u) ? "kcal" : /^(k|w)/i.test(u) ? "kj" : /^m/i.test(u) ? "mg" : /^[gq]/i.test(u) ? "g" : u === "%" ? "%" : "";
/** The numbers in some words, with their units, wherever the reader split them: "8.9g", "8.9 g", "2793 kJ/679 kcal".
    ws: in reading order. */
function numbers(ws: readonly W[]): Num[] {
  const out: Num[] = [];
  ws.forEach((w, i) => {
    const t = w.t.replace(/^[|\]\[(<~≤]+|[|\]\[]+$/g, "");
    if (/^(trace|traces|nil|tr)\.?$/i.test(t)) { out.push({ v: 0, unit: "g", x: w.x, y: w.y, l: w.l, w }); return; }
    // A "g" of its own is sometimes read as a 9.
    const was = ws[i - 1]; if (/^[98q]$/.test(t) && was && /\d$/.test(was.t) && w.l - was.r < w.h * 0.9 && Math.abs(w.y - was.y) < w.h * 0.5) return;
    const parts = [...t.matchAll(FIG)].filter(m => /\d/.test(m[1]) || /^[oO]$/.test(m[1]));
    parts.forEach((m, k) => {
      const v = Number(digits(m[1])); if (!Number.isFinite(v)) return;
      const next = ws[i + 1]; let u = unitOf(m[2] ?? "");
      if (!u && k === parts.length - 1 && next && next.l - w.r < w.h * 1.6 && Math.abs(next.y - w.y) < w.h * 0.6) u = /^[(/]?(kj|kd|ki|kcal|cal|mg|mcg|ma|g|%|k|[98q]$)/i.test(next.t) ? /^[98]$/.test(next.t) ? "g" : unitOf(next.t.replace(/^[(/]/, "")) : "";
      const x = parts.length === 1 ? w.x : w.l + (w.r - w.l) * ((m.index! + m[0].length / 2) / Math.max(1, t.length));
      out.push({ v, unit: u, x, y: w.y, l: w.l, w });
    });
  });
  return out;
}

// The rows of a nutrition table, in the languages on packs sold in English-speaking shops. The ones not needed still
// matter: they say where the lines are.
type Key = "energy" | "p" | "c" | "f" | "sat" | "sug" | "other";
const NAMES: [Key, string[]][] = [
  ["energy", ["energy", "energie", "energi", "energia", "calories", "kilojoules"]],
  ["p", ["protein", "proteins", "proteine", "proteines", "proteina", "eiweiss", "eiwitten"]],
  ["c", ["carbohydrate", "carbohydrates", "carbohydrat", "carboidrati", "carbohidratos", "glucides", "kohlenhydrate", "koolhydraten", "kolhydrat", "carbs"]],
  ["f", ["fat", "fats", "lipides", "fett", "vetten", "grassi", "grasas"]],
  ["sat", ["saturates", "saturated", "saturi"]],
  ["sug", ["sugars", "sugar", "zuccheri"]],
  ["other", ["fibre", "fiber", "salt", "sale", "sodium", "polyunsaturated", "monounsaturated", "polyunsaturates", "monounsaturates", "trans", "cholesterol", "calcium", "potassium", "polyols", "starch"]],
];
const plain = (s: string) => s.normalize("NFD").replace(/[^\p{L}]/gu, "").toLowerCase();
/** Letters to change to make one word the other, up to 2. */
function apart(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))); row = next; }
  return row[b.length];
}
function keyOf(word: string): Key | undefined {
  const s = plain(word); if (s.length < 3) return undefined;
  let best: Key | undefined, cost = 3;
  for (const [key, names] of NAMES) for (const n of names) { const d = s === n ? 0 : n.length < 5 ? 3 : apart(s, n); if (d < cost && d <= (n.length > 6 ? 2 : 1)) { cost = d; best = key; } }
  return best;
}
type Row = { key: Key; w: W };
function rowsOf(all: W[]): Row[] {
  const out: Row[] = [];
  for (const w of all) {
    const key = keyOf(w.t); if (!key) continue;
    const line = all.filter(o => o !== w && Math.abs(o.y - w.y) < w.h * 0.55 && Math.abs(o.x - w.x) < w.h * 9), before = line.filter(o => o.r < w.l + w.h * 0.3 && w.l - o.r < w.h).sort((a, b) => b.x - a.x)[0];
    // "Saturated fat" and "low fat milk" aren't the fat row; "Fat, total" and "Fat (g)" are.
    if (key === "f" && before && /\p{L}{2}/u.test(before.t) && !/^(total|of)$/i.test(plain(before.t))) continue;
    if (key === "f" && line.some(o => o.x > w.x && o.l - w.r < w.h * 1.5 && /^(free|saturated|acids?)$/.test(plain(o.t)))) continue;
    out.push({ key, w });
  }
  return out;
}

type Heading = { x: number; y: number; unit: "g" | "ml" };
/** Where "per 100 g" or "per 100 ml" is printed. */
function hundreds(all: W[]): Heading[] {
  return all.flatMap(w => {
    const m = /(?:^|[^0-9.,])[1li][0o]{2}\s*(g|ml|m1|mi|q|9)?8?[^0-9a-z]*$/i.exec(w.t); if (!m) return [];
    const next = across(w, all).find(o => o.l - w.r < w.h * 1.5), unit = /^m/i.test(m[1] ?? "") || (!m[1] && next && /^m[l1i]/i.test(next.t)) ? "ml" as const : "g" as const;
    return m[1] || (next && /^(g|gr|grams?|ml)\b/i.test(next.t)) || /^\W*(per)?\W*100\W*$/i.test(w.t) ? [{ x: w.x, y: w.y, unit }] : [];
  });
}

/** How far off the macros are from the energy, 0 being spot on. Fibre and polyols leave some room. */
const miss = (kcal: number, p: number, c: number, f: number) => { const m = 4 * p + 4 * c + 9 * f, d = Math.abs(m - kcal); return d <= 4 ? d / 200 : d / Math.max(kcal, m, 25); };

/** What a printed figure could be: as read, or with the "g" after it misread as a digit, or its point lost. */
function spellings(n: Num): { v: number; cost: number }[] {
  const s = String(n.v), end = n.unit !== "g" && /[986]$/.test(s) && s.length > 1, two = /\.\d\d$/.test(s), out = [{ v: n.v, cost: end && two ? 0.02 : 0 }];
  if (end) out.push({ v: Number(s.slice(0, -1)), cost: two ? 0 : 0.03 });
  if (Number.isInteger(n.v) && n.v >= 10) { out.push({ v: n.v / 10, cost: 0.05 }); if (n.unit !== "g" && n.v >= 100) out.push({ v: Number(s.slice(0, -1)) / 10, cost: 0.08 }); }
  return out.filter(o => o.v <= 100);
}

type Column = { nums: Num[]; l: number; r: number; x: number };
/** The columns of figures beside the names: numbers whose widths overlap, going down. */
function columnsOf(nums: Num[]): Column[] {
  const out: Column[] = [];
  for (const n of [...nums].sort((a, b) => (a.w.r - a.w.l) - (b.w.r - b.w.l))) {
    const c = out.find(c => n.x > c.l - n.w.h * 0.4 && n.x < c.r + n.w.h * 0.4);
    if (c) { c.nums.push(n); c.l = Math.min(c.l, n.x - n.w.h); c.r = Math.max(c.r, n.x + n.w.h); c.x = median(c.nums.map(q => q.x)); }
    else out.push({ nums: [n], l: n.x - n.w.h * 1.2, r: n.x + n.w.h * 1.2, x: n.x });
  }
  return out;
}

type Fit = { at: (r: Row) => number; got: Map<Row, Num>; cost: number };
/** Which figure in a column belongs to which name. A creased or curved pack slides one column against the other by up to
    a line or more, so all the names are fitted to all the figures at once: the slope, and how it changes going down, that
    lands most of them. Slipping a whole line can look nearly as good, so the few best ways are kept for the arithmetic to
    settle. */
function fits(rows: Row[], col: Column, h: number): Fit[] {
  const mid = median(rows.map(r => r.w.y)), names = rows.filter(r => r.key !== "energy"), figs = col.nums.filter(n => n.unit !== "kj" && n.unit !== "kcal"), ways = new Map<string, Fit>();
  for (let s = -0.16; s <= 0.161; s += 0.008) for (const bend of [-0.06, -0.03, 0, 0.03, 0.06]) {
    const at = (r: Row) => r.w.y + (s + bend * (r.w.y - mid) / (h * 10)) * (col.x - r.w.x), got = new Map<Row, Num>(); let cost = (Math.abs(s) + Math.abs(bend)) * 1.2; const used = new Set<Num>();
    for (const r of names) {
      let n: Num | undefined, d = h * 0.62; const y = at(r);
      for (const q of figs) if (!used.has(q)) { const e = Math.abs(q.y - y); if (e < d) { d = e; n = q; } }
      if (n) { used.add(n); got.set(r, n); cost += d / h; } else cost += 0.8;
    }
    const as = names.map(r => figs.indexOf(got.get(r)!)).join(), was = ways.get(as); if (!was || cost < was.cost) ways.set(as, { at, got, cost });
  }
  return [...ways.values()].sort((a, b) => a.cost - b.cost).slice(0, 6);
}

/** The energies printed in a column: beside the name, or on the line under it when kJ and kcal take two. */
function energies(row: Row, col: Column, y: number, end: number, h: number, all: W[]): { v: number; cost: number }[] {
  const near = col.nums.filter(n => n.unit !== "g" && n.y > y - h * 1.3 && n.y < Math.min(end - h * 0.35, y + h * 2.6)), said = [row.w, ...across(row.w, all).filter(o => o.x < col.l).slice(0, 3)].map(w => w.t).join(" ");
  const kj = /kj/i.test(said), kcal = /k?cal/i.test(said.replace(/^calories/i, "kcal"));
  const typed = near.map(n => ({ n, u: n.unit === "kj" || n.unit === "kcal" ? n.unit : n.v > 950 || (kj && !kcal) ? "kj" : kcal && !kj ? "kcal" : "" }));
  const out = [...typed.filter(q => q.u === "kcal").map(q => ({ v: q.n.v, cost: 0 })), ...typed.filter(q => q.u === "kj").map(q => ({ v: q.n.v / KJ, cost: 0.01 })), ...typed.filter(q => !q.u && q.n.v > 0).flatMap(q => [{ v: q.n.v, cost: 0.06 }, { v: q.n.v / KJ, cost: 0.06 }])];
  // kJ and kcal that say the same thing vouch for each other.
  return out.filter(o => o.v <= 930).map(o => ({ v: o.v, cost: o.cost - (out.some(q => q !== o && Math.abs(q.v - o.v) < Math.max(2, o.v * 0.02)) ? 0.08 : 0) }));
}

/** The amount in a serving, from "Serving size: 30 g", "per serve (30g)" or a second column headed "Per 30g". */
function servingOf(all: W[]): { amt: number; unit: "g" | "ml" } | undefined {
  let per: { amt: number; unit: "g" | "ml" } | undefined;
  for (const w of all) {
    const s = plain(w.t); if (!/^(per|serving|serve|portion|size|approx|slice|bar)/.test(s)) continue;
    const line = [w, ...across(w, all).filter(o => o.l - w.r < w.h * 9).slice(0, 6)].map(o => o.t).join(" "), m = /(\d+(?:[.,]\d+)?)\s*(g|q|ml)\b/i.exec(line), amt = m && Number(m[1].replace(",", "."));
    if (!m || !amt || amt === 100 || amt < 2 || amt > 1000) continue;
    const got = { amt, unit: /^m/i.test(m[2]) ? "ml" as const : "g" as const };
    if (/^serv(ing|e)$|^portion$/.test(s) && /size/i.test(line)) return got;
    per ??= got;
  }
  return per;
}

/** What a whole pack holds: its net weight if that's in view, else "Servings per package: 4" times the size of one. */
export function packIn(words: readonly Word[]): { amt: number; unit: "g" | "ml" } | undefined {
  const all = upright(words), num = (s: string) => Number(s.replace(",", ".")), ok = (amt: number) => amt >= 5 && amt <= 20000;
  const line = (w: W) => [w, ...across(w, all).filter(o => o.l - w.r < w.h * 24).slice(0, 8)].map(o => o.t).join(" ");
  for (const w of all) {
    const s = plain(w.t), said = /^nett?(wt|weight|contents?)?$/.test(s) ? /(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l)\b/i.exec(line(w)) : /^(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l)\s*(?:nett?|e|℮)(?=\s|$)/i.exec(line(w));
    if (!said) continue;
    const big = /^(kg|l)$/i.test(said[2]), amt = num(said[1]) * (big ? 1000 : 1); if (ok(amt)) return { amt, unit: /l$/i.test(said[2]) ? "ml" : "g" };
  }
  const one = servingOf(all); if (!one) return undefined;
  for (const w of all) {
    if (!/^serv(ings?|es?)$/.test(plain(w.t))) continue;
    const m = /^\W*\w+\W+(?:per|\/)\W*(?:pack|package|packet|container|can|jar|bottle|tub|box|bag)\b\D{0,12}?(\d+(?:[.,]\d+)?)(?![\d.,]*\s*(?:g|ml)\b)(?!\d)/i.exec(line(w)), n = m && num(m[1]);
    if (n && n >= 1 && n <= 200 && ok(n * one.amt)) return { amt: Math.round(n * one.amt), unit: one.unit };
  }
  return undefined;
}

/** Labels printed as running text ("Energy 549kJ/132kcal, Fat 10.0g, of which saturates 6.7g…"), or as two short tables
    side by side: the figure straight after each name. Only an answer whose energy agrees is one. */
function inline(all: W[]): { kcal: number; p: number; c: number; f: number; unit: "g" | "ml"; miss: number; headed: boolean } | undefined {
  const lines: W[][] = []; for (const w of [...all].sort((a, b) => a.y - b.y)) { const l = lines.find(l => { const o = l.reduce((n, q) => Math.abs(q.x - w.x) < Math.abs(n.x - w.x) ? q : n); return Math.abs(o.y - w.y) < Math.min(o.h, w.h) * 0.55; }); if (l) l.push(w); else lines.push([w]); }
  const text = lines.map(l => l.sort((a, b) => a.x - b.x)).sort((a, b) => a[0].y - b[0].y).flat(), rows = new Set(rowsOf(all).map(r => r.w)), heads = hundreds(all);
  type Hit = { key: Key; i: number; vs: { v: number; cost: number }[] };
  const hits: Hit[] = text.flatMap((w, i) => {
    const key = rows.has(w) ? keyOf(w.t) : undefined; if (!key || key === "other" || key === "sat" || key === "sug") return [];
    const nums = numbers(text.slice(i + 1, i + 5)).filter(n => n.unit !== "%" && n.unit !== "mg"); if (!nums.length) return [];
    if (key !== "energy") return [{ key, i, vs: spellings(nums[0]) }] as Hit[];
    const kc = nums.find(n => n.unit === "kcal"), kj = nums.find(n => n.unit === "kj"), v = kc?.v ?? (kj ? kj.v / KJ : undefined); return (v === undefined ? [] : [{ key, i, vs: [{ v, cost: 0 }] }]) as Hit[];
  });
  let best: ReturnType<typeof inline>, low = Infinity;
  for (const e of hits.filter(h => h.key === "energy")) {
    // The first of each after this energy: the next energy starts the next set, per serving.
    const stop = hits.find(h => h.key === "energy" && h.i > e.i)?.i ?? Infinity, one = (k: Key) => hits.find(h => h.key === k && h.i > e.i && h.i < stop), [P, C, F] = (["p", "c", "f"] as const).map(one);
    if (!P || !C || !F) continue;
    const before = heads.map(q => ({ q, i: text.findIndex(w => Math.abs(w.x - q.x) < 1 && Math.abs(w.y - q.y) < 1) })).filter(o => o.i >= 0 && o.i < P.i).at(-1);
    for (const p of P.vs) for (const c of C.vs) for (const f of F.vs) { if (p.v + c.v + f.v > 103) continue; const off = miss(e.vs[0].v, p.v, c.v, f.v), k = off + p.cost + c.cost + f.cost + (before ? 0 : 0.1) + e.i / 1e4; if (k < low) { low = k; best = { kcal: e.vs[0].v, p: p.v, c: c.v, f: f.v, unit: before?.q.unit ?? "g", miss: off, headed: !!before }; } }
  }
  return best;
}

/** Whether a label's own figures agree: its macros make about its energy. */
export const labelAgrees = (l: Label) => l.kcal !== undefined && l.p !== undefined && l.c !== undefined && l.f !== undefined &&
  (l.perUnit === "serving" || l.p + l.c + l.f <= 103) && miss(l.kcal, l.p, l.c, l.f) < 0.12;

const per100 = (l: Label) => { const k = l.perUnit === "serving" ? (l.serving ? 100 / l.serving : undefined) : 100 / (l.perAmt || 100); return k && [l.kcal, l.p, l.c, l.f].map(v => v === undefined ? undefined : v * k); };
/** Whether two readings of one label say the same. */
export function sameLabel(a: Label, b: Label) {
  const x = per100(a), y = per100(b);
  return !!x && !!y && x.every((v, i) => v !== undefined && y[i] !== undefined && Math.abs(v - y[i]!) <= Math.max(i ? 0.3 : 3, Math.abs(v) * 0.03));
}
/** One answer from the phone's reading and the model's. Two that match are sure. Two that each add up but differ mean one
    took the wrong column or product: the model's is shown, to be checked. Alone, a reading is sure if it adds up. */
export function bestLabel(phone: LabelRead | undefined, model: Label | undefined): LabelRead | undefined {
  if (!model) return phone;
  const adds = labelAgrees(model), count = (l: Label) => [l.kcal, l.p, l.c, l.f].filter(v => v !== undefined).length;
  if (!phone) return { label: model, sure: adds };
  if (sameLabel(phone.label, model)) return { label: { ...model, ...phone.label, serving: model.serving ?? phone.label.serving }, sure: adds };
  if (adds) return { label: model, sure: !phone.sure };
  return phone.sure || count(phone.label) >= count(model) ? { ...phone, sure: false } : { label: model, sure: false };
}

/** Two looks at one label, the second closer. The same answer twice is sure; two that differ are to be checked. */
export function betterRead(far: LabelRead | undefined, near: LabelRead | undefined): LabelRead | undefined {
  if (!far || !near) return far ?? near;
  if (sameLabel(far.label, near.label)) return { label: near.label, sure: far.sure || near.sure };
  if (far.sure && near.sure) return { ...near, sure: false };
  const count = (l: Label) => [l.kcal, l.p, l.c, l.f].filter(v => v !== undefined).length;
  return near.sure ? near : far.sure ? far : count(near.label) >= count(far.label) ? near : far;
}

/** Where the table is once the photo is turned by -tilt about its corner, to show it straight. */
export type Table = { x: number; y: number; w: number; h: number; tilt: number };
export function tableIn(words: readonly Word[]): Table | undefined {
  const { all, tilt } = turned(words), rows = rowsOf(all); if (rows.length < 4) return undefined;
  const h = median(rows.map(r => r.w.h)), left = median(rows.map(r => r.w.l)), mine = rows.filter(r => Math.abs(r.w.l - left) < h * 8), top = Math.min(...mine.map(r => r.w.y)) - h * 5, end = Math.max(...mine.map(r => r.w.y)) + h * 2;
  // As wide as its columns of figures go: numbers in the ingredients beside it don't line up down the rows.
  const l = Math.min(...mine.map(r => r.w.l)) - h, figs = numbers(all.filter(w => w.y > top && w.y < end && w.l > left + h && w.l < left + h * 45 && /^\W*[\dOolI][\d.,OolI]*\s*(kj|kcal|cal|mg|g|%|9)?\W*$/i.test(w.t)));
  const right = Math.max(...columnsOf(figs).filter(c => c.nums.length >= Math.max(3, mine.length * 0.45)).flatMap(c => c.nums.map(n => n.w.r)), left + h * 8) + h * 1.2;
  // Up to its title, with the servings lines between, however big they're printed. Those lines run past the names, and
  // may run past the figures too.
  const above = all.filter(w => w.y < top + h * 5 && w.y > top - h * 14 && w.x > l && w.x < right), title = above.filter(w => /^nutri/.test(plain(w.t))).sort((a, b) => b.y - a.y)[0];
  const said = above.filter(w => (!title || w.y >= title.y - title.h) && /^(nutri|informat|serv|size|per|pack|average|avg|quantity|approx)/.test(plain(w.t))), lines = said.flatMap(w => { const line = [w]; for (const o of across(w, all)) { if (o.l - line.at(-1)!.r > h * 1.5 || o.r > right + h * 2) break; line.push(o); } return line; });
  const head = Math.min(top, ...said.map(w => w.y - w.h)), wide = Math.max(right, ...lines.map(w => w.r + h * 0.6));
  return { x: Math.min(l, ...said.map(w => w.l - h)), y: head, w: wide - Math.min(l, ...said.map(w => w.l - h)), h: end + h * 1.5 - head, tilt };
}

export function readLabelText(words: readonly Word[]): LabelRead | undefined {
  const all = upright(words), rows = rowsOf(all), heads = hundreds(all), serving = servingOf(all);
  type Try = { kcal?: number; p?: number; c?: number; f?: number; unit: "g" | "ml"; score: number; miss: number; headed: boolean };
  let best: Try | undefined, set: Try[] = [], large: Try[] = [];
  // Each protein, carbs or fat row may head its own table; the reading that agrees with itself best wins.
  for (const anchor of rows.filter(r => r.key === "p" || r.key === "c").concat(rows.filter(r => r.key === "f"))) {
    const h = anchor.w.h, table = rows.filter(r => Math.abs(r.w.l - anchor.w.l) < h * 7 && Math.abs(r.w.y - anchor.w.y) < h * 24 && r.w.h > h * 0.55 && r.w.h < h * 1.8);
    // One row of each, the nearest; a second "protein" is a claim elsewhere on the pack.
    const one = (k: Key) => table.filter(r => r.key === k).sort((a, b) => Math.abs(a.w.y - anchor.w.y) - Math.abs(b.w.y - anchor.w.y))[0];
    const E = one("energy"), P = one("p"), C = one("c"), F = one("f"), use = table.filter(r => r.key === "other" || r.key === "sat" || r.key === "sug" || r === E || r === P || r === C || r === F);
    if ([P, C, F].filter(Boolean).length < 2) continue;
    const top = Math.min(...use.map(r => r.w.y)), end = Math.max(...use.map(r => r.w.y)), right = median(use.map(r => r.w.l));
    const nums = numbers(all.filter(w => w.l > right + h && w.y > top - h * 2.5 && w.y < end + h * 2.5).sort((a, b) => Math.abs(a.y - b.y) < h * 0.5 ? a.x - b.x : a.y - b.y)).filter(n => n.unit !== "%" && n.unit !== "mg");
    const cols = columnsOf(nums).filter(c => c.nums.length >= Math.max(2, use.length * 0.35)).sort((a, b) => a.x - b.x), over = heads.filter(q => q.y < top + h * 2.2 && q.y > top - h * 13);
    const tries: Try[] = [], bigs: Try[] = [];
    for (const col of cols) {
      const head = over.map(q => ({ q, d: Math.abs(q.x - col.x) })).sort((a, b) => a.d - b.d)[0], mine = head && head.d < h * 5 && !cols.some(c => c !== col && Math.abs(c.x - head.q.x) < head.d);
      // Without a heading, the column that isn't a serving: usually the bigger figures.
      const lead = mine ? 0.4 : over.length ? 0 : cols.length === 1 ? 0.15 : median(col.nums.map(n => n.v)) >= Math.max(...cols.map(c => median(c.nums.map(n => n.v)))) ? 0.1 : 0;
      let top1: Try | undefined, serve: Try | undefined;
      for (const m of fits(use, col, h)) {
        const figs = (r?: Row) => { const n = r && m.got.get(r); return n ? spellings(n) : [{ v: undefined as number | undefined, cost: 0.35 }]; }, part = (k: Key) => { const q = use.find(r => r.key === k), n = q && m.got.get(q); return n ? Math.min(...spellings(n).map(s => s.v)) : 0; };
        const after = use.filter(r => r !== E && E && r.w.y > E.w.y).map(m.at), es = E ? energies(E, col, m.at(E), Math.min(...after, Infinity), h, all) : [], sat = part("sat"), sug = part("sug");
        for (const e of es.length ? es : [{ v: undefined as number | undefined, cost: 0.35 }]) for (const p of figs(P)) for (const c of figs(C)) for (const f of figs(F)) {
          // More than 100 g in 100 g is a big serving's column: never the answer, but it says how big the serving is.
          const big = (p.v ?? 0) + (c.v ?? 0) + (f.v ?? 0) > 103; if (big && mine) continue;
          const off = e.v !== undefined && p.v !== undefined && c.v !== undefined && f.v !== undefined ? miss(e.v, p.v, c.v, f.v) : 0.45;
          // Sugars are some of the carbs, and saturates some of the fat.
          const odd = (f.v !== undefined && sat > f.v + 0.2 ? 0.3 : 0) + (c.v !== undefined && sug > c.v + 0.2 ? 0.3 : 0);
          const score = lead - e.cost - p.cost - c.cost - f.cost - odd - off * 1.5 - m.cost / Math.max(1, use.length) * 0.35;
          if (big ? !serve || score > serve.score : !top1 || score > top1.score) { const t: Try = { kcal: e.v, p: p.v, c: c.v, f: f.v, unit: (mine ? head!.q : over[0])?.unit ?? "g", score, miss: off + odd, headed: !!mine }; if (big) serve = t; else top1 = t; }
        }
      }
      if (serve && serve.miss < 0.12 && !(top1 && top1.miss < 0.12)) bigs.push(serve);
      if (top1) { tries.push(top1); if (!best || top1.score > best.score) { best = top1; set = tries; large = bigs; } }
    }
  }
  // Two columns that both add up are a serving and 100 g, and the serving's size says which is which.
  const s = serving?.amt, was = best, other = was && was.miss < 0.12 && set.filter(q => q !== was && q.miss < 0.12 && q.kcal && was.kcal && Math.abs(q.kcal / was.kcal - 1) > 0.08).sort((a, b) => b.score - a.score)[0];
  if (s && was && other && Math.abs(Math.abs(Math.log(was.kcal! / other.kcal!)) - Math.abs(Math.log(100 / s))) < 0.15) { const k = Math.log(was.kcal! / other.kcal!), want = Math.log(100 / s); best = Math.abs(k - want) <= Math.abs(-k - want) ? { ...was, headed: was.headed || Math.abs(k - want) < 0.1 } : { ...other, headed: Math.abs(-k - want) < 0.1 }; }
  // The two columns also say how big a serving is, and what's printed can be something else: noodles "546 g" with their
  // water, for figures that are the dry cake's.
  const pair = best && (set.find(q => q !== best && q.miss < 0.12) ?? large[0]), of = best && pair ? ([[pair.kcal, best.kcal], [pair.p, best.p], [pair.c, best.c], [pair.f, best.f]] as const).flatMap(([a, b]) => a && b && b >= 5 ? [a / b] : []) : [];
  const share = best?.headed && of.length >= 2 && Math.max(...of) / Math.min(...of) < 1.15 ? median(of) * 100 : undefined;
  const size = share && (!serving || Math.abs(serving.amt / share - 1) > 0.15) ? Math.round(share) : serving && best && serving.unit === best.unit ? serving.amt : undefined;
  // Every row of one column is the same share of the other. One that isn't was misread, in either. (Not the
  // tiny ones: "less than 1 g" is the same in both.)
  const k = share ? share / 100 : of.length >= 2 ? median(of) : undefined, uneven = !!(best && pair && k) && ([[pair.kcal, best.kcal], [pair.p, best.p], [pair.c, best.c], [pair.f, best.f]] as const).some(([a, b]) => a !== undefined && b !== undefined && b > 1.5 && Math.abs(a - b * k!) > 0.1 + 0.07 * b * k!);
  const line = inline(all); if (line && (!best || best.miss >= 0.12 || !best.headed) && line.miss < 0.08) best = { ...line, score: 0 };
  if (!best || [best.kcal, best.p, best.c, best.f].filter(v => v !== undefined).length < 2) return undefined;
  const r1 = (v?: number) => v === undefined ? undefined : Math.round(v * 10) / 10;
  return { sure: best.headed && best.miss < 0.12 && !uneven, label: { kcal: best.kcal === undefined ? undefined : Math.round(best.kcal), p: r1(best.p), c: r1(best.c), f: r1(best.f), perAmt: 100, perUnit: best.unit, servingUnit: best.unit, ...(size ? { serving: size } : {}) } };
}
