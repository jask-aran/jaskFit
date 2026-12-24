// Barcode foods people typed in: what counts as a plausible entry, and which one to show when they disagree.
const n = v => typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined;
const text = (v, max) => typeof v === "string" && v.trim() && v.length <= max ? v.trim().replace(/\s+/g, " ") : undefined;

/** An EAN-8, UPC-A, EAN-13 or GTIN-14 with a right check digit, as 13 or 14 digits (8 stays 8), so one product has one key. */
export function barcode(v) {
  if (typeof v !== "string" || !/^(\d{8}|\d{12,14})$/.test(v)) return undefined;
  const d = [...v].map(Number), check = d.pop();
  const sum = d.reverse().reduce((s, x, i) => s + x * (i % 2 ? 1 : 3), 0);
  if ((10 - sum % 10) % 10 !== check || !d.some(Boolean)) return undefined;
  return v.length === 12 ? "0" + v : v.length === 14 && v[0] === "0" ? v.slice(1) : v;
}

/** A submitted food, tidied, or undefined when it isn't one. One with no barcode has none here either; one with a barcode
    that can't be right is not a food. */
export function readFood(v) {
  const code = v?.barcode ? barcode(v.barcode) : null, name = text(v?.name, 100), base = ["g", "ml", "serving"].includes(v?.base) ? v.base : undefined;
  const per = v?.per, kcal = n(per?.kcal), p = n(per?.p), c = n(per?.c), f = n(per?.f);
  if (code === undefined || !name || !base || [kcal, p, c, f].includes(undefined)) return undefined;
  const units = (Array.isArray(v.units) ? v.units : []).flatMap(u => { const label = text(u?.label, 40), amt = n(u?.amt); return label && amt ? [{ label, amt }] : []; }).slice(0, 6);
  const r = x => Math.round(x * 100) / 100;
  return { barcode: code, name, brand: text(v.brand, 60), base, kcal: r(kcal), p: r(p), c: r(c), f: r(f), units };
}

/** Whether the figures can be right: no more than 100 g of macros in 100 g, and energy near what the macros make.
    Fibre, polyols and alcohol move it, so the check is loose; what fails is kept for review, not shown. */
export function plausible(x) {
  const made = 4 * x.p + 4 * x.c + 9 * x.f;
  if (x.base !== "serving" && (x.p + x.c + x.f > 105 || x.kcal > 930)) return false;
  if (x.kcal > 5000) return false;
  if (made > x.kcal) return made - x.kcal <= Math.max(25, 0.3 * made);
  return x.kcal - made <= Math.max(40, 0.3 * x.kcal);
}

const near = (a, b, abs, rel) => Math.abs(a - b) <= Math.max(abs, rel * Math.max(a, b));
export const agree = (a, b) => a.base === b.base && near(a.kcal, b.kcal, 8, 0.05) && ["p", "c", "f"].every(k => near(a[k], b[k], 1, 0.1));

/** Which entry to show. votes: each phone's latest plausible entry, oldest first. The one the most phones agree with
    wins; on a tie the one already shown stays, else the first. contested: another answer has as many behind it. */
export function choose(votes, shown) {
  if (!votes.length) return undefined;
  const ranked = votes.map(v => ({ v, n: votes.filter(o => agree(v, o)).length })), most = Math.max(...ranked.map(r => r.n));
  const top = ranked.filter(r => r.n === most), keep = shown && top.find(r => agree(r.v, shown));
  const win = (keep ?? top[0]).v;
  return { win, confirmed: most > 1, contested: top.some(r => !agree(r.v, win)) };
}
