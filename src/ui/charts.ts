// Chart geometry for the Trends screens: scales and SVG paths, no Solid or DOM, so any screen can draw with it.
import { daysBetween } from "../domain/calendar";

export type Pt = [number, number];
export const linear = (d0: number, d1: number, r0: number, r1: number) => (v: number) => r0 + (v - d0) / ((d1 - d0) || 1) * (r1 - r0);
export const dateScale = (from: string, to: string, x0: number, x1: number) => {
  const n = Math.max(1, daysBetween(from, to));
  return (date: string) => x0 + daysBetween(from, date) / n * (x1 - x0);
};
/** Days up to today, then what's ahead at the same scale, in just under half the width. With nothing ahead, today is the right edge. */
export function aheadScale(from: string, today: string, end: string | null, width: number) {
  const past = Math.max(1, daysBetween(from, today)), now = end ? width * Math.max(0.56, past / (past + daysBetween(today, end))) : width;
  return { now, x: (d: string) => d <= today || !end ? daysBetween(from, d) / past * now : now + daysBetween(today, d) / Math.max(1, daysBetween(today, end)) * (width - now) };
}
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
