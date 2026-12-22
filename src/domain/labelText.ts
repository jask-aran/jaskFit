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

/** The words turned upright, whichever way the label was held. */
function upright(words: readonly Word[]): W[] {
  const raw = words.map(([t, x0, y0, x1, y1, x2, y2, x3, y3]) => ({ t, x: (x0 + x1 + x2 + x3) / 4, y: (y0 + y1 + y2 + y3) / 4, w: Math.hypot(x1 - x0, y1 - y0), h: Math.hypot(x3 - x0, y3 - y0), a: Math.atan2(y1 - y0, x1 - x0) }));
  // Long words say best which way the lines run. Averaged as directions, so 179° and -179° agree.
  const long = raw.filter(w => w.t.length > 3), use = long.length ? long : raw;
  const s = use.reduce((n, w) => n + Math.sin(w.a) * w.w, 0), c = use.reduce((n, w) => n + Math.cos(w.a) * w.w, 0), tilt = Math.atan2(s, c), sin = Math.sin(-tilt), cos = Math.cos(-tilt);
  return raw.map(w => { const x = w.x * cos - w.y * sin, y = w.x * sin + w.y * cos; let a = w.a - tilt; while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI;
    return { t: w.t, x, y, l: x - w.w / 2, r: x + w.w / 2, h: w.h, a: Math.abs(a) > 0.5 ? 0 : a }; });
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
    for (const p of P.vs) for (const c of C.vs) for (const f of F.vs) { const off = miss(e.vs[0].v, p.v, c.v, f.v), k = off + p.cost + c.cost + f.cost + (before ? 0 : 0.1) + e.i / 1e4; if (k < low) { low = k; best = { kcal: e.vs[0].v, p: p.v, c: c.v, f: f.v, unit: before?.q.unit ?? "g", miss: off, headed: !!before }; } }
  }
  return best;
}

export function readLabelText(words: readonly Word[]): LabelRead | undefined {
  const all = upright(words), rows = rowsOf(all), heads = hundreds(all), serving = servingOf(all);
  type Try = { kcal?: number; p?: number; c?: number; f?: number; unit: "g" | "ml"; score: number; miss: number; headed: boolean };
  let best: Try | undefined, set: Try[] = [];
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
    const tries: Try[] = [];
    for (const col of cols) {
      const head = over.map(q => ({ q, d: Math.abs(q.x - col.x) })).sort((a, b) => a.d - b.d)[0], mine = head && head.d < h * 5 && !cols.some(c => c !== col && Math.abs(c.x - head.q.x) < head.d);
      // Without a heading, the column that isn't a serving: usually the bigger figures.
      const lead = mine ? 0.4 : over.length ? 0 : cols.length === 1 ? 0.15 : median(col.nums.map(n => n.v)) >= Math.max(...cols.map(c => median(c.nums.map(n => n.v)))) ? 0.1 : 0;
      let top1: Try | undefined;
      for (const m of fits(use, col, h)) {
        const figs = (r?: Row) => { const n = r && m.got.get(r); return n ? spellings(n) : [{ v: undefined as number | undefined, cost: 0.35 }]; }, part = (k: Key) => { const q = use.find(r => r.key === k), n = q && m.got.get(q); return n ? Math.min(...spellings(n).map(s => s.v)) : 0; };
        const after = use.filter(r => r !== E && E && r.w.y > E.w.y).map(m.at), es = E ? energies(E, col, m.at(E), Math.min(...after, Infinity), h, all) : [], sat = part("sat"), sug = part("sug");
        for (const e of es.length ? es : [{ v: undefined as number | undefined, cost: 0.35 }]) for (const p of figs(P)) for (const c of figs(C)) for (const f of figs(F)) {
          if ((p.v ?? 0) + (c.v ?? 0) + (f.v ?? 0) > 103) continue;
          const off = e.v !== undefined && p.v !== undefined && c.v !== undefined && f.v !== undefined ? miss(e.v, p.v, c.v, f.v) : 0.45;
          // Sugars are some of the carbs, and saturates some of the fat.
          const odd = (f.v !== undefined && sat > f.v + 0.2 ? 0.3 : 0) + (c.v !== undefined && sug > c.v + 0.2 ? 0.3 : 0);
          const score = lead - e.cost - p.cost - c.cost - f.cost - odd - off * 1.5 - m.cost / Math.max(1, use.length) * 0.35;
          if (!top1 || score > top1.score) top1 = { kcal: e.v, p: p.v, c: c.v, f: f.v, unit: (mine ? head!.q : over[0])?.unit ?? "g", score, miss: off + odd, headed: !!mine };
        }
      }
      if (top1) { tries.push(top1); if (!best || top1.score > best.score) { best = top1; set = tries; } }
    }
  }
  // Two columns that both add up are a serving and 100 g, and the serving's size says which is which.
  const s = serving?.amt, was = best, other = was && was.miss < 0.12 && set.filter(q => q !== was && q.miss < 0.12 && q.kcal && was.kcal && Math.abs(q.kcal / was.kcal - 1) > 0.08).sort((a, b) => b.score - a.score)[0];
  if (s && was && other && Math.abs(Math.abs(Math.log(was.kcal! / other.kcal!)) - Math.abs(Math.log(100 / s))) < 0.15) { const k = Math.log(was.kcal! / other.kcal!), want = Math.log(100 / s); best = Math.abs(k - want) <= Math.abs(-k - want) ? { ...was, headed: was.headed || Math.abs(k - want) < 0.1 } : { ...other, headed: Math.abs(-k - want) < 0.1 }; }
  const line = inline(all); if (line && (!best || best.miss >= 0.12 || !best.headed) && line.miss < 0.08) best = { ...line, score: 0 };
  if (!best || [best.kcal, best.p, best.c, best.f].filter(v => v !== undefined).length < 2) return undefined;
  const r1 = (v?: number) => v === undefined ? undefined : Math.round(v * 10) / 10;
  return { sure: best.headed && best.miss < 0.12, label: { kcal: best.kcal === undefined ? undefined : Math.round(best.kcal), p: r1(best.p), c: r1(best.c), f: r1(best.f), perAmt: 100, perUnit: best.unit, servingUnit: best.unit, ...(serving && serving.unit === best.unit ? { serving: serving.amt } : {}) } };
}
