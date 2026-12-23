// Chart geometry for the Trends screens: scales and SVG paths, no Solid or DOM, so any screen can draw with it.
import { daysBetween } from "../domain/calendar";

export type Pt = [number, number];
export const linear = (d0: number, d1: number, r0: number, r1: number) => (v: number) => r0 + (v - d0) / ((d1 - d0) || 1) * (r1 - r0);
export const dateScale = (from: string, to: string, x0: number, x1: number) => {
  const n = Math.max(1, daysBetween(from, to));
  return (date: string) => x0 + daysBetween(from, date) / n * (x1 - x0);
};
/** Round figures for an axis, about `most` spaces of them, none closer than `step`. The first and last hold everything. */
export function ticks(lo: number, hi: number, step: number, most: number) {
  let by = step;
  for (let k = 10 ** Math.floor(Math.log10(step)); ; k *= 10) { const m = [1, 2, 2.5, 5].map(n => n * k).find(n => n >= step && Math.abs(n / step - Math.round(n / step)) < 1e-9 && Math.ceil(hi / n - 1e-9) - Math.floor(lo / n + 1e-9) <= most); if (m) { by = m; break; } }
  const a = Math.floor(lo / by + 1e-9), b = Math.max(a + 1, Math.ceil(hi / by - 1e-9));
  return Array.from({ length: b - a + 1 }, (_, i) => +((a + i) * by).toFixed(6));
}
/** The part of a line between two days, cut where it crosses them rather than at its nearest point. */
export function within<T extends { date: string }>(pts: readonly T[], from: string, to: string): T[] {
  const cut = (a: T, b: T, date: string) => { const k = daysBetween(a.date, date) / daysBetween(a.date, b.date); return Object.fromEntries(Object.entries(a).map(([n, v]) => [n, n === "date" ? date : typeof v === "number" ? v + ((b as Record<string, unknown>)[n] as number - v) * k : v])) as T; };
  return pts.flatMap((p, i) => { const q = pts[i + 1], out = p.date >= from && p.date <= to ? [p] : [];
    if (q) for (const edge of [from, to]) if (p.date < edge && q.date > edge) out.push(cut(p, q, edge));
    return out; });
}
/** A weight on an axis: whole kilos, or tenths when the marks are closer than that. */
export const kgMark = (v: number, step: number) => v.toFixed(step % 1 ? 1 : 0);
// Round a range out to steps, padding a little so lines don't sit on the edge.
export function nice(lo: number, hi: number, step: number, pad = 0) {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { lo: 0, hi: step };
  const a = Math.floor((lo - pad) / step) * step, b = Math.ceil((hi + pad) / step) * step;
  return { lo: a, hi: b === a ? a + step : b };
}
const f = (n: number) => n.toFixed(1);
export const line = (pts: readonly (Pt | undefined)[]) => {
  let out = "", pen = false;
  for (const p of pts) { if (!p) { pen = false; continue; } out += (pen ? "L" : "M") + f(p[0]) + "," + f(p[1]); pen = true; }
  return out;
};
export const area = (upper: readonly Pt[], lower: readonly Pt[]) =>
  upper.length ? line(upper) + [...lower].reverse().map(p => "L" + f(p[0]) + "," + f(p[1])).join("") + "Z" : "";
export const steps = (pts: readonly Pt[]) => pts.map((p, i) => i ? `H${f(p[0])}V${f(p[1])}` : `M${f(p[0])},${f(p[1])}`).join("");
export const fmtK = (v: number) => Math.abs(v) >= 1000 ? (v / 1000).toFixed(1).replace(/\.0$/, "") + "k" : String(Math.round(v));
// The sign goes by the rounded figure, so a hair above nothing reads ±0.0.
export const signed = (v: number, digits = 1) => { const s = Math.abs(v).toFixed(digits); return (+s === 0 ? "±" : v > 0 ? "+" : "−") + s; };
/** Where a stretch sits along a bar, as its left edge and width; what's past the bar's ends is cut off. */
export const alongBar = (bar: { min: number; max: number }, on: { lo: number; hi: number }) => { const at = (v: number) => (Math.min(bar.max, Math.max(bar.min, v)) - bar.min) / (bar.max - bar.min) * 100; return { left: `${at(on.lo)}%`, width: `${at(on.hi) - at(on.lo)}%` }; };
